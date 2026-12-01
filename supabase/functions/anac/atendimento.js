// O atendimento da função anac (index.ts): JavaScript puro, que o Deno do Supabase roda e os testes de unidade (Node)
// importam, com a rede trocável.
// - O app manda só quem consultar (tipo e id do cadastro) e, se quiser, a CIV exportada do SACI. O CPF, o CANAC e o
//   nascimento a função lê de dados_pessoais com a sessão de quem chama: a regra do banco (só operador, administrador
//   e secretaria leem dados pessoais) vale aqui também, e o CPF nunca passa pelo navegador
// - Com eles, chama o POST /summary da civ-api (https://github.com/AutoEscala-Project/civ-api), que consulta a ANAC
//   (CMA, licenças, habilitações, exames teóricos) e analisa a CIV pelo RBAC 61, e devolve a resposta dela
// - A civ-api pede o token de API do AutoEscala, o segredo CIV_API_TOKEN do projeto, que vai só no cabeçalho
//   Authorization: Bearer (nunca no endereço, nos logs nem nas respostas); o endereço é o segredo CIV_API_URL. Sem eles,
//   a função responde 503
// - CORS só para as origens do app (_shared/origens.js), com o OPTIONS da verificação prévia do navegador
// - A civ-api que não responde em 30 segundos conta como fora do ar (ela espera a ANAC até 15 segundos por consulta)
import { origemPermitida } from '../_shared/origens.js';

const TEMPO_MAXIMO_MS = 30000;
const TAMANHO_MAXIMO = 5 * 1024 * 1024; // o mesmo limite da civ-api
const TIPOS = ['aluno', 'instrutor'];
// Os parâmetros da análise da CIV que o app pode mandar no endereço e seguem para a civ-api
const PARAMETROS = ['licencas', 'curso', 'copiloto'];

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

// O pedido: multipart/form-data (tipo, id e, opcional, arquivo) ou JSON ({ tipo, id })
async function lerPedido(req) {
  const tipoDoCorpo = req.headers.get('content-type') || '';
  let tipo, id, arquivo = null;
  try {
    if (tipoDoCorpo.includes('multipart/form-data')) {
      const form = await req.formData();
      tipo = form.get('tipo');
      id = form.get('id');
      const a = form.get('arquivo');
      if (a && typeof a !== 'string') arquivo = a;
    } else {
      ({ tipo, id } = await req.json());
    }
  } catch {
    throw falha(400, 'Envie tipo e id (JSON ou multipart/form-data, com o arquivo da CIV opcional).');
  }
  const numero = Number(id);
  if (!TIPOS.includes(tipo) || !Number.isInteger(numero) || numero <= 0) throw falha(400, 'tipo (aluno ou instrutor) e id do cadastro inválidos.');
  if (arquivo && arquivo.size > TAMANHO_MAXIMO) throw falha(413, 'A CIV passa de 5 MB.');
  return { tipo, id: numero, arquivo };
}

