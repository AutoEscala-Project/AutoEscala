#!/usr/bin/env node
// Semeia a organização da demonstração da gestão de aeronaves no esquema gestao da PRÉVIA, com as linhas do gerador
// (js/gestao/gerador/gerar.js, o mesmo do modo local) para uma data, e inclui os membros pelos e-mails.
//
//   node scripts/semear-gestao-previa.mjs [--hoje AAAA-MM-DD] [--administrador e-mail]… [--operador e-mail]… [--gestor e-mail]…
//   SECO=1 node scripts/semear-gestao-previa.mjs …     ensaio: tudo numa transação desfeita, sem mexer nas contas
//
// - Só a prévia (llylkdgfuagzdaualvqa): o projeto da produção é recusado (código 2) antes de qualquer chamada, e o
//   projeto é conferido de novo em cada uma (scripts/banco-pela-api.mjs).
// - Apaga e refaz SÓ a organização da demonstração (o id fixo de js/gestao/gerador/parametros.js); as outras organizações
//   e o esquema public ficam como estão. Tudo numa transação: as cotas e as pernas são conferidas no fim dela.
// - A conta de demonstração (demonstracao.a2@autoescala.invalid, gestor) é criada, ou tem a senha trocada, com uma senha
//   longa e aleatória, gravada só em ~/AutoEscala-demonstracao/conta-demonstracao.txt (modo 600). Nunca no terminal.
// - Um e-mail sem conta na prévia só é criado com SENHA_NOVA no ambiente (a senha da conta nova, que o script não
//   imprime). Sem ela, o script para antes de gravar.
// - A chave de serviço (para as contas) vem da API de gestão, com o token do `supabase login`, e fica só em memória.
import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORDEM_DAS_TABELAS, gerarDemonstracao } from '../js/gestao/gerador/gerar.js';
import { ORGANIZACAO_DA_DEMONSTRACAO } from '../js/gestao/gerador/parametros.js';
import { dataValida, hojeEmSaoPaulo } from '../js/gestao/datas.js';
import { PREVIA, apiDeGestao, conferirRef, consultar } from './banco-pela-api.mjs';

export const CONTA_DA_DEMONSTRACAO = 'demonstracao.a2@autoescala.invalid';
const PASTA_DA_CONTA = join(homedir(), 'AutoEscala-demonstracao');
const PAPEIS = ['administrador', 'operador', 'gestor'];

/** Os argumentos: a data e os e-mails de cada papel. Um projeto (--ref) que não seja a prévia é recusado. */
export function lerArgumentos(args, hoje = hojeEmSaoPaulo()) {
  const pedido = { hoje, membros: [] };
  for (let i = 0; i < args.length; i++) {
    const [nome, valor] = [args[i], args[i + 1]];
    if (nome === '--ref') {
      if (conferirRef(valor) !== PREVIA) throw new Error(`Este script é só para a prévia (${PREVIA}).`);
    } else if (nome === '--hoje') {
      if (!dataValida(valor)) throw new Error(`--hoje: "${valor}" não é uma data AAAA-MM-DD.`);
      pedido.hoje = valor;
    } else if (PAPEIS.includes(nome.slice(2)) && nome.startsWith('--')) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor || '')) throw new Error(`${nome}: "${valor}" não é um e-mail.`);
      pedido.membros.push({ email: valor.toLowerCase(), papel: nome.slice(2) });
    } else {
      throw new Error(`Argumento desconhecido: ${nome}`);
    }
    i++;
  }
  pedido.membros.push({ email: CONTA_DA_DEMONSTRACAO, papel: 'gestor' });
  const repetidos = pedido.membros.map(m => m.email).filter((e, i, todos) => todos.indexOf(e) !== i);
  if (repetidos.length) throw new Error(`E-mail com dois papéis: ${repetidos.join(', ')}`);
  return pedido;
}

// Um literal de texto do Postgres com cifrões (o JSON vai inteiro, sem escapar): a marca nunca aparece no texto
function literal(texto) {
  let marca = 'dados';
  while (texto.includes(`$${marca}$`)) marca += 'x';
  return `$${marca}$${texto}$${marca}$`;
}

/** O SQL da semeadura: apaga a organização da demonstração (em cascata) e grava as linhas e os membros, numa transação. */
export function sqlDaSemeadura(tabelas, membros, { ensaio = false } = {}) {
  const org = ORGANIZACAO_DA_DEMONSTRACAO.id;
  if (tabelas.organizacoes.length !== 1 || tabelas.organizacoes[0].id !== org || tabelas.organizacoes[0].demonstracao !== true) {
    throw new Error('A semeadura grava só a organização da demonstração.');
  }
  const partes = ['begin;', `delete from gestao.organizacoes where id = '${org}' and demonstracao;`];
  for (const tabela of ORDEM_DAS_TABELAS) {
    const linhas = tabelas[tabela];
    if (!linhas.length) continue;
    if (linhas.some(l => (tabela === 'organizacoes' ? l.id : l.organizacao_id) !== org)) throw new Error(`${tabela}: linha de outra organização.`);
    const colunas = Object.keys(linhas[0]).map(c => `"${c}"`).join(', ');
    partes.push(`insert into gestao.${tabela} (${colunas}) select ${colunas} from jsonb_populate_recordset(null::gestao.${tabela}, ${literal(JSON.stringify(linhas))}::jsonb);`);
  }
  if (membros.length) {
    const valores = membros.map(m => `('${org}', '${m.usuario.replace(/[^0-9a-f-]/g, '')}', '${m.papel}')`).join(', ');
    partes.push(`insert into gestao.membros (organizacao_id, usuario, papel) values ${valores};`);
  }
  partes.push('set constraints all immediate;', ensaio ? 'rollback;' : 'commit;');
  return `${partes.join('\n')}\n`;
}

