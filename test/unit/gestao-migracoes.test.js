// O esquema gestao: as migrações (supabase/gestao/migracoes) e quem as aplica (scripts/aplicar-gestao.mjs), longe da
// produção. O projeto de cada chamada é conferido (scripts/banco-pela-api.mjs); as migrações da escola
// (supabase/migrations, as que o `supabase db push` leva à produção) não tocam no esquema gestao.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migracoesLocais, planoDasMigracoes, sqlDaMigracao, sqlDoEnsaio, PASTA_DAS_MIGRACOES } from '../../scripts/aplicar-gestao.mjs';
import { conferirRef, projetoDaChamada, paraOCli, lerPgProve, mensagemDoCli, PREVIA, PRODUCAO } from '../../scripts/banco-pela-api.mjs';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));

test('as migrações do esquema gestao ficam fora de supabase/migrations, e as da escola não falam do esquema gestao', () => {
  assert.ok(PASTA_DAS_MIGRACOES.endsWith(join('supabase', 'gestao', 'migracoes')));
  const daEscola = readdirSync(join(RAIZ, 'supabase', 'migrations'));
  for (const arquivo of daEscola) {
    assert.doesNotMatch(readFileSync(join(RAIZ, 'supabase', 'migrations', arquivo), 'utf8'), /\bgestao\./i, arquivo);
  }
  const doGestao = readdirSync(PASTA_DAS_MIGRACOES);
  assert.ok(doGestao.length >= 5);
  assert.deepEqual(doGestao.filter(a => daEscola.includes(a)), []);
});

test('as migrações da pasta: nome com a versão, em ordem, sem abrir a transação, e todo objeto no esquema gestao', () => {
  const locais = migracoesLocais();
  assert.deepEqual(locais.map(m => m.versao), [...locais.map(m => m.versao)].sort());
  assert.equal(new Set(locais.map(m => m.versao)).size, locais.length);
  assert.equal(locais[0].nome, 'esquema_e_referencias');
  for (const m of locais) {
    assert.match(m.sha256, /^[0-9a-f]{64}$/);
    assert.match(m.sql, /^-- /, `${m.nome}: começa pelo comentário que a explica`);
    const criados = [...m.sql.matchAll(/^create (?:table|function|schema|(?:unique )?index \S+ on|(?:constraint )?trigger \S+ .*? on) (\S+)/gim)].map(c => c[1]);
    for (const nome of criados) assert.match(nome, /^gestao(\.|;|$)/, `${m.nome}: ${nome} fora do esquema gestao`);
    assert.doesNotMatch(m.sql.replace(/--.*$/gm, ''), /\bpublic\.|\bdrop\b|alter table (?!gestao\.)|grant [^;]* to anon\b/i, `${m.nome}: só o esquema gestao, nunca para anon`);
  }
});

