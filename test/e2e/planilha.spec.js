// Planilha no modelo do aeroclube (Excel, para o lançamento no CAVOK), no modo local (sem o servidor): o Excel abre numa aba
// nova (planilha.html), que recebe o arquivo direto (sem link) e o mostra para conferir; "Baixar" dá o arquivo, conferido
// por fora (test/helpers/xlsx.js) contra o modelo e contra o CSV baixado da mesma tela (outro caminho do código), e os XML
// também passam pelo leitor de XML do navegador. O modo compartilhado (o link assinado) está em planilha-compartilhado.spec.js
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { test, expect, prepararContexto, vigiarErros, abrirComExemplo, abrirEscala, irPara, AMANHA, botaoExportar, dataAberta, exportar, escolherNoCalendario,
  abrirPlanilhaNaAba, baixarPelaAba, tabelaDaPlanilha, botaoBaixarDaAba, botaoCopiarDaAba, erroDaAba, estadoDaAba, registroDaExportacao, semNome } from './fixtures.js';
import { abrirZip, lerPlanilha, conferirEstrutura, conferirConteudo } from '../helpers/xlsx.js';
import { linhasEsperadas } from '../helpers/linhas-da-planilha.js';
import { FROTA_INICIAL } from '../../js/frota.js';

const MODELO = abrirZip(readFileSync(new URL('../../modelos/escala-cavok.xlsx', import.meta.url)));
const DEPOIS = '2026-11-12';
const nomeDaAba = data => data.split('-').reverse().join('-');
const minutos = h => +h.slice(0, 2) * 60 + +h.slice(3, 5);

// Os voos do CSV da tela: avião, horário, aluno, missão e instrutor (sem a parte dos alertas e sem os cancelados)
function voosDoCsv(texto) {
  const linhas = texto.replace(/^\uFEFF/, '').split('\r\n');
  const voos = [];
  for (const linha of linhas.slice(1)) {
    if (!linha) break;
    const [r, horario, aluno, missao, instrutor, observacoes] = [...linha.matchAll(/"((?:[^"]|"")*)"/g)].map(m => m[1].replace(/""/g, '"'));
    if (/Status: Cancelado/.test(observacoes)) continue;
    const [a, b] = horario.split('–').map(minutos);
    voos.push({ r, a, b, aluno, instrutor, mis: missao.split(' · ').pop().replace(/ \(sessão .*\)$/, ''), ground: r === 'SALA-GROUND' });
  }
  return voos;
}

// Os XML do arquivo que o leitor de XML do navegador recusa
const xmlsRecusados = (page, arquivos) => page.evaluate(lista => lista
  .filter(([, xml]) => new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('parsererror').length)
  .map(([nome]) => nome), [...arquivos].filter(([n]) => /\.(xml|rels)$/.test(n)).map(([n, b]) => [n, b.toString('utf8')]));

async function conferirPlanilha(page, download, csv, data) {
  expect(download.suggestedFilename()).toBe(`escala-acpm-${data}.xlsx`);
  const saida = abrirZip(await readFile(await download.path()));
  const voos = voosDoCsv(await readFile(await csv.path(), 'utf8'));
  expect(voos.length).toBeGreaterThan(20);
  // As linhas do dia de exemplo: os horários padrão (o 13:40 a mais que o modelo, nas três faixas), sem fechamento
  const linhas = linhasEsperadas(voos, { frota: FROTA_INICIAL });
  expect(linhas.inseridas.length).toBe(3);
  expect(conferirEstrutura(MODELO, saida, { inseridas: linhas.inseridas })).toEqual([]);
  expect(await xmlsRecusados(page, saida)).toEqual([]);
  const lida = lerPlanilha(saida);
  expect(lida.aba).toBe(nomeDaAba(data));
  expect(conferirConteudo(lida, voos, { data, frota: FROTA_INICIAL, arquivos: saida, linhas })).toEqual([]);
}

