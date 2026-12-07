// A função anac do Supabase (supabase/functions/anac): o atendimento (atendimento.js) com a rede trocada. Os dados
// pessoais vêm do banco com a sessão de quem chama (a regra do banco decide quem lê); a civ-api recebe o CPF, o CANAC, o
// nascimento e a CIV, com o token só no cabeçalho Authorization. Dados fictícios.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { criarAtendimento } from '../../supabase/functions/anac/atendimento.js';

const PROJETO = 'https://projeto.supabase.co';
const CIV_API = 'https://civ-api.exemplo.workers.dev';
const TOKEN = 'civ_tokenFicticioDoAutoEscala0123456789abcdefgh';
const JWT = 'aaa.bbb.ccc';
const ORIGEM = 'https://autoescala.altiv.workers.dev';
const DADOS = { cpf: '52998224725', canac: '123456', nascimento: '1990-07-15' };
const RESUMO = { resumo: ['CMA de 2ª classe válido até 10/03/2099 (faltam 1000 dias).'], pessoa: { idade: 36 } };

// O fetch falso: o PostgREST do projeto (permissão e dados pessoais) e a civ-api. chamadas guarda cada pedido
function rede({ pode = true, linhas = [DADOS], civApi = { status: 200, corpo: RESUMO }, auth = 200, falhaCivApi = null } = {}) {
  const chamadas = [];
  const buscar = async (url, opcoes = {}) => {
    chamadas.push({ url: String(url), opcoes });
    const u = String(url);
    if (u.startsWith(`${PROJETO}/rest/v1/rpc/le_dados_pessoais`)) return Response.json(pode, { status: auth });
    if (u.startsWith(`${PROJETO}/rest/v1/dados_pessoais`)) return Response.json(linhas, { status: auth });
    if (u.startsWith(CIV_API)) {
      if (falhaCivApi) throw falhaCivApi;
      return Response.json(civApi.corpo, { status: civApi.status });
    }
    throw new Error(`endereço inesperado: ${u}`);
  };
  return { buscar, chamadas };
}

const atendimento = (r, extra = {}) => criarAtendimento({ urlDoProjeto: PROJETO, chavePadrao: 'publicavel', civApiUrl: CIV_API, civApiToken: TOKEN, buscar: r.buscar, ...extra });

function pedido({ corpo = { tipo: 'aluno', id: 7 }, metodo = 'POST', jwt = JWT, origem = ORIGEM, consulta = '' } = {}) {
  const headers = { origin: origem };
  if (jwt) headers.authorization = `Bearer ${jwt}`;
  let body;
  if (corpo instanceof FormData) body = corpo;
  else if (corpo !== undefined) {
    headers['content-type'] = 'application/json';
    body = typeof corpo === 'string' ? corpo : JSON.stringify(corpo);
  }
  return new Request(`${PROJETO}/functions/v1/anac${consulta}`, { method: metodo, headers, body: metodo === 'POST' ? body : undefined });
}

const civApiDe = r => r.chamadas.find(c => c.url.startsWith(CIV_API));