/** O que ficou gravado na organização da demonstração (só leitura). */
export const sqlDaContagem = () => {
  const org = ORGANIZACAO_DA_DEMONSTRACAO.id;
  const contar = tabela => `(select count(*) from gestao.${tabela} where organizacao_id = '${org}')::int as ${tabela}`;
  return `select ${['viagens', 'pernas', 'tripulantes', 'lancamentos', 'membros'].map(contar).join(', ')};\n`;
};

// --- As contas (a API de administração do Auth da prévia, com a chave de serviço) ---

async function chaveDeServico(ref) {
  const chaves = await apiDeGestao(ref, 'GET', '/api-keys?reveal=true');
  const chave = chaves.find(c => c.type === 'secret') || chaves.find(c => c.name === 'service_role');
  if (!chave?.api_key) throw new Error('A API de gestão não devolveu a chave de serviço da prévia.');
  return chave.api_key;
}

function auth(ref, chave) {
  conferirRef(ref);
  const base = `https://${ref}.supabase.co/auth/v1/admin`;
  return async (metodo, caminho, corpo) => {
    conferirRef(ref);
    const resposta = await fetch(`${base}${caminho}`, {
      method: metodo,
      headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo)
    });
    const texto = await resposta.text();
    if (!resposta.ok) throw new Error(`Auth ${metodo} ${caminho}: ${resposta.status} ${texto.replace(/"password":"[^"]*"/g, '').slice(0, 300)}`);
    return texto ? JSON.parse(texto) : null;
  };
}

async function contasPorEmail(pedir) {
  const contas = new Map();
  for (let pagina = 1; ; pagina++) {
    const { users } = await pedir('GET', `/users?page=${pagina}&per_page=200`);
    for (const u of users) if (u.email) contas.set(u.email.toLowerCase(), u.id);
    if (users.length < 200) return contas;
  }
}

const senhaAleatoria = () => randomBytes(30).toString('base64url');

function gravarConta(email, senha, url) {
  mkdirSync(PASTA_DA_CONTA, { recursive: true, mode: 0o700 });
  const arquivo = join(PASTA_DA_CONTA, 'conta-demonstracao.txt');
  writeFileSync(arquivo, `A conta da demonstração da gestão de aeronaves (prévia, papel gestor)\nEndereço: ${url}\nE-mail: ${email}\nSenha: ${senha}\n`, { mode: 0o600 });
  chmodSync(arquivo, 0o600);
  return arquivo;
}

async function prepararContas(ref, membros, { ensaio }) {
  const pedir = auth(ref, await chaveDeServico(ref));
  const contas = await contasPorEmail(pedir);
  const faltam = membros.filter(m => m.email !== CONTA_DA_DEMONSTRACAO && !contas.has(m.email));
  if (faltam.length && !process.env.SENHA_NOVA) {
    throw new Error(`Sem conta na prévia: ${faltam.map(m => m.email).join(', ')}. Para criá-las, defina SENHA_NOVA.`);
  }
  if (ensaio) {
    console.log(`Ensaio: as contas não mudam (${faltam.length} a criar; a da demonstração ${contas.has(CONTA_DA_DEMONSTRACAO) ? 'teria a senha trocada' : 'seria criada'}).`);
    return membros.map(m => ({ ...m, usuario: contas.get(m.email) || '00000000-0000-4000-8000-000000000000' })).filter(m => contas.has(m.email));
  }
  for (const m of faltam) {
    const criada = await pedir('POST', '/users', { email: m.email, password: process.env.SENHA_NOVA, email_confirm: true });
    contas.set(m.email, criada.id);
    console.log(`Conta criada: ${m.email}`);
  }
  const senha = senhaAleatoria();
  if (contas.has(CONTA_DA_DEMONSTRACAO)) {
    await pedir('PUT', `/users/${contas.get(CONTA_DA_DEMONSTRACAO)}`, { password: senha, email_confirm: true });
  } else {
    const criada = await pedir('POST', '/users', { email: CONTA_DA_DEMONSTRACAO, password: senha, email_confirm: true });
    contas.set(CONTA_DA_DEMONSTRACAO, criada.id);
  }
  const arquivo = gravarConta(CONTA_DA_DEMONSTRACAO, senha, 'https://autoescala-previa.altiv.workers.dev/gestao');
  console.log(`A conta da demonstração (${CONTA_DA_DEMONSTRACAO}): a senha está em ${arquivo} (modo 600).`);
  return membros.map(m => ({ ...m, usuario: contas.get(m.email) }));
}

async function semear() {
  const ensaio = process.env.SECO === '1';
  const pedido = lerArgumentos(process.argv.slice(2));
  const ref = conferirRef(PREVIA);
  const tabelas = gerarDemonstracao(pedido.hoje);
  console.log(`Prévia ${ref}: a demonstração para ${pedido.hoje} (${tabelas.viagens.length} viagens, ${tabelas.lancamentos.length} lançamentos)${ensaio ? ', em ensaio' : ''}.`);
  const membros = await prepararContas(ref, pedido.membros, { ensaio });
  consultar(ref, sqlDaSemeadura(tabelas, membros, { ensaio }), { escrita: true });
  const [contagem] = consultar(ref, sqlDaContagem());
  console.log(`${ensaio ? 'Ensaio desfeito; no banco continua' : 'Gravado'}: ${Object.entries(contagem).map(([t, n]) => `${n} ${t}`).join(', ')}.`);
  for (const m of membros) console.log(`  ${m.papel.padEnd(13)} ${m.email}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  semear().catch(e => {
    console.error(e.message);
    process.exit(/produção|só para a prévia/.test(e.message) ? 2 : 1);
  });
}