// O conteúdo da planilha mostrada na aba: o texto de cada célula da tabela, por linha
const textosDaTabela = aba => tabelaDaPlanilha(aba).locator('tr').evaluateAll(linhas => linhas.map(l => [...l.cells].map(c => c.textContent)));
// O clique no Excel com a aba nova: [a aba, o clique]
const cliqueComAba = page => Promise.all([page.context().waitForEvent('page'), botaoExportar(page, 'xlsx').click()]).then(([aba]) => aba);

test.describe('Planilha no modelo do aeroclube (Excel), numa aba nova', () => {
  test('o Excel abre numa aba nova com a planilha (sem link, no modo local); "Baixar" dá o modelo preenchido, cada voo do CSV no lugar', async ({ page }) => {
    await abrirComExemplo(page);
    await abrirEscala(page);
    const [csv] = await exportar(page, 'csv');
    await irPara(page, 'apr');
    const aba = await abrirPlanilhaNaAba(page);
    expect(new URL(aba.url()).pathname).toMatch(/\/planilha\.html$/);
    const data = AMANHA.split('-').reverse().join('/');
    await expect(aba).toHaveTitle(`Planilha da escala — ${data} - AutoEscala - ACPM`);
    await expect(aba.locator('h1')).toHaveText(`Planilha da escala — ${data}`);
    await expect(tabelaDaPlanilha(aba).locator('caption')).toHaveText(`Aba ${nomeDaAba(AMANHA)}`);
    await expect(aba.locator('#validade')).toHaveText('Sem link: esta planilha está só nesta aba (o arquivo não foi enviado ao servidor). Baixar funciona normalmente.');
    await expect(botaoCopiarDaAba(aba)).toBeHidden();
    await expect(page.locator('#toast-box .toast.ok').filter({ hasText: 'Planilha aberta numa aba nova.' })).toBeVisible();
    // A planilha mostrada: a linha das 13:40 (os horários padrão), o quadro da data
    const linhas = await textosDaTabela(aba);
    expect(linhas.flat()).toContain('13:40 às 14:40');
    expect(linhas.flat()).toContain('NOVEMBRO');
    await expect(registroDaExportacao(page, 'xlsx')).not.toHaveText('Ainda não exportado.');
    expect(new URL(aba.url()).hash, 'sem link: nada da planilha no endereço').toBe('');
    await conferirPlanilha(aba, await baixarPelaAba(aba), csv, AMANHA);
  });

  test('a data muda enquanto o modelo carrega: a planilha é a da data do clique', async ({ page }) => {
    await abrirComExemplo(page);
    await irPara(page, 'apr');
    const [csv] = await exportar(page, 'csv');
    let liberar;
    const segurado = new Promise(resolve => { liberar = resolve; });
    await page.route('**/modelos/escala-cavok.xlsx', async rota => { await segurado; await rota.continue(); });
    const aba = await cliqueComAba(page);
    await expect(aba.locator('#estado')).toHaveText('Montando a planilha…');
    await escolherNoCalendario(page, DEPOIS);
    await expect(dataAberta(page)).toHaveAttribute('data-data', DEPOIS);
    liberar();
    await expect(tabelaDaPlanilha(aba)).toBeVisible();
    await conferirPlanilha(aba, await baixarPelaAba(aba), csv, AMANHA);
  });

  test('o modelo estragado: a aba e o app avisam que não deu para montar, nada é baixado nem registrado', async ({ page }) => {
    await abrirComExemplo(page);
    await irPara(page, 'apr');
    await page.route('**/modelos/escala-cavok.xlsx', rota => rota.fulfill({ status: 200, contentType: 'text/html', body: '<html>não é o modelo</html>' }));
    let baixou = false;
    page.on('download', () => { baixou = true; });
    const aba = await cliqueComAba(page);
    const aviso = 'Não foi possível montar a planilha: o modelo que chegou não é o esperado. Recarregue a página e tente de novo, ou use o CSV.';
    await expect(erroDaAba(aba)).toHaveText(aviso);
    await expect(page.locator('#toast-box .toast').filter({ hasText: aviso })).toBeVisible();
    await expect(tabelaDaPlanilha(aba)).toHaveCount(0);
    await expect(botaoBaixarDaAba(aba)).toBeHidden();
    await expect(registroDaExportacao(page, 'xlsx')).toHaveText('Ainda não exportado.');
    expect(baixou).toBe(false);
  });

  test('o navegador sem a compressão "deflate-raw": avisa para atualizar, nem abre a aba nem busca o modelo', async ({ page }) => {
    // Como no Safari antes do 16.4: o construtor recusa o formato
    await page.addInitScript(() => {
      const Original = window.DecompressionStream;
      window.DecompressionStream = class extends Original {
        constructor(formato) {
          if (formato === 'deflate-raw') throw new TypeError(`Unsupported compression format: '${formato}'`);
          super(formato);
        }
      };
    });
    await abrirComExemplo(page);
    await irPara(page, 'apr');
    let buscou = false;
    await page.route('**/modelos/escala-cavok.xlsx', rota => { buscou = true; return rota.continue(); });
    await botaoExportar(page, 'xlsx').click();
    await expect(page.locator('#toast-box .toast').filter({ hasText: 'Este navegador não monta a planilha do Excel. Atualize o navegador ou use o CSV.' })).toBeVisible();
    expect(buscou).toBe(false);
    expect(page.context().pages()).toHaveLength(1);
  });

  test('o segundo clique enquanto a planilha é montada não abre outra aba; depois de pronta, abre de novo', async ({ page }) => {
    await abrirComExemplo(page);
    await irPara(page, 'apr');
    let liberar;
    const segurado = new Promise(resolve => { liberar = resolve; });
    let buscas = 0;
    await page.route('**/modelos/escala-cavok.xlsx', async rota => { buscas++; await segurado; await rota.continue(); });
    const aba = await cliqueComAba(page);
    await botaoExportar(page, 'xlsx').click();
    liberar();
    await expect(tabelaDaPlanilha(aba)).toBeVisible();
    expect(page.context().pages()).toHaveLength(2);
    const outra = await cliqueComAba(page);
    await expect(tabelaDaPlanilha(outra)).toBeVisible();
    expect(page.context().pages()).toHaveLength(3);
    expect(buscas, 'o segundo clique nem buscou o modelo').toBe(2);
  });

  test('sem o modelo (404 ou rede fora): a aba e o app avisam que o modelo não carregou, e nada é baixado', async ({ browser }) => {
    const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await prepararContexto(contexto);
    const page = await contexto.newPage();
    const erros = vigiarErros(page, { statusEsperados: [404], ignorar: [/ERR_FAILED/] });
    await abrirComExemplo(page);
    await irPara(page, 'apr');
    let baixou = false;
    page.on('download', () => { baixou = true; });
    const texto = 'O modelo da planilha não carregou. Verifique a conexão e tente de novo.';
    const aviso = page.locator('#toast-box .toast').filter({ hasText: texto });
    await page.route('**/modelos/escala-cavok.xlsx', rota => rota.fulfill({ status: 404, body: '' }));
    await expect(erroDaAba(await cliqueComAba(page))).toHaveText(texto);
    await expect(aviso).toBeVisible();
    await page.unroute('**/modelos/escala-cavok.xlsx');
    await expect(aviso).toBeHidden();
    await page.route('**/modelos/escala-cavok.xlsx', rota => rota.abort('failed'));
    await expect(erroDaAba(await cliqueComAba(page))).toHaveText(texto);
    await expect(aviso).toBeVisible();
    expect(baixou).toBe(false);
    expect(erros).toEqual([]);
    await contexto.close();
  });

  test('o navegador que bloqueia a aba nova: a planilha é baixada, como antes, com o aviso', async ({ page }) => {
    await page.addInitScript(() => { window.open = () => null; });
    await abrirComExemplo(page);
    await abrirEscala(page);
    const [csv] = await exportar(page, 'csv');
    await irPara(page, 'apr');
    const [baixada] = await Promise.all([page.waitForEvent('download'), botaoExportar(page, 'xlsx').click()]);
    await expect(page.locator('#toast-box .toast').filter({ hasText: 'O navegador bloqueou a aba nova: a planilha foi baixada.' })).toBeVisible();
    await expect(registroDaExportacao(page, 'xlsx')).not.toHaveText('Ainda não exportado.');
    expect(page.context().pages()).toHaveLength(1);
    await conferirPlanilha(page, baixada, csv, AMANHA);
  });

  test('o bloqueador que devolve a aba e a fecha na hora: a planilha é baixada, com o aviso, e não "a aba foi fechada"', async ({ page }) => {
    await page.addInitScript(() => { window.open = () => ({ closed: true, postMessage() {} }); });
    await abrirComExemplo(page);
    await irPara(page, 'apr');
    const [baixada] = await Promise.all([page.waitForEvent('download'), botaoExportar(page, 'xlsx').click()]);
    expect(baixada.suggestedFilename()).toBe(`escala-acpm-${AMANHA}.xlsx`);
    await expect(page.locator('#toast-box .toast').filter({ hasText: 'O navegador bloqueou a aba nova: a planilha foi baixada.' })).toBeVisible();
    await expect(page.locator('#toast-box')).not.toContainText('foi fechada');
    await expect(registroDaExportacao(page, 'xlsx')).not.toHaveText('Ainda não exportado.');
  });

  test('a aba aberta direto: sem planilha, com um link de outro site ou com o nome errado, não busca nada', async ({ page }) => {
    const pedidos = [];
    page.on('request', r => pedidos.push(r.url()));
    await page.goto('./planilha.html');
    await expect(erroDaAba(page)).toHaveText('Nenhuma planilha para mostrar. Abra pelo AutoEscala: Aprovar › Excel.');
    const nome = 'escala-acpm-2026-11-11.xlsx', expira = Math.floor(Date.now() / 1000) + 3600;
    for (const arquivo of ['https://evil.example/x', 'https://evil.example/storage/v1/object/sign/exportacoes/a.xlsx?token=t',
      'https://acpm-teste.supabase.invalid/storage/v1/object/public/exportacoes/a.xlsx?token=t', 'javascript:alert(1)']) {
      await page.goto(`./planilha.html#arquivo=${encodeURIComponent(arquivo)}&expira=${expira}&nome=${nome}`);
      await page.reload();
      await expect(erroDaAba(page)).toHaveText('Link inválido.');
    }
    await page.goto(`./planilha.html#arquivo=${encodeURIComponent('https://acpm-teste.supabase.invalid/storage/v1/object/sign/exportacoes/a.xlsx?token=t')}&expira=${expira}&nome=x.html`);
    await page.reload();
    await expect(erroDaAba(page)).toHaveText('Link inválido.');
    // A aba de espera sem a página que a abriu
    await page.goto('./planilha.html#espera=00000000-0000-4000-8000-000000000000');
    await page.reload();
    await expect(erroDaAba(page)).toHaveText('Nenhuma planilha para mostrar. Abra pelo AutoEscala: Aprovar › Excel.');
    expect(pedidos.filter(u => !u.startsWith(new URL(page.url()).origin) && !/fonts\.googleapis/.test(u))).toEqual([]);
    expect(await semNome(page, 'main')).toEqual([]);
  });

  // O link aberto noutro computador: o servidor entrega estes bytes
  const abrirLinkCom = async (page, corpo) => {
    await page.route('**/storage/v1/**', rota => rota.fulfill({ body: corpo, headers: { 'access-control-allow-origin': '*' } }));
    const arquivo = encodeURIComponent('https://acpm-teste.supabase.invalid/storage/v1/object/sign/exportacoes/a.xlsx?token=t');
    await page.goto(`./planilha.html#arquivo=${arquivo}&expira=${await page.evaluate(() => Math.floor(Date.now() / 1000)) + 3600}&nome=escala-acpm-${AMANHA}.xlsx`);
  };

  test('o navegador que não desenha a planilha ainda a baixa: "Baixar" aparece e dá o arquivo inteiro', async ({ page }) => {
    const modelo = readFileSync(new URL('../../modelos/escala-cavok.xlsx', import.meta.url));
    await page.addInitScript(() => { delete window.DecompressionStream; });
    await abrirLinkCom(page, modelo);
    await expect(erroDaAba(page)).toHaveText('O arquivo não é uma planilha que esta aba consiga mostrar. Baixe e abra no Excel.');
    const baixada = await baixarPelaAba(page);
    expect(baixada.suggestedFilename()).toBe(`escala-acpm-${AMANHA}.xlsx`);
    expect(Buffer.compare(await readFile(await baixada.path()), modelo)).toBe(0);
  });

  test('o que chegou nem é um .xlsx (a página de uma rede de visitantes): nada a baixar', async ({ page }) => {
    await abrirLinkCom(page, '<html>entre na rede</html>');
    await expect(erroDaAba(page)).toHaveText('O que chegou não é uma planilha. Verifique a conexão e recarregue a página, ou exporte de novo no AutoEscala (Aprovar › Excel).');
    await expect(botaoBaixarDaAba(page)).toBeHidden();
  });

  // Uma página do app que abre a aba e não responde
  const abaSemResposta = async (page, context) => {
    await page.goto('./planilha.html');
    const [aba] = await Promise.all([context.waitForEvent('page'), page.evaluate(() => { window.open('planilha.html#espera=00000000-0000-4000-8000-000000000000', '_blank'); })]);
    await expect(estadoDaAba(aba)).toHaveText('Montando a planilha…');
    return aba;
  };
  const NAO_VEIO = 'A planilha não chegou do AutoEscala. Feche esta aba e exporte de novo (Aprovar › Excel).';

  test('o app fechou antes de mandar a planilha: a aba diz, em vez de ficar montando', async ({ page, context }) => {
    const aba = await abaSemResposta(page, context);
    await expect(erroDaAba(aba)).toBeHidden();
    await page.close();
    await expect(erroDaAba(aba)).toHaveText(NAO_VEIO);
    await expect(estadoDaAba(aba)).toBeHidden();
  });

  test('o app não responde: a aba espera um minuto e diz; a planilha que chega depois ainda aparece', async ({ page, context }) => {
    // O relógio da aba com um desvio controlado desde a abertura: o início da espera é lido com desvio 0, seja quando for
    // (trocar o Date.now depois da abertura podia chegar antes do início, que então já levava o desvio: o CI do #144)
    await context.addInitScript(() => { const agora = Date.now; window.__desvio = 0; Date.now = () => agora() + window.__desvio; });
    const aba = await abaSemResposta(page, context);
    await aba.evaluate(() => { window.__desvio = 55000; });
    await aba.waitForTimeout(2500);
    await expect(erroDaAba(aba), 'o controle: antes do prazo, a aba espera').toBeHidden();
    await aba.evaluate(() => { window.__desvio = 65000; });
    await expect(erroDaAba(aba)).toHaveText(NAO_VEIO);
    const bytes = [...readFileSync(new URL('../../modelos/escala-cavok.xlsx', import.meta.url))];
    await aba.evaluate(dados => {
      const m = { tipo: 'arquivo', nome: 'escala-acpm-2026-11-11.xlsx', bytes: new Uint8Array(dados).buffer, nonce: '00000000-0000-4000-8000-000000000000' };
      window.dispatchEvent(new MessageEvent('message', { data: m, origin: window.location.origin, source: window.opener }));
    }, bytes);
    await expect(tabelaDaPlanilha(aba)).toBeVisible();
    await expect(erroDaAba(aba)).toBeHidden();
    await expect(estadoDaAba(aba)).toBeHidden();
  });

  test('a aba no celular: a planilha rola dentro da moldura, e a página não rola para o lado', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await abrirComExemplo(page);
    await irPara(page, 'apr');
    const aba = await cliqueComAba(page);
    await aba.setViewportSize({ width: 375, height: 800 });
    await expect(tabelaDaPlanilha(aba)).toBeVisible();
    expect(await aba.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await aba.locator('#rolagem').evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await semNome(aba, 'main')).toEqual([]);
  });
});
