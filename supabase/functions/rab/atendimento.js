// O atendimento da função rab (index.ts): JavaScript puro, que o Deno do Supabase roda e os testes de unidade (Node)
// importam, com a rede trocável.
// - O app manda as matrículas da frota ({ matriculas: ['PR-BTB', ...] }, até 30); a função chama o POST /frota da rab-api
//   (https://github.com/AutoEscala-Project/rab-api), que responde com os dados abertos do RAB da ANAC (situação de
//   aeronavegabilidade, validades do CVA e do CA, autorizações e alertas), e devolve a resposta dela. Nomes e documentos
//   de proprietários e operadores não vêm: a rab-api não os guarda
// - O RAB é público, mas a rab-api pede o token de API do AutoEscala (o segredo RAB_API_TOKEN), que vai só no cabeçalho
//   Authorization: Bearer (nunca no endereço, nos logs nem nas respostas): sem a função, o token iria para o navegador.
//   O endereço é o segredo RAB_API_URL. Sem eles, a função responde 503
// - Só com a sessão de uma conta do app (verify_jwt em supabase/config.toml); CORS só para as origens do app
// - A rab-api que não responde em 30 segundos conta como fora do ar (ela espera a ANAC até 12 segundos por consulta)
import { origemPermitida } from '../_shared/origens.js';

const TEMPO_MAXIMO_MS = 30000;
const MAXIMO = 30; // o limite do POST /frota da rab-api

function cabecalhosCors(req) {
  const origem = req.headers.get('origin');
  return {
    ...(origemPermitida(origem) ? { 'Access-Control-Allow-Origin': origem } : {}),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

const responder = (req, status, corpo) => new Response(JSON.stringify(corpo), {
  status, headers: { ...cabecalhosCors(req), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});

const falha = (status, erro) => Object.assign(new Error(erro), { status });

// O pedido: JSON { matriculas: [...] }, de 1 a 30 textos. A rab-api confere cada matrícula (a inválida volta na seção dela)
async function lerMatriculas(req) {
  let corpo;
  try {
    corpo = await req.json();
  } catch {
    throw falha(400, 'Envie um JSON com "matriculas": ["PR-BTB", ...].');
  }
  const matriculas = corpo && corpo.matriculas;
  if (!Array.isArray(matriculas) || !matriculas.length || !matriculas.every(m => typeof m === 'string')) {
    throw falha(400, 'Envie um JSON com "matriculas": ["PR-BTB", ...].');
  }
  if (matriculas.length > MAXIMO) throw falha(400, `No máximo ${MAXIMO} matrículas por consulta.`);
  return matriculas;
}

// O POST /frota da rab-api. O erro diz só o que falhou, com o texto nosso (nunca o token nem o que a rab-api mandou)
async function consultarRabApi({ rabApiUrl, rabApiToken, buscar, tempoMaximo }, matriculas) {
  let resposta;
  try {
    resposta = await buscar(`${rabApiUrl.replace(/\/$/, '')}/frota`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${rabApiToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ matriculas }),
      signal: AbortSignal.timeout(tempoMaximo)
    });
  } catch (e) {
    const tempo = Boolean(e) && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw falha(502, tempo ? 'A rab-api não respondeu a tempo.' : 'A conexão com a rab-api falhou.');
  }
  if (resposta.status === 401) {
    if (resposta.body) await resposta.body.cancel().catch(() => {});
    throw falha(503, 'A consulta ao RAB está mal configurada no servidor: a rab-api recusou o token (o segredo RAB_API_TOKEN).');
  }
  let corpo;
  try {
    corpo = await resposta.json();
  } catch {
    throw falha(502, 'A resposta da rab-api veio fora do formato.');
  }
  return { status: resposta.status, corpo };
}

// rabApiUrl e rabApiToken: os segredos RAB_API_URL e RAB_API_TOKEN (vazios, a função responde 503); buscar: o fetch;
// tempoMaximo: a espera (ms). O tipo em JSDoc é o que o Deno lê ao conferir o index.ts (deno check)
/**
 * @param {{ rabApiUrl?: string, rabApiToken?: string, buscar?: typeof fetch, tempoMaximo?: number }} opcoes
 */
export function criarAtendimento({ rabApiUrl = '', rabApiToken = '', buscar = fetch, tempoMaximo = TEMPO_MAXIMO_MS }) {
  const config = { rabApiUrl, rabApiToken, buscar, tempoMaximo };
  return async req => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabecalhosCors(req) });
    if (req.method !== 'POST') return responder(req, 405, { erro: 'Use POST.' });
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    // Um JWT tem três partes; a chave publicável (sb_publishable_…) não é uma sessão
    if (token.split('.').length !== 3) return responder(req, 401, { erro: 'Entre no app para consultar o RAB.' });
    if (!rabApiUrl || !rabApiToken) {
      return responder(req, 503, { erro: 'A consulta ao RAB não está configurada no servidor: faltam os segredos RAB_API_URL e RAB_API_TOKEN.' });
    }
    try {
      const { status, corpo } = await consultarRabApi(config, await lerMatriculas(req));
      return responder(req, status, corpo);
    } catch (e) {
      if (e && typeof e.status === 'number') return responder(req, e.status, { erro: e.message });
      return responder(req, 500, { erro: 'Erro inesperado na consulta ao RAB.' });
    }
  };
}
