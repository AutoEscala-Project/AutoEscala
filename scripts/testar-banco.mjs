// Roda os testes pgTAP de supabase/tests/database contra um projeto Supabase remoto usando o psql
// (o `supabase test db` exige Docker). Cada arquivo de teste roda numa transação desfeita no final.
//
// Uso: SUPABASE_DB_PASSWORD=... npm run test:db
//   Conexão: SUPABASE_DB_URL (sem a senha) ou o pooler do projeto vinculado (supabase/.temp/pooler-url).
//   Use sempre o projeto de prévia (acpm-escala-preview), nunca o de produção.
//   --pasta <pasta>: os testes de outra pasta (npm run test:db:gestao: os do esquema gestao, supabase/gestao/testes).
//   --via-cli [--ref <projeto>]: sem a senha, pelo `supabase test db --remote` (o login do CLI; precisa do Docker),
//   com cada teste ajustado ao papel com que o CLI entra (scripts/banco-pela-api.mjs). Sem --ref: o projeto vinculado,
//   ou a prévia; o da produção é recusado.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lerPgProve, projetoDaChamada, testar } from './banco-pela-api.mjs';

const raiz = new URL('..', import.meta.url);
const args = process.argv.slice(2);
const iPasta = args.indexOf('--pasta');
const pasta = iPasta >= 0 ? resolve(args[iPasta + 1]) : fileURLToPath(new URL('supabase/tests/database/', raiz));
const arquivos = readdirSync(pasta).filter(f => f.endsWith('.test.sql')).sort();

if (args.includes('--via-cli')) {
  let ref;
  try {
    ref = projetoDaChamada(args, fileURLToPath(raiz));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  const saida = testar(ref, arquivos.map(a => join(pasta, a)));
  const { arquivos: lidos, total, ok } = lerPgProve(saida);
  lidos.forEach(a => console.log(`${a.ok ? '✔' : '✘'} ${a.arquivo}${a.ok ? '' : `: ${a.detalhe}`}`));
  console.log(total ? `${total} (projeto ${ref})` : saida.trim());
  if (!ok && total) console.log(saida.trim());
  process.exit(ok && lidos.length === arquivos.length ? 0 : 1);
}

// O projeto de produção (como em scripts/semear-previa.mjs): os testes rodam só na prévia
const PRODUCAO = 'iszaomkinojwxymyglmh';
const url = process.env.SUPABASE_DB_URL || readFileSync(new URL('supabase/.temp/pooler-url', raiz), 'utf8').trim();
if (url.includes(PRODUCAO)) {
  console.error('Os testes do banco são só para o projeto de prévia, não para produção.');
  process.exit(2);
}
if (!process.env.SUPABASE_DB_PASSWORD) {
  console.error('Defina SUPABASE_DB_PASSWORD (senha do banco do projeto de prévia), ou rode com --via-cli.');
  process.exit(2);
}

let falhas = 0;

for (const arquivo of arquivos) {
  let saida;
  try {
    saida = execFileSync('psql', [url, '-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-f', join(pasta, arquivo)], {
      encoding: 'utf8',
      env: { ...process.env, PGPASSWORD: process.env.SUPABASE_DB_PASSWORD, PGSSLMODE: 'require' },
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (e) {
    console.log(`✘ ${arquivo}: o psql parou com erro\n${(e.stdout || '').trim()}\n${(e.stderr || '').trim()}`);
    falhas++;
    continue;
  }
  const linhas = saida.split('\n').map(l => l.trim()).filter(Boolean);
  const plano = Number((linhas.find(l => /^1\.\.\d+$/.test(l)) || '1..0').slice(3));
  const resultados = linhas.filter(l => /^(not )?ok \d+/.test(l));
  const reprovados = resultados.filter(l => l.startsWith('not ok'));
  const ok = reprovados.length === 0 && resultados.length === plano && plano > 0;
  console.log(`${ok ? '✔' : '✘'} ${arquivo}: ${resultados.length - reprovados.length}/${plano} verificações`);
  reprovados.forEach(l => console.log(`   ${l}`));
  linhas.filter(l => l.startsWith('#')).forEach(l => console.log(`   ${l}`));
  if (!ok) falhas++;
}

process.exit(falhas ? 1 : 0);
