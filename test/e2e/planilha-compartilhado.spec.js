// O Excel no modo compartilhado (o Supabase falso, com o Storage de test/e2e/falso/armazenamento.js): a planilha vai para o
// bucket privado das planilhas temporárias e a aba nova a lê pelo link assinado de 1 h, que serve também em outro computador
// sem login. O registro da exportação (o H) é escrito quando a aba mostrou a planilha. O link vencido, o Storage fora do ar
// (a aba recebe o arquivo direto, sem link), o Gestor e a limpeza das planilhas antigas
import { readFile } from 'node:fs/promises';
import { test, expect, prepararContexto, vigiarErros, entrar, irPara, AMANHA, AGORA, abrirPlanilhaNaAba, baixarPelaAba, tabelaDaPlanilha, botaoCopiarDaAba, erroDaAba,
  estadoDaAba, botaoExportar, registroDaExportacao } from './fixtures.js';
import { instalarSupabaseFalso, documentosAtuais, CONTAS } from './supabase-falso.js';
import { comExemplo } from '../helpers/exemplo.js';
import { estadoSintetico } from '../helpers/estado.js';

const NOME_NO_BANCO = new RegExp(`^escala-acpm-${AMANHA}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.xlsx$`);
const textosDaTabela = aba => tabelaDaPlanilha(aba).locator('tr').evaluateAll(linhas => linhas.map(l => [...l.cells].map(c => c.textContent)));
const servidorComExemplo = context => instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
const SEM_LINK = 'Sem link: esta planilha está só nesta aba (o arquivo não foi enviado ao servidor). Baixar funciona normalmente.';
// O aviso do app quando a aba abriu sem link (o servidor não guardou ou não entregou o arquivo): não é o de sucesso
const avisoSemLink = page => page.locator('#toast-box .toast:not(.ok)').filter({ hasText: 'Planilha aberta numa aba nova, sem link: o servidor não respondeu. "Baixar" na aba funciona.' });