test('uma migração que abre a transação, ou com outro nome, é recusada', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'gestao-migracoes-'));
  try {
    writeFileSync(join(pasta, '20261204100000_a.sql'), '-- x\nbegin;\ncreate table gestao.x ();\ncommit;\n');
    assert.throws(() => migracoesLocais(pasta), /não abre nem fecha a transação/);
    rmSync(join(pasta, '20261204100000_a.sql'));
    writeFileSync(join(pasta, '2026_A.sql'), '-- x\n');
    assert.throws(() => migracoesLocais(pasta), /o nome é <14 dígitos>/);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('o plano: aplica as novas em ordem; recusa a aplicada que mudou, a que sumiu da pasta e a nova anterior à última', () => {
  const m = (versao, sha = 'a'.repeat(64)) => ({ versao, nome: `m${versao.slice(-2)}`, sql: '', sha256: sha });
  const locais = [m('20261204100000'), m('20261204100100'), m('20261204100200')];
  assert.deepEqual(planoDasMigracoes(locais, []).novas.map(x => x.versao), ['20261204100000', '20261204100100', '20261204100200']);
  assert.deepEqual(planoDasMigracoes(locais, [{ versao: '20261204100000', sha256: 'a'.repeat(64) }]),
    { novas: locais.slice(1), problemas: [] });
  assert.deepEqual(planoDasMigracoes(locais, locais).novas, []);
  assert.match(planoDasMigracoes(locais, [{ versao: '20261204100000', sha256: 'b'.repeat(64) }]).problemas.join(), /mudou depois de aplicada/);
  assert.match(planoDasMigracoes(locais, [{ versao: '20261204099900', sha256: 'a'.repeat(64) }]).problemas.join(), /não está na pasta/);
  assert.match(planoDasMigracoes(locais, [{ versao: '20261204100100', sha256: 'a'.repeat(64) }]).problemas.join(), /20261204100000_m00 é anterior à última aplicada/);
});

test('cada migração numa transação, com a anotação; o ensaio, todas numa transação desfeita', () => {
  const m = { versao: '20261204100000', nome: 'a', sql: "-- d'x\ncreate table gestao.x ()", sha256: 'c'.repeat(64) };
  assert.equal(sqlDaMigracao(m), `begin;\n-- d'x\ncreate table gestao.x ()\n;\ninsert into gestao.migracoes_aplicadas (versao, nome, sha256) values ('20261204100000', 'a', '${'c'.repeat(64)}');\ncommit;\n`);
  const ensaio = sqlDoEnsaio([m, { ...m, versao: '20261204100100', nome: "b'c" }]);
  assert.match(ensaio, /^begin;\n/);
  assert.match(ensaio, /rollback;\n$/);
  assert.doesNotMatch(ensaio, /commit/);
  assert.match(ensaio, /'b''c'/);
});

test('o projeto de cada chamada: a produção é recusada, até para ler; sem --ref, o vinculado ou a prévia', () => {
  assert.throws(() => conferirRef(PRODUCAO), /produção/);
  assert.throws(() => conferirRef('../projects'), /20 letras/);
  assert.throws(() => conferirRef(undefined), /20 letras/);
  assert.equal(conferirRef(PREVIA), PREVIA);
  assert.throws(() => projetoDaChamada(['--ref', PRODUCAO], RAIZ), /produção/);
  const semVinculo = mkdtempSync(join(tmpdir(), 'gestao-raiz-'));
  try {
    assert.equal(projetoDaChamada([], semVinculo), PREVIA);
  } finally {
    rmSync(semVinculo, { recursive: true, force: true });
  }
});

test('aplicar-gestao.mjs e testar-banco.mjs --via-cli com o projeto da produção saem antes de chamar o CLI', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'gestao-cli-'));
  try {
    // Um "supabase" falso no PATH: se fosse chamado, deixaria a marca
    const marca = join(pasta, 'chamado');
    writeFileSync(join(pasta, 'supabase'), `#!/bin/sh\ntouch "${marca}"\nexit 1\n`);
    chmodSync(join(pasta, 'supabase'), 0o755);
    const env = { ...process.env, PATH: `${pasta}:${process.env.PATH}` };
    for (const script of [['scripts/aplicar-gestao.mjs'], ['scripts/testar-banco.mjs', '--via-cli']]) {
      let status = 0;
      let stderr = '';
      try {
        execFileSync(process.execPath, [...script, '--ref', PRODUCAO], { cwd: RAIZ, env, stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (e) {
        status = e.status;
        stderr = String(e.stderr);
      }
      assert.equal(status, 2, script[0]);
      assert.match(stderr, /produção/);
      assert.equal(existsSync(marca), false, `${script[0]} chamou o CLI`);
    }
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('o teste pelo CLI começa como postgres, e cada "reset role" volta a ele', () => {
  assert.equal(paraOCli('begin;\nset local role authenticated;\nreset role;\n  RESET ROLE;\nselect 1; -- reset role;\n'),
    'set role postgres;\nbegin;\nset local role authenticated;\nset role postgres;\n  set role postgres;\nselect 1; -- reset role;\n');
});

test('a saída do pg_prove e os erros do CLI', () => {
  const saida = [
    '/tmp/x/acesso.test.sql .. ok',
    '/tmp/x/regras.test.sql ... Failed 1/40 subtests',
    'Test Summary Report',
    'Files=2, Tests=80,  2 wallclock secs',
    'Result: FAIL'
  ].join('\n');
  assert.deepEqual(lerPgProve(saida), {
    arquivos: [{ arquivo: 'acesso.test.sql', ok: true, detalhe: 'ok' }, { arquivo: 'regras.test.sql', ok: false, detalhe: 'Failed 1/40 subtests' }],
    total: 'Files=2, Tests=80',
    ok: false
  });
  assert.equal(lerPgProve('/tmp/x/a.test.sql .. ok\nFiles=1, Tests=3,  1 wallclock secs\nResult: PASS').ok, true);
  assert.equal(lerPgProve('').ok, false);
  assert.equal(mensagemDoCli('A new version of Supabase CLI is available\nunexpected status 400: {"message":"Failed to run sql query: ERROR:  22012: division by zero\\n"}'),
    'ERROR:  22012: division by zero');
});
