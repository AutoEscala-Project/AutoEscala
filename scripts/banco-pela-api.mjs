// O banco da prévia sem a senha: pela API de gestão do Supabase (o login do CLI, `supabase login`). Usado por
// scripts/aplicar-gestao.mjs (as migrações do esquema gestao) e por scripts/testar-banco.mjs --via-cli (os testes pgTAP).
//   consultar   `supabase db query --remote=<ref>`: roda como postgres; devolve as linhas do último comando
//   testar      `supabase test db --remote=<ref>`: o pg_prove do CLI (precisa do Docker)
//   apiDeGestao a API de gestão (https://api.supabase.com), com o token do CLI, só em memória
// Toda chamada confere o projeto antes (conferirRef): o da produção é recusado, sempre, até para ler.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

export const PREVIA = 'llylkdgfuagzdaualvqa';
export const PRODUCAO = 'iszaomkinojwxymyglmh';

// O projeto de uma chamada: o código de 20 letras de um projeto que não é o da produção
export function conferirRef(ref) {
  if (ref === PRODUCAO) throw new Error('O projeto da produção (iszaomkinojwxymyglmh) é recusado: este script é só para a prévia.');
  if (!/^[a-z]{20}$/.test(String(ref))) throw new Error(`"${ref}" não é o código de um projeto do Supabase (20 letras).`);
  return ref;
}

// O projeto pedido (--ref), o vinculado (supabase/.temp/project-ref) ou a prévia, conferido
export function projetoDaChamada(args, raiz) {
  const i = args.indexOf('--ref');
  if (i >= 0) return conferirRef(args[i + 1]);
  const vinculado = join(raiz, 'supabase', '.temp', 'project-ref');
  return conferirRef(existsSync(vinculado) ? readFileSync(vinculado, 'utf8').trim() : PREVIA);
}

// Roda um SQL (um arquivo) no projeto e devolve as linhas do último comando. escrita: sem ela, só leitura
export function consultar(ref, sql, { escrita = false } = {}) {
  conferirRef(ref);
  const pasta = mkdtempSync(join(tmpdir(), 'autoescala-sql-'));
  try {
    const arquivo = join(pasta, 'consulta.sql');
    writeFileSync(arquivo, sql);
    const args = ['db', 'query', `--remote=${ref}`, '-o', 'json', '-f', arquivo, ...(escrita ? ['--yes'] : ['--read-only'])];
    let saida;
    try {
      saida = execFileSync('supabase', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      throw new Error(mensagemDoCli(`${e.stderr || ''}\n${e.stdout || ''}`), { cause: e });
    }
    return JSON.parse(saida.slice(saida.indexOf('{'))).rows;
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}

// O erro do banco na saída do CLI ("unexpected status 400: {"message":"Failed to run sql query: ERROR: ..."}")
export function mensagemDoCli(saida) {
  const json = saida.match(/\{"message":.*\}/);
  if (json) {
    try {
      return JSON.parse(json[0]).message.replace(/^Failed to run sql query: /, '').trim();
    } catch { /* a saída como veio */ }
  }
  return saida.split('\n').filter(l => l.trim() && !/new version|recommend/i.test(l)).join('\n').trim();
}

// O teste como o CLI o roda: o `supabase test db --remote` entra como cli_login_postgres, que é membro de postgres sem
// herdar os privilégios (NOINHERIT): o teste começa como postgres, e cada "reset role" volta a ele (e não ao login)
export function paraOCli(sql) {
  return `set role postgres;\n${sql.replace(/^([ \t]*)reset role;/gim, '$1set role postgres;')}`;
}

// A saída do pg_prove: cada arquivo (ok ou não), o total (Files=…, Tests=…) e o resultado (PASS ou FAIL)
export function lerPgProve(saida) {
  const linhas = saida.split('\n');
  const arquivos = linhas
    .map(l => l.match(/^(\S+\.test\.sql) \.+ ?(.*)$/))
    .filter(Boolean)
    .map(([, caminho, resto]) => ({ arquivo: basename(caminho), ok: resto.trim() === 'ok', detalhe: resto.trim() }));
  const total = linhas.find(l => /^Files=\d+, Tests=\d+/.test(l)) || '';
  const resultado = (linhas.find(l => /^Result: /.test(l)) || '').replace('Result: ', '').trim();
  return { arquivos, total: total.split(',').slice(0, 2).join(',').trim(), ok: resultado === 'PASS' && arquivos.every(a => a.ok) };
}

// Roda os testes (caminhos de arquivos .test.sql) no projeto pelo CLI, cada um transformado por paraOCli numa pasta
// temporária. Devolve a saída do pg_prove
export function testar(ref, caminhos) {
  conferirRef(ref);
  const pasta = mkdtempSync(join(tmpdir(), 'autoescala-testes-'));
  try {
    const copias = caminhos.map(c => {
      const copia = join(pasta, basename(c));
      writeFileSync(copia, paraOCli(readFileSync(c, 'utf8')));
      return copia;
    });
    try {
      return execFileSync('supabase', ['test', 'db', `--remote=${ref}`, '--yes', ...copias], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      return `${e.stdout || ''}\n${e.stderr || ''}`;
    }
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}

// O token do CLI (SUPABASE_ACCESS_TOKEN, ou o que o `supabase login` guardou no chaveiro do macOS): só em memória
function tokenDoCli() {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN;
  let guardado;
  try {
    guardado = execFileSync('security', ['find-generic-password', '-s', 'Supabase CLI', '-a', 'supabase', '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (e) {
    throw new Error('Sem o token do CLI: rode `supabase login` (ou defina SUPABASE_ACCESS_TOKEN).', { cause: e });
  }
  const prefixo = 'go-keyring-base64:';
  return guardado.startsWith(prefixo) ? Buffer.from(guardado.slice(prefixo.length), 'base64').toString('utf8') : guardado;
}

// Uma chamada à API de gestão no projeto (caminho depois de /v1/projects/<ref>). O erro nunca leva o token
export async function apiDeGestao(ref, metodo, caminho, corpo) {
  conferirRef(ref);
  const resposta = await fetch(`https://api.supabase.com/v1/projects/${ref}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${tokenDoCli()}`, 'Content-Type': 'application/json' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo)
  });
  const texto = await resposta.text();
  if (!resposta.ok) throw new Error(`${metodo} ${caminho}: ${resposta.status} ${texto.slice(0, 300)}`);
  return texto ? JSON.parse(texto) : null;
}
