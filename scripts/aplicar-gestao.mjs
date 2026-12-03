// Aplica as migrações do esquema gestao (supabase/gestao/migracoes) no projeto de prévia, pela API de gestão do Supabase
// (o login do CLI: sem a senha do banco). Nunca na produção: o projeto é conferido antes de cada chamada
// (scripts/banco-pela-api.mjs), e o `supabase db push` da produção não vê esta pasta.
//   - cada migração nova roda numa transação, com a anotação em gestao.migracoes_aplicadas (versão, nome e sha256);
//   - uma migração já aplicada que mudou no disco é recusada (escreva outra);
//   - depois, o esquema gestao entra nos esquemas da API (PostgREST), se ainda não estiver.
//
// Uso: node scripts/aplicar-gestao.mjs [--ref <projeto>]   (sem --ref: o projeto vinculado, ou a prévia)
//      SECO=1 node scripts/aplicar-gestao.mjs              (ensaio: roda as novas numa transação desfeita; nada muda)
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiDeGestao, consultar, projetoDaChamada } from './banco-pela-api.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
export const PASTA_DAS_MIGRACOES = join(RAIZ, 'supabase', 'gestao', 'migracoes');

// As migrações da pasta, em ordem: a versão (14 dígitos), o nome, o SQL e o sha256. Uma migração não abre nem fecha a
// transação (o script faz isso, com a anotação dentro)
export function migracoesLocais(pasta = PASTA_DAS_MIGRACOES) {
  return readdirSync(pasta).filter(f => f.endsWith('.sql')).sort().map(arquivo => {
    const partes = arquivo.match(/^(\d{14})_([a-z0-9_]+)\.sql$/);
    if (!partes) throw new Error(`${arquivo}: o nome é <14 dígitos>_<nome_em_minúsculas>.sql`);
    const sql = readFileSync(join(pasta, arquivo), 'utf8');
    if (/^\s*(begin|commit|rollback|start transaction)\s*;/im.test(sql)) throw new Error(`${arquivo}: a migração não abre nem fecha a transação (o script faz isso)`);
    return { versao: partes[1], nome: partes[2], sql, sha256: createHash('sha256').update(sql).digest('hex') };
  });
}

// O que aplicar: as migrações locais que o banco ainda não tem, em ordem. Recusa uma aplicada que mudou, uma aplicada
// que não está no disco e uma nova anterior à última aplicada (a ordem do banco seria outra que a do disco)
export function planoDasMigracoes(locais, aplicadas) {
  const doBanco = new Map(aplicadas.map(a => [a.versao, a.sha256]));
  const problemas = [];
  for (const a of aplicadas) {
    if (!locais.some(l => l.versao === a.versao)) problemas.push(`${a.versao} está aplicada no banco e não está na pasta`);
  }
  for (const l of locais) {
    if (doBanco.has(l.versao) && doBanco.get(l.versao) !== l.sha256) problemas.push(`${l.versao}_${l.nome} mudou depois de aplicada (escreva outra migração)`);
  }
  const ultima = aplicadas.map(a => a.versao).sort().at(-1) || '';
  const novas = locais.filter(l => !doBanco.has(l.versao));
  for (const l of novas) {
    if (l.versao < ultima) problemas.push(`${l.versao}_${l.nome} é anterior à última aplicada (${ultima})`);
  }
  return { novas, problemas };
}

const literal = texto => `'${String(texto).replace(/'/g, "''")}'`;

// A migração e a anotação dela
const corpo = m => `${m.sql}\n;\ninsert into gestao.migracoes_aplicadas (versao, nome, sha256) values (${literal(m.versao)}, ${literal(m.nome)}, ${literal(m.sha256)});\n`;

// O SQL que aplica uma migração: ela e a anotação, numa transação
export function sqlDaMigracao(m) {
  return `begin;\n${corpo(m)}commit;\n`;
}

// O ensaio: as migrações novas, em ordem, numa transação desfeita no fim
export function sqlDoEnsaio(novas) {
  return `begin;\n${novas.map(corpo).join('')}rollback;\n`;
}

async function exporNaApi(ref) {
  const antes = await apiDeGestao(ref, 'GET', '/postgrest');
  const esquemas = antes.db_schema.split(',').map(s => s.trim()).filter(Boolean);
  if (esquemas.includes('gestao')) {
    console.log(`A API já expõe gestao (${antes.db_schema}).`);
    return;
  }
  await apiDeGestao(ref, 'PATCH', '/postgrest', { db_schema: [...esquemas, 'gestao'].join(', ') });
  const depois = await apiDeGestao(ref, 'GET', '/postgrest');
  if (!depois.db_schema.split(',').map(s => s.trim()).includes('gestao')) throw new Error(`a API não passou a expor gestao (${depois.db_schema})`);
  console.log(`A API passou a expor gestao: ${antes.db_schema} → ${depois.db_schema}`);
}

async function principal() {
  const ref = projetoDaChamada(process.argv.slice(2), RAIZ);
  const seco = process.env.SECO === '1';
  const locais = migracoesLocais();
  const [{ existe }] = consultar(ref, "select to_regclass('gestao.migracoes_aplicadas') is not null as existe");
  const aplicadas = existe ? consultar(ref, 'select versao, sha256 from gestao.migracoes_aplicadas order by versao') : [];
  const { novas, problemas } = planoDasMigracoes(locais, aplicadas);
  console.log(`Projeto ${ref}: ${locais.length} migrações na pasta, ${aplicadas.length} aplicadas, ${novas.length} novas.`);
  if (problemas.length) {
    problemas.forEach(p => console.error(`✘ ${p}`));
    process.exit(1);
  }
  if (seco) {
    if (novas.length) consultar(ref, sqlDoEnsaio(novas), { escrita: true });
    novas.forEach(m => console.log(`✔ ${m.versao}_${m.nome} (ensaio, desfeito)`));
    console.log('Ensaio: nada mudou no banco nem na API.');
    return;
  }
  for (const m of novas) {
    consultar(ref, sqlDaMigracao(m), { escrita: true });
    console.log(`✔ ${m.versao}_${m.nome} ${m.sha256.slice(0, 12)}`);
  }
  await exporNaApi(ref);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch(e => {
    console.error(`✘ ${e.message}`);
    process.exit(/produção/.test(e.message) ? 2 : 1);
  });
}