// O CPF, o CANAC e o nascimento da pessoa, lidos com a sessão de quem chama (a regra do banco decide quem lê). A
// permissão vem de le_dados_pessoais(): sem ela, a consulta ao cadastro só voltaria vazia, sem dizer por quê
async function lerDadosPessoais({ urlDoProjeto, chavePadrao, buscar, tempoMaximo }, req, tipo, id) {
  const base = urlDoProjeto.replace(/\/$/, '');
  const cabecalhos = {
    Authorization: req.headers.get('authorization') || '',
    apikey: req.headers.get('apikey') || chavePadrao || '',
    Accept: 'application/json'
  };
  let permissao, linhas;
  try {
    [permissao, linhas] = await Promise.all([
      buscar(`${base}/rest/v1/rpc/le_dados_pessoais`, {
        method: 'POST', headers: { ...cabecalhos, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(tempoMaximo)
      }),
      buscar(`${base}/rest/v1/dados_pessoais?select=cpf,canac,nascimento&tipo=eq.${tipo}&id_cadastro=eq.${id}`, {
        headers: cabecalhos, signal: AbortSignal.timeout(tempoMaximo)
      })
    ]);
  } catch {
    throw falha(503, 'Não foi possível ler os dados pessoais. Tente de novo em instantes.');
  }
  if (permissao.status === 401 || linhas.status === 401) throw falha(401, 'Entre no app para consultar a ANAC.');
  if (!permissao.ok || !linhas.ok) throw falha(503, 'Não foi possível ler os dados pessoais. Tente de novo em instantes.');
  if ((await permissao.json()) !== true) throw falha(403, 'Só operadores, administradores e a secretaria consultam a ANAC.');
  const [linha] = await linhas.json();
  return linha || {};
}

// O POST /summary da civ-api, com os dados da pessoa e a CIV. O erro diz só o que falhou, com o texto nosso (nunca a
// chave nem o que a civ-api mandou)
async function consultarCivApi({ civApiUrl, civApiToken, buscar, tempoMaximo }, req, dados, arquivo) {
  const form = new FormData();
  if (dados.canac) form.append('canac', dados.canac);
  if (dados.cpf) form.append('cpf', dados.cpf);
  if (dados.nascimento) form.append('dataNascimento', dados.nascimento);
  if (arquivo) form.append('arquivo', arquivo, 'civ.xls');
  const consulta = new URLSearchParams();
  const doApp = new URL(req.url).searchParams;
  for (const p of PARAMETROS) if (doApp.get(p)) consulta.set(p, doApp.get(p));
  const endereco = `${civApiUrl.replace(/\/$/, '')}/summary${consulta.size ? `?${consulta}` : ''}`;
  let resposta;
  try {
    resposta = await buscar(endereco, { method: 'POST', headers: { Authorization: `Bearer ${civApiToken}` }, body: form, signal: AbortSignal.timeout(tempoMaximo) });
  } catch (e) {
    const tempo = Boolean(e) && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw falha(502, tempo ? 'A civ-api não respondeu a tempo.' : 'A conexão com a civ-api falhou.');
  }
  if (resposta.status === 401) {
    if (resposta.body) await resposta.body.cancel().catch(() => {});
    throw falha(503, 'A consulta à ANAC está mal configurada no servidor: a civ-api recusou o token (o segredo CIV_API_TOKEN).');
  }
  let corpo;
  try {
    corpo = await resposta.json();
  } catch {
    throw falha(502, 'A resposta da civ-api veio fora do formato.');
  }
  return { status: resposta.status, corpo };
}

// urlDoProjeto e chavePadrao: o SUPABASE_URL e a SUPABASE_ANON_KEY que o Supabase dá; civApiUrl e civApiToken: os segredos
// CIV_API_URL e CIV_API_TOKEN (vazios, a função responde 503); buscar: o fetch; tempoMaximo: a espera (ms). O tipo em JSDoc
// é o que o Deno lê ao conferir o index.ts (deno check)
/**
 * @param {{ urlDoProjeto: string, chavePadrao?: string, civApiUrl?: string, civApiToken?: string, buscar?: typeof fetch, tempoMaximo?: number }} opcoes
 */
export function criarAtendimento({ urlDoProjeto, chavePadrao = '', civApiUrl = '', civApiToken = '', buscar = fetch, tempoMaximo = TEMPO_MAXIMO_MS }) {
  const config = { urlDoProjeto, chavePadrao, civApiUrl, civApiToken, buscar, tempoMaximo };
  return async req => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabecalhosCors(req) });
    if (req.method !== 'POST') return responder(req, 405, { erro: 'Use POST.' });
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    // Um JWT tem três partes; a chave publicável (sb_publishable_…) não é uma sessão
    if (token.split('.').length !== 3) return responder(req, 401, { erro: 'Entre no app para consultar a ANAC.' });
    if (!civApiUrl || !civApiToken) {
      return responder(req, 503, { erro: 'A consulta à ANAC não está configurada no servidor: faltam os segredos CIV_API_URL e CIV_API_TOKEN.' });
    }
    try {
      const { tipo, id, arquivo } = await lerPedido(req);
      const dados = await lerDadosPessoais(config, req, tipo, id);
      const consultado = { cpf: Boolean(dados.cpf), canac: Boolean(dados.canac), nascimento: Boolean(dados.nascimento), civ: Boolean(arquivo) };
      if (!dados.cpf && !dados.canac && !dados.nascimento && !arquivo) {
        return responder(req, 422, { erro: 'Sem CPF, CANAC e nascimento em Dados pessoais, e sem a CIV: não há o que consultar.', consultado });
      }
      const { status, corpo } = await consultarCivApi(config, req, dados, arquivo);
      return responder(req, status, { ...corpo, consultado });
    } catch (e) {
      if (e && typeof e.status === 'number') return responder(req, e.status, { erro: e.message });
      return responder(req, 500, { erro: 'Erro inesperado na consulta à ANAC.' });
    }
  };
}