describe('anac: o atendimento', () => {
  it('lê os dados pessoais com a sessão de quem chama e manda tudo à civ-api, com o token só no cabeçalho', async () => {
    const r = rede();
    const resposta = await atendimento(r)(pedido());
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.deepEqual(corpo, { ...RESUMO, consultado: { cpf: true, canac: true, nascimento: true, civ: false } });

    // O banco: a sessão de quem chama (não uma chave de serviço) e o cadastro certo
    const banco = r.chamadas.filter(c => c.url.startsWith(PROJETO));
    assert.equal(banco.length, 2);
    for (const c of banco) assert.equal(c.opcoes.headers.Authorization, `Bearer ${JWT}`);
    assert.ok(banco.some(c => c.url.endsWith('dados_pessoais?select=cpf,canac,nascimento&tipo=eq.aluno&id_cadastro=eq.7')));

    // A civ-api: o token no cabeçalho Authorization, os dados no corpo; nada disso no endereço
    const c = civApiDe(r);
    assert.equal(c.url, `${CIV_API}/summary`);
    assert.equal(c.opcoes.headers.Authorization, `Bearer ${TOKEN}`);
    const form = c.opcoes.body;
    assert.deepEqual([form.get('canac'), form.get('cpf'), form.get('dataNascimento'), form.get('arquivo')], ['123456', '52998224725', '1990-07-15', null]);
    assert.ok(!/52998224725|123456|civ_/.test(c.url));
  });

  it('com a CIV (multipart) e os parâmetros da análise no endereço', async () => {
    const r = rede();
    const form = new FormData();
    form.append('tipo', 'instrutor');
    form.append('id', '3');
    form.append('arquivo', new Blob(['<table></table>']), 'LANCAMENTO_CIV_ANAC.xlt.xls');
    const resposta = await atendimento(r)(pedido({ corpo: form, consulta: '?curso=PCA&licencas=PCA,IFRA&outro=x' }));
    assert.equal(resposta.status, 200);
    assert.deepEqual((await resposta.json()).consultado, { cpf: true, canac: true, nascimento: true, civ: true });
    const c = civApiDe(r);
    assert.equal(c.url, `${CIV_API}/summary?licencas=PCA%2CIFRA&curso=PCA`);
    assert.equal(await c.opcoes.body.get('arquivo').text(), '<table></table>');
    assert.ok(r.chamadas.some(x => x.url.includes('tipo=eq.instrutor&id_cadastro=eq.3')));
  });

  it('só os campos preenchidos vão à civ-api; sem nenhum e sem CIV, 422 sem chamar a civ-api', async () => {
    const parcial = rede({ linhas: [{ cpf: '52998224725', canac: null, nascimento: null }] });
    await atendimento(parcial)(pedido());
    const form = civApiDe(parcial).opcoes.body;
    assert.deepEqual([...form.keys()], ['cpf']);

    for (const linhas of [[], [{ cpf: null, canac: null, nascimento: null }]]) {
      const r = rede({ linhas });
      const resposta = await atendimento(r)(pedido());
      assert.equal(resposta.status, 422);
      assert.match((await resposta.json()).erro, /Dados pessoais/);
      assert.equal(civApiDe(r), undefined);
    }
  });

  it('quem não lê dados pessoais (gestor, TV) recebe 403, e a civ-api não é chamada', async () => {
    const r = rede({ pode: false, linhas: [] });
    const resposta = await atendimento(r)(pedido());
    assert.equal(resposta.status, 403);
    assert.equal(civApiDe(r), undefined);
  });

  it('sem sessão: 401 antes de qualquer consulta; sessão recusada pelo banco: 401', async () => {
    for (const jwt of [null, 'sb_publishable_abc']) {
      const r = rede();
      assert.equal((await atendimento(r)(pedido({ jwt }))).status, 401);
      assert.equal(r.chamadas.length, 0);
    }
    assert.equal((await atendimento(rede({ auth: 401 }))(pedido())).status, 401);
  });

  it('pedido inválido: 400; CIV grande: 413; método errado: 405', async () => {
    for (const corpo of ['{', { tipo: 'gestor', id: 1 }, { tipo: 'aluno', id: 0 }, { tipo: 'aluno', id: 'x' }]) {
      assert.equal((await atendimento(rede())(pedido({ corpo }))).status, 400, JSON.stringify(corpo));
    }
    const form = new FormData();
    form.append('tipo', 'aluno');
    form.append('id', '1');
    form.append('arquivo', new Blob([new Uint8Array(5 * 1024 * 1024 + 1)]), 'civ.xls');
    assert.equal((await atendimento(rede())(pedido({ corpo: form }))).status, 413);
    assert.equal((await atendimento(rede())(pedido({ metodo: 'GET' }))).status, 405);
  });

  it('sem os segredos CIV_API_URL e CIV_API_TOKEN: 503, sem consultar nada', async () => {
    for (const extra of [{ civApiUrl: '' }, { civApiToken: '' }]) {
      const r = rede();
      const resposta = await atendimento(r, extra)(pedido());
      assert.equal(resposta.status, 503);
      assert.match((await resposta.json()).erro, /CIV_API_URL e CIV_API_TOKEN/);
      assert.equal(r.chamadas.length, 0);
    }
  });

  it('a civ-api recusa o token: 503 de configuração; fora do ar ou lenta: 502; os erros dela passam com o status', async () => {
    const recusada = await atendimento(rede({ civApi: { status: 401, corpo: { erro: 'Chave da API ausente' } } }))(pedido());
    assert.equal(recusada.status, 503);
    assert.match((await recusada.json()).erro, /CIV_API_TOKEN/);

    for (const erro of [new TypeError('fetch failed'), Object.assign(new Error('x'), { name: 'TimeoutError' })]) {
      const resposta = await atendimento(rede({ falhaCivApi: erro }))(pedido());
      assert.equal(resposta.status, 502);
      const texto = await resposta.text();
      assert.ok(!texto.includes(TOKEN));
    }

    const anacFora = await atendimento(rede({ civApi: { status: 502, corpo: { erro: 'ANAC fora do ar' } } }))(pedido());
    assert.equal(anacFora.status, 502);
    assert.equal((await anacFora.json()).erro, 'ANAC fora do ar');
  });

  it('CORS: só as origens do app; OPTIONS responde 204', async () => {
    const opcoes = await atendimento(rede())(pedido({ metodo: 'OPTIONS' }));
    assert.equal(opcoes.status, 204);
    assert.equal(opcoes.headers.get('access-control-allow-origin'), ORIGEM);
    assert.match(opcoes.headers.get('access-control-allow-methods'), /POST/);
    assert.match(opcoes.headers.get('access-control-allow-headers'), /authorization/);

    const local = await atendimento(rede())(pedido({ origem: 'http://localhost:8080' }));
    assert.equal(local.headers.get('access-control-allow-origin'), 'http://localhost:8080');
    // Os subdomínios que a conta deixou (qualquer um pode registrá-los) não são origens do app; outro Worker do subdomínio
    // de agora, também não
    for (const origem of ["https://autoescala.autoescala-acpm.workers.dev","https://autoescala-previa.autoescala-acpm.workers.dev","https://autoescala.autoescala.workers.dev","https://autoescala-previa.autoescala.workers.dev"]) {
      const velha = await atendimento(rede())(pedido({ origem }));
      assert.equal(velha.headers.get('access-control-allow-origin'), null, origem);
    }
    const vizinha = await atendimento(rede())(pedido({ origem: 'https://evil.altiv.workers.dev' }));
    assert.equal(vizinha.headers.get('access-control-allow-origin'), null);
    const estranha = await atendimento(rede())(pedido({ origem: 'https://outro-site.com' }));
    assert.equal(estranha.headers.get('access-control-allow-origin'), null);
  });
});
