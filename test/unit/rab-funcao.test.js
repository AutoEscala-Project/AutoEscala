// A função rab do Supabase (supabase/functions/rab): o atendimento (atendimento.js) com a rede trocada. O app manda as
// matrículas da frota; a rab-api recebe o POST /frota com o token só no cabeçalho Authorization. Dados fictícios.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { criarAtendimento } from '../../supabase/functions/rab/atendimento.js';

const RAB_API = 'https://rab-api.exemplo.workers.dev';
const TOKEN = 'rab_tokenFicticioDoAutoEscala0123456789abcdefgh';
const JWT = 'aaa.bbb.ccc';
const ORIGEM = 'https://autoescala.altiv.workers.dev';
const FROTA = { fonte: { dadosAbertosRab: '2026-12-02' }, resumo: { total: 1, encontradas: 1, aeronavegaveis: 1 }, aeronaves: [{ ok: true, matricula: 'PR-BTB', aeronavegavel: true }] };

// O fetch falso da rab-api. chamadas guarda cada pedido
function rede({ status = 200, corpo = FROTA, falhaRabApi = null } = {}) {
  const chamadas = [];
  const buscar = async (url, opcoes = {}) => {
    chamadas.push({ url: String(url), opcoes });
    if (falhaRabApi) throw falhaRabApi;
    return typeof corpo === 'string' ? new Response(corpo, { status }) : Response.json(corpo, { status });
  };
  return { buscar, chamadas };
}

const atendimento = (r, extra = {}) => criarAtendimento({ rabApiUrl: `${RAB_API}/`, rabApiToken: TOKEN, buscar: r.buscar, ...extra });

function pedido({ corpo = { matriculas: ['PR-BTB'] }, metodo = 'POST', jwt = JWT, origem = ORIGEM } = {}) {
  const headers = { origin: origem, 'content-type': 'application/json' };
  if (jwt) headers.authorization = `Bearer ${jwt}`;
  return new Request('https://projeto.supabase.co/functions/v1/rab', {
    method: metodo, headers, body: metodo === 'POST' ? (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) : undefined
  });
}

describe('rab: o atendimento', () => {
  it('manda as matrículas ao POST /frota da rab-api, com o token só no cabeçalho, e devolve a resposta dela', async () => {
    const r = rede();
    const resposta = await atendimento(r)(pedido({ corpo: { matriculas: ['PR-BTB', 'PP-LJV'] } }));
    assert.equal(resposta.status, 200);
    assert.deepEqual(await resposta.json(), FROTA);
    assert.equal(r.chamadas.length, 1);
    const [{ url, opcoes }] = r.chamadas;
    assert.equal(url, `${RAB_API}/frota`);
    assert.equal(opcoes.method, 'POST');
    assert.equal(opcoes.headers.Authorization, `Bearer ${TOKEN}`);
    assert.deepEqual(JSON.parse(opcoes.body), { matriculas: ['PR-BTB', 'PP-LJV'] });
    assert.ok(!url.includes(TOKEN));
    assert.equal(resposta.headers.get('access-control-allow-origin'), ORIGEM);
    assert.equal(resposta.headers.get('cache-control'), 'no-store');
  });

  it('sem sessão (a chave publicável não é JWT) → 401, sem chamar a rab-api', async () => {
    for (const jwt of [null, 'sb_publishable_abc']) {
      const r = rede();
      const resposta = await atendimento(r)(pedido({ jwt }));
      assert.equal(resposta.status, 401);
      assert.equal(r.chamadas.length, 0);
    }
  });

  it('sem os segredos → 503', async () => {
    for (const extra of [{ rabApiUrl: '' }, { rabApiToken: '' }]) {
      const resposta = await atendimento(rede(), extra)(pedido());
      assert.equal(resposta.status, 503);
      assert.match((await resposta.json()).erro, /RAB_API_URL e RAB_API_TOKEN/);
    }
  });

  it('pedido inválido → 400; mais de 30 matrículas → 400', async () => {
    for (const corpo of ['não é json', {}, { matriculas: [] }, { matriculas: 'PR-BTB' }, { matriculas: [1] }]) {
      assert.equal((await atendimento(rede())(pedido({ corpo }))).status, 400);
    }
    const muitas = await atendimento(rede())(pedido({ corpo: { matriculas: Array(31).fill('PR-BTB') } }));
    assert.equal(muitas.status, 400);
    assert.equal((await muitas.json()).erro, 'No máximo 30 matrículas por consulta.');
  });

  it('a rab-api recusa o token → 503 (configuração), sem repassar o que ela disse', async () => {
    const resposta = await atendimento(rede({ status: 401, corpo: { erro: 'Token ausente' } }))(pedido());
    assert.equal(resposta.status, 503);
    assert.match((await resposta.json()).erro, /RAB_API_TOKEN/);
  });

  it('rab-api fora do ar, lenta ou com resposta estranha → 502', async () => {
    const tempo = Object.assign(new Error('tempo'), { name: 'TimeoutError' });
    assert.deepEqual(await (await atendimento(rede({ falhaRabApi: tempo }))(pedido())).json(), { erro: 'A rab-api não respondeu a tempo.' });
    assert.equal((await atendimento(rede({ falhaRabApi: new TypeError('rede') }))(pedido())).status, 502);
    assert.equal((await atendimento(rede({ corpo: '<html>' }))(pedido())).status, 502);
  });

  it('o erro da rab-api (503 da base ainda vazia) passa com o status dela', async () => {
    const resposta = await atendimento(rede({ status: 503, corpo: { erro: 'A base do RAB ainda não foi carregada.' } }))(pedido());
    assert.equal(resposta.status, 503);
    assert.deepEqual(await resposta.json(), { erro: 'A base do RAB ainda não foi carregada.' });
  });

  it('OPTIONS responde o CORS; GET → 405; origem de fora não ganha CORS', async () => {
    const opcoes = await atendimento(rede())(pedido({ metodo: 'OPTIONS' }));
    assert.equal(opcoes.status, 204);
    assert.equal(opcoes.headers.get('access-control-allow-origin'), ORIGEM);
    assert.equal((await atendimento(rede())(pedido({ metodo: 'GET' }))).status, 405);
    const fora = await atendimento(rede())(pedido({ origem: 'https://outro.site' }));
    assert.equal(fora.headers.get('access-control-allow-origin'), null);
  });
});