test.describe('O Excel numa aba nova, pelo link assinado (modo compartilhado)', () => {
  test('o operador: a planilha vai para o bucket, a aba a abre pelo link, "Baixar" dá o mesmo arquivo e a exportação fica registrada', async ({ page, context }) => {
    const servidor = await servidorComExemplo(context);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    const aba = await abrirPlanilhaNaAba(page);
    expect([...servidor.planilhas.keys()]).toEqual([expect.stringMatching(NOME_NO_BANCO)]);
    const [nome] = servidor.planilhas.keys();
    expect(servidor.planilhas.get(nome).dono).toBe(CONTAS.operador.id);
    // O endereço da aba é o do link (recarregar e copiar abrem a mesma planilha)
    const endereco = new URLSearchParams(new URL(aba.url()).hash.slice(1));
    expect(endereco.get('arquivo')).toMatch(new RegExp(`^https://acpm-teste\\.supabase\\.invalid/storage/v1/object/sign/exportacoes/${nome.replace(/\./g, '\\.')}\\?token=.+&download=escala-acpm-${AMANHA}\\.xlsx$`));
    expect(endereco.get('nome')).toBe(`escala-acpm-${AMANHA}.xlsx`);
    await expect(aba.locator('#validade')).toHaveText(/^O link vale até \d{2}:\d{2} \(1 hora\)\. Depois disso, exporte de novo no AutoEscala\.$/);
    await expect(botaoCopiarDaAba(aba)).toBeVisible();
    await expect(page.locator('#toast-box .toast.ok').filter({ hasText: 'Planilha aberta numa aba nova.' })).toBeVisible();
    await expect.poll(() => Object.keys(servidor.dias.get(AMANHA).conteudo.exportacoes || {})).toEqual(['xlsx']);
    await expect(registroDaExportacao(page, 'xlsx')).toHaveText(/^Exportado em /);
    const baixada = await baixarPelaAba(aba);
    expect(baixada.suggestedFilename()).toBe(`escala-acpm-${AMANHA}.xlsx`);
    expect(Buffer.compare(await readFile(await baixada.path()), servidor.planilhas.get(nome).bytes)).toBe(0);
    // Recarregar a aba: a mesma planilha, pelo link
    const antes = await textosDaTabela(aba);
    await aba.reload();
    await expect(tabelaDaPlanilha(aba)).toBeVisible();
    expect(await textosDaTabela(aba)).toEqual(antes);
  });

  test('"Copiar link": em outro navegador, sem login, a mesma planilha; depois de 1 h, o link venceu', async ({ page, context, browser }) => {
    const servidor = await servidorComExemplo(context);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    const aba = await abrirPlanilhaNaAba(page);
    await botaoCopiarDaAba(aba).click();
    await expect(aba.locator('#estado')).toHaveText('Link copiado: quem abrir vê esta planilha até o link vencer, sem entrar no AutoEscala.');
    const link = await aba.evaluate(() => navigator.clipboard.readText());
    expect(link).toBe(aba.url());
    const daqui = await textosDaTabela(aba);
    // O computador do CAVOK: outro navegador, sem conta
    const outro = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await prepararContexto(outro);
    await servidor.instalar(outro);
    const cavok = await outro.newPage();
    await cavok.goto(link);
    await expect(tabelaDaPlanilha(cavok)).toBeVisible();
    expect(await textosDaTabela(cavok)).toEqual(daqui);
    // 61 minutos depois (o relógio do servidor), o link não vale mais
    servidor.avancarRelogio(61);
    await cavok.reload();
    await expect(erroDaAba(cavok)).toHaveText('O link expirou ou não vale mais. Exporte de novo no AutoEscala (Aprovar › Excel).');
    await expect(tabelaDaPlanilha(cavok)).toHaveCount(0);
    await aba.reload();
    await expect(erroDaAba(aba)).toHaveText('O link expirou ou não vale mais. Exporte de novo no AutoEscala (Aprovar › Excel).');
    await outro.close();
  });

  test('o Storage fora do ar: a aba recebe o arquivo direto (sem link), "Baixar" funciona e a exportação fica registrada', async ({ browser }) => {
    const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await prepararContexto(contexto);
    const servidor = await servidorComExemplo(contexto);
    const page = await contexto.newPage();
    const erros = vigiarErros(page, { statusEsperados: [503] });
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    servidor.falhar('/storage/v1/object/', 1);
    const aba = await abrirPlanilhaNaAba(page);
    await expect(aba.locator('#validade')).toHaveText(SEM_LINK);
    await expect(botaoCopiarDaAba(aba)).toBeHidden();
    await expect(avisoSemLink(page)).toBeVisible();
    expect(servidor.planilhas.size).toBe(0);
    const baixada = await baixarPelaAba(aba);
    expect(baixada.suggestedFilename()).toBe(`escala-acpm-${AMANHA}.xlsx`);
    expect((await readFile(await baixada.path())).subarray(0, 2).toString()).toBe('PK');
    await expect.poll(() => Object.keys(servidor.dias.get(AMANHA).conteudo.exportacoes || {})).toEqual(['xlsx']);
    expect(erros).toEqual([]);
    await contexto.close();
  });

  test('o gestor: a planilha vai para o bucket e abre pelo link, sem registrar a exportação; limpa só as antigas dele', async ({ page, context }) => {
    const servidor = await servidorComExemplo(context);
    const doOperador = 'escala-acpm-2026-11-01-00000000-0000-4000-8000-000000000001.xlsx';
    const doGestor = 'escala-acpm-2026-11-01-00000000-0000-4000-8000-000000000002.xlsx';
    servidor.semearPlanilha(doOperador, { horasAtras: 5, conta: CONTAS.operador });
    servidor.semearPlanilha(doGestor, { horasAtras: 5, conta: CONTAS.gestor });
    await entrar(page, CONTAS.gestor, { url: `./?supabase=teste&data=${AMANHA}` });
    await irPara(page, 'apr');
    const aba = await abrirPlanilhaNaAba(page);
    await expect(botaoCopiarDaAba(aba)).toBeVisible();
    const enviadas = [...servidor.planilhas].filter(([nome]) => NOME_NO_BANCO.test(nome));
    expect(enviadas.map(([, p]) => p.dono)).toEqual([CONTAS.gestor.id]);
    await expect.poll(() => servidor.planilhas.has(doGestor)).toBe(false);
    expect(servidor.planilhas.has(doOperador), 'a do operador continua: cada conta só vê e apaga as suas').toBe(true);
    await expect(registroDaExportacao(page, 'xlsx')).toHaveText('Ainda não exportado.');
    expect(servidor.gravacoes).toEqual([]);
  });

  test('a limpeza: a exportação do operador apaga as planilhas dele de mais de 2 h; as recentes e as de outra conta ficam', async ({ page, context }) => {
    const servidor = await servidorComExemplo(context);
    const antiga = 'escala-acpm-2026-11-09-00000000-0000-4000-8000-000000000003.xlsx';
    const recente = 'escala-acpm-2026-11-10-00000000-0000-4000-8000-000000000004.xlsx';
    const daSecretaria = 'escala-acpm-2026-11-09-00000000-0000-4000-8000-000000000005.xlsx';
    servidor.semearPlanilha(antiga, { horasAtras: 3, conta: CONTAS.operador });
    servidor.semearPlanilha(recente, { horasAtras: 0.5, conta: CONTAS.operador });
    servidor.semearPlanilha(daSecretaria, { horasAtras: 3, conta: CONTAS.secretaria });
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    await abrirPlanilhaNaAba(page);
    await expect.poll(() => servidor.planilhas.has(antiga)).toBe(false);
    expect(servidor.planilhas.has(recente)).toBe(true);
    expect(servidor.planilhas.has(daSecretaria), 'o operador não vê a da secretaria').toBe(true);
    expect([...servidor.planilhas.keys()].filter(n => NOME_NO_BANCO.test(n))).toHaveLength(1);
    expect(servidor.chamadasAoArmazenamento.filter(c => c.rota === 'remocao').map(c => [c.perfil, c.status])).toEqual([['operador', 200]]);
  });

  test('a aba fechada antes de responder (um bloqueador que a fecha): a planilha é baixada, e nada vai para o servidor', async ({ page, context }) => {
    const servidor = await servidorComExemplo(context);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    // A aba nova fecha antes de dizer que está esperando (o módulo dela nem roda)
    await context.route('**/js/visualizador.js', route => route.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.close();' }));
    const baixada = page.waitForEvent('download');
    const [aba] = await Promise.all([context.waitForEvent('page'), botaoExportar(page, 'xlsx').click()]);
    await aba.waitForEvent('close');
    expect((await baixada).suggestedFilename()).toBe(`escala-acpm-${AMANHA}.xlsx`);
    await expect(page.locator('#toast-box .toast').filter({ hasText: 'A aba nova fechou antes de receber a planilha: ela foi baixada.' })).toBeVisible();
    expect(servidor.planilhas.size, 'sem a aba, o arquivo não fica no servidor').toBe(0);
    expect(servidor.chamadasAoArmazenamento).toEqual([]);
  });

  test('o envio ao Storage que não responde: depois de 20 s a aba recebe o arquivo direto, e o app avisa que não há link', async ({ page, context }) => {
    const servidor = await servidorComExemplo(context);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    await page.clock.install({ time: AGORA });
    const liberar = servidor.segurar('/storage/v1/object/exportacoes/', { metodo: 'POST' });
    const envio = page.waitForRequest(r => r.method() === 'POST' && new URL(r.url()).pathname.startsWith('/storage/v1/object/exportacoes/'));
    const [aba] = await Promise.all([context.waitForEvent('page'), botaoExportar(page, 'xlsx').click()]);
    await envio;
    await expect(estadoDaAba(aba)).toHaveText('Montando a planilha…');
    await page.clock.runFor(19_000);
    await expect(tabelaDaPlanilha(aba)).toHaveCount(0);
    await page.clock.runFor(1_500);
    await expect(tabelaDaPlanilha(aba)).toBeVisible();
    await expect(aba.locator('#validade')).toHaveText(SEM_LINK);
    await expect(avisoSemLink(page)).toBeVisible();
    await expect.poll(() => Object.keys(servidor.dias.get(AMANHA).conteudo.exportacoes || {})).toEqual(['xlsx']);
    // O botão volta a funcionar: outro clique abre outra aba
    const [outra] = await Promise.all([context.waitForEvent('page'), botaoExportar(page, 'xlsx').click()]);
    await expect(estadoDaAba(outra)).toBeAttached();
    liberar();
  });

  test('o link que não responde na aba: depois de 20 s a aba desiste e recebe o arquivo direto do app', async ({ page, context }) => {
    const servidor = await servidorComExemplo(context);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    await page.clock.install({ time: AGORA });
    const liberar = servidor.segurar('/storage/v1/object/sign/', { metodo: 'GET' });
    const leitura = context.waitForEvent('request', r => r.method() === 'GET' && new URL(r.url()).pathname.startsWith('/storage/v1/object/sign/'));
    const [aba] = await Promise.all([context.waitForEvent('page'), botaoExportar(page, 'xlsx').click()]);
    await leitura;
    await expect(estadoDaAba(aba)).toHaveText('Abrindo a planilha…');
    await page.clock.runFor(20_500);
    await expect(tabelaDaPlanilha(aba)).toBeVisible();
    await expect(aba.locator('#validade')).toHaveText(SEM_LINK);
    await expect(erroDaAba(aba)).toBeHidden();
    await expect(avisoSemLink(page)).toBeVisible();
    expect(servidor.planilhas.size, 'o arquivo foi para o servidor (a aba é que não o leu)').toBe(1);
    liberar();
  });
});
