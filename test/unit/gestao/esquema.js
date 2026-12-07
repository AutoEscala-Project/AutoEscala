// O que os testes da gestão leem das migrações do esquema gestao (supabase/gestao/migracoes): as colunas de cada tabela e
// as linhas que cada insert grava. Um leitor só para estas migrações (o formato delas), não um leitor de SQL.
import { readFileSync, readdirSync } from 'node:fs';

const PASTA = new URL('../../../supabase/gestao/migracoes/', import.meta.url);
export const SQL = readdirSync(PASTA).filter(a => a.endsWith('.sql')).sort()
  .map(a => readFileSync(new URL(a, PASTA), 'utf8').replace(/--.*$/gm, '')).join('\n');

// As colunas de cada tabela (create table gestao.<t> (...)): as gravadas e as geradas (generated always), à parte
export function colunasDasTabelas() {
  const tabelas = {};
  for (const [, nome, corpo] of SQL.matchAll(/create table gestao\.(\w+) \(\n([\s\S]*?)\n\);/g)) {
    const colunas = [], geradas = [];
    for (const linha of corpo.split('\n')) {
      const m = /^ {2}([a-z_][a-z0-9_]*) /.exec(linha);
      if (!m || ['unique', 'primary', 'foreign', 'check', 'constraint', 'exclude'].includes(m[1])) continue;
      (/generated always/.test(linha) ? geradas : colunas).push(m[1]);
    }
    tabelas[nome] = { colunas, geradas };
  }
  return tabelas;
}

function valores(tupla) {
  const saida = [];
  for (const [, texto, outro] of tupla.matchAll(/\s*(?:'((?:[^']|'')*)'|([^,]+))\s*(?:,|$)/g)) {
    if (texto !== undefined) saida.push(texto.replace(/''/g, "'"));
    else if (outro.trim() === 'null') saida.push(null);
    else if (/^-?\d+(\.\d+)?$/.test(outro.trim())) saida.push(Number(outro.trim()));
    else saida.push(outro.trim());
  }
  return saida;
}

// As linhas de insert into gestao.<tabela> (colunas) values (...), (...);
export function linhasDoInsert(tabela) {
  const m = new RegExp(`insert into gestao\\.${tabela} \\(([^)]*)\\) values\\n([\\s\\S]*?);\\n`).exec(SQL);
  if (!m) return null;
  const colunas = m[1].split(',').map(c => c.trim());
  return [...m[2].matchAll(/\(((?:[^()']|'(?:[^']|'')*')*)\)/g)].map(([, tupla]) => {
    const v = valores(tupla);
    return Object.fromEntries(colunas.map((c, i) => [c, v[i]]));
  });
}
