// Aprovar (H, #s-apr): as pendências da data, cada uma um link para onde se resolve (nada impede a aprovação), a Aprovação
// (as contagens ao lado do botão, o texto armado fixo), as exportações com o registro de cada uma e "Copiar o link". Quem
// só consulta lê e baixa, sem registrar. Aprovar, reabrir e "Fixar os N voos novos" em detalhe: aprovacao.spec.js
import { test, expect, abrir, irPara, entrar, prepararContexto, AMANHA, REGIOES, alternarVem, alvosPequenos, aprovar, abrirRestricoesDaData, instrutorAutomatico, refazer, soltarVoo, botaoAprovar, botaoReabrir, botaoDaTela, botaoDoLink, botaoExportar, botaoFixarNovos, contagemDasPendencias, dataAberta, diaSeguinte, estadoDaAprovacao, exportar, larguraDaPagina, mudarData, pendencias, reabrir, registroDaExportacao, semNome, situacaoDasExportacoes, tabelaDaPlanilha } from './fixtures.js';
import { textoDoConflito, ALGO_DEU_ERRADO } from './telas/operacao.js';
import { aluno, cenario, instrutor } from '../helpers/montar.js';
import { estadoSintetico } from '../helpers/estado.js';
import { comExemplo } from '../helpers/exemplo.js';
import { instalarSupabaseFalso, documentosAtuais, CONTAS } from './supabase-falso.js';

// Um voo com o aluno sem peso (um aviso) e uma missão que não entra (o instrutor não é habilitado no PA-34: um erro)
const comPendencias = () => cenario({ ins: [instrutor(1, 1)], stu: [aluno(1000, { p1: 390, p2: -1 }, { kg: 0 }), aluno(1001, { mis: 'Multimotor', eq: 'PA-34' })] });
const limpo = () => cenario({ ins: [instrutor(1, 9), instrutor(2, 9)], stu: [aluno(1000, { p1: 390, p2: -1 }), aluno(1001, { p1: 500, p2: -1 })] });

test.describe('A tela de Aprovar', () => {
  test('os controles saíram da Escala: a barra dela fica sem os arquivos, o link e a aprovação', async ({ page }) => {
    await abrir(page, { estado: limpo() });
    for (const botao of [botaoAprovar(page), ...['csv', 'pdf', 'xlsx'].map(t => botaoExportar(page, t)), botaoDoLink(page)]) {
      await expect(botao).toHaveCount(1);
      await expect(botao).toBeHidden();
    }
    await irPara(page, 'apr');
    await expect(page.locator('#s-apr h2')).toHaveText('Aprovar');
    await expect(page.locator('#s-apr h3')).toHaveText(['Pendências', 'Aprovação', 'Exportações']);
    for (const botao of [botaoAprovar(page), ...['csv', 'pdf', 'xlsx'].map(t => botaoExportar(page, t)), botaoDoLink(page)]) await expect(botao).toBeVisible();
  });

  test('o endereço #/apr abre a tela, também ao recarregar; Voltar devolve a Escala', async ({ page }) => {
    await abrir(page, { estado: limpo() });
    await irPara(page, 'apr');
    await page.reload();
    await expect(page.locator('#s-apr')).toBeVisible();
    await expect(estadoDaAprovacao(page)).toHaveText('Escala ainda não aprovada.');
    await page.goBack();
    await expect(page.locator('#s-esc')).toBeVisible();
  });
});

test.describe('As pendências', () => {
  test('cada uma é um link para onde se resolve, o erro antes do aviso; o clique leva à tela, com o foco no título', async ({ page }) => {
    await abrir(page, { estado: comPendencias() });
    await irPara(page, 'apr');
    await expect(pendencias(page)).toHaveCount(2);
    await expect(pendencias(page).nth(0)).toContainText('Aluno 1001');
    await expect(pendencias(page).nth(0)).toHaveAttribute('data-gravidade', 'erro');
    await expect(pendencias(page).nth(1)).toHaveAttribute('data-gravidade', 'aviso');
    await expect(pendencias(page).nth(0).getByRole('link')).toHaveAccessibleName(/^Erro Aluno 1001/);
    await pendencias(page).nth(0).getByRole('link').click();
    await expect(page.locator('#s-esc h2')).toBeFocused();
    await expect(botaoDaTela(page, 'esc')).toHaveAttribute('aria-current', 'page');
  });

  test('a do que se resolve noutra tela leva a ela (o avião perto da revisão, a Recursos)', async ({ page }) => {
    await abrir(page, { estado: { ...limpo(), av: { ...limpo().av, 'SALA-GROUND': false } } });
    await irPara(page, 'apr');
    await pendencias(page, 'A Sala Ground está indisponível nesta data').getByRole('link').click();
    await expect(page.locator('#s-rec')).toBeVisible();
    await expect(botaoDaTela(page, 'rec')).toHaveAttribute('aria-current', 'page');
  });

  test('a Secretaria não abre Recursos: a pendência dela é só texto, sem link', async ({ page, context }) => {
    const estado = limpo();
    await instalarSupabaseFalso(context, documentosAtuais({ ...estado, av: { ...estado.av, 'SALA-GROUND': false } }, AMANHA));
    await entrar(page, CONTAS.secretaria, { url: `./?supabase=teste&data=${AMANHA}` });
    await irPara(page, 'apr');
    const item = pendencias(page, 'A Sala Ground está indisponível nesta data');
    await expect(item).toBeVisible();
    await expect(item.getByRole('link')).toHaveCount(0);
  });

  test('sem nenhuma, a frase, e a contagem ao lado do botão diz o mesmo', async ({ page }) => {
    await abrir(page, { estado: limpo() });
    await irPara(page, 'apr');
    await expect(pendencias(page)).toHaveCount(0);
    await expect(page.locator('#pendencias-vazio')).toHaveText('Nada pendente nesta data.');
    await expect(contagemDasPendencias(page)).toHaveText('Nada pendente nesta data.');
  });

  test('a lista não é uma região viva, e nada é anunciado quando ela muda', async ({ page }) => {
    await abrir(page, { estado: comPendencias() });
    await irPara(page, 'apr');
    expect(await page.locator('#s-apr').evaluate(s => s.querySelectorAll('[aria-live], [role="status"], [role="alert"]').length)).toBe(0);
    await expect(page.locator('#anuncio')).toBeEmpty();
  });
});

test.describe('A Aprovação', () => {
  test('com pendências, aprovar não é impedido: as contagens ficam ao lado do botão, e o texto armado é sempre o mesmo', async ({ page }) => {
    await abrir(page, { estado: comPendencias() });
    await irPara(page, 'apr');
    await expect(contagemDasPendencias(page)).toHaveText('1 missão fora da escala e 1 aviso.');
    await expect(botaoAprovar(page)).toHaveAccessibleDescription(/^1 missão fora da escala e 1 aviso\./);
    await botaoAprovar(page).click();
    await expect(botaoAprovar(page)).toHaveText('Confirmar aprovação');
    await expect(contagemDasPendencias(page)).toHaveText('1 missão fora da escala e 1 aviso.');
    await botaoAprovar(page).click();
    await expect(estadoDaAprovacao(page)).toHaveText('Escala aprovada em 10/11 às 12:00.');
    await expect(botaoReabrir(page)).toBeFocused();
    // A missão fora da escala continua à vista depois de aprovar (o aviso do peso, não: aprovar o tira da escala conferida)
    await expect(pendencias(page, 'Aluno 1001')).toBeVisible();
    await expect(contagemDasPendencias(page)).toHaveText('1 missão fora da escala.');
  });

  test('reabrir diz quando e quem', async ({ page, context }) => {
    await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.operador);
    await aprovar(page, { voltar: false });
    await expect(estadoDaAprovacao(page)).toHaveText('Escala aprovada em 10/11 às 12:00 por Operador de Teste.');
    await reabrir(page, { voltar: false });
    await expect(estadoDaAprovacao(page)).toHaveText('Escala ainda não aprovada. Reaberta em 10/11 às 12:00 por Operador de Teste.');
    await expect(botaoAprovar(page)).toBeFocused();
  });

  test('com dois voos que entraram depois da aprovação, o botão diz quantos e os fixa, com o foco no Reabrir', async ({ page }) => {
    const estado = { ...limpo(), fixos: {}, aprovacao: { em: '2026-11-10T14:00:00.000Z', por: '' } };
    await abrir(page, { estado });
    await irPara(page, 'apr');
    await expect(botaoFixarNovos(page)).toHaveText('Fixar os 2 voos novos');
    await botaoFixarNovos(page).click();
    await expect(botaoFixarNovos(page)).toHaveCount(0);
    await expect(botaoReabrir(page)).toBeFocused();
  });

  test('a confirmação armada não vale para outra data: trocada a data, o botão volta a ser o de antes', async ({ page }) => {
    await abrir(page, { estado: limpo() });
    await irPara(page, 'apr');
    await botaoAprovar(page).click();
    await expect(botaoAprovar(page)).toHaveText('Confirmar aprovação');
    // O botão armado saiu da tela (não é só o prazo dos dois cliques que passou)
    const armado = await botaoAprovar(page).elementHandle();
    await diaSeguinte(page);
    expect(await armado.evaluate(el => el.isConnected)).toBe(false);
    await mudarData(page, AMANHA);
    await expect(botaoAprovar(page)).toHaveText('Aprovar escala');
    await expect(estadoDaAprovacao(page)).toHaveText('Escala ainda não aprovada.');
  });

  test('a leitura dos pedidos não desarma o botão nem troca o que tem o foco', async ({ page }) => {
    await abrir(page, { estado: limpo() });
    await irPara(page, 'apr');
    const antes = await botaoAprovar(page).elementHandle();
    await botaoAprovar(page).click();
    await page.evaluate(async () => {
      const { redesenhar } = await import('./js/redesenho.js');
      redesenhar('pedidos');
    });
    await expect(botaoAprovar(page)).toHaveText('Confirmar aprovação');
    expect(await antes.evaluate(el => el.isConnected && el === document.activeElement)).toBe(true);
  });
});

test.describe('As exportações', () => {
  test('o registro diz quem, e só o do arquivo baixado muda; outra data tem o dela', async ({ page, context }) => {
    await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    await exportar(page, 'pdf');
    await expect(registroDaExportacao(page, 'pdf')).toHaveText('Exportado em 10/11 às 12:00 por Operador de Teste.');
    await expect(registroDaExportacao(page, 'csv')).toHaveText('Ainda não exportado.');
    await expect(situacaoDasExportacoes(page)).toHaveText('Exportada');
    await expect(botaoExportar(page, 'pdf')).toBeFocused();
    await diaSeguinte(page);
    await expect(registroDaExportacao(page, 'pdf')).toHaveText('Ainda não exportado.');
    await expect(situacaoDasExportacoes(page)).toHaveCount(0);
  });

  test('a exportação que termina com outra data aberta não é registrada em nenhuma', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    let liberar;
    const segurado = new Promise(resolve => { liberar = resolve; });
    await page.route('**/modelos/escala-cavok.xlsx', async rota => { await segurado; await rota.continue(); });
    const [aba] = await Promise.all([context.waitForEvent('page'), botaoExportar(page, 'xlsx').click()]);
    await mudarData(page, '2026-11-12');
    liberar();
    await expect(tabelaDaPlanilha(aba)).toBeVisible();
    await expect(page.locator('#toast-box .toast', { hasText: 'Planilha aberta numa aba nova' })).toBeVisible();
    await expect(registroDaExportacao(page, 'xlsx')).toHaveText('Ainda não exportado.');
    expect(servidor.dias.get(AMANHA).conteudo.exportacoes || {}).toEqual({});
    await mudarData(page, AMANHA);
    await expect(registroDaExportacao(page, 'xlsx')).toHaveText('Ainda não exportado.');
  });
});

test('a exportação que fica desatualizada é anunciada uma vez, também noutra tela', async ({ page }) => {
  await abrir(page, { estado: cenario({ ins: [instrutor(1, 9)], stu: [aluno(1000, { p1: 390, p2: -1 })] }) });
  await exportar(page, 'csv');
  await irPara(page, 'ins');
  await alternarVem(page, 1, false);
  await expect(page.locator('#anuncio')).toHaveText('A escala mudou depois da exportação: CSV');
  await page.evaluate(() => { document.getElementById('anuncio').textContent = ''; });
  await page.evaluate(async () => {
    const { redesenhar } = await import('./js/redesenho.js');
    redesenhar('escala');
  });
  await page.waitForTimeout(100);
  await expect(page.locator('#anuncio')).toBeEmpty();
});

for (const conta of ['gestor', 'secretaria']) {
  test(`${conta}: lê as pendências, o estado e o registro, baixa o arquivo sem registrar e não aprova`, async ({ page, context }) => {
    const estado = { ...comExemplo(estadoSintetico()), exportacoes: { csv: { em: '2026-11-10T14:00:00.000Z', por: 'Operador 01', impressao: '00000000' } } };
    const servidor = await instalarSupabaseFalso(context, documentosAtuais(estado, AMANHA));
    await entrar(page, CONTAS[conta], { url: `./?supabase=teste&data=${AMANHA}` });
    await irPara(page, 'apr');
    await expect(estadoDaAprovacao(page)).toHaveText('Escala ainda não aprovada. Quem só consulta não aprova.');
    for (const botao of [botaoAprovar(page), botaoReabrir(page), botaoFixarNovos(page)]) await expect(botao).toBeHidden();
    await expect(registroDaExportacao(page, 'csv')).toHaveText('Exportado em 10/11 às 11:00 por Operador 01. A escala mudou depois.');
    for (const tipo of ['csv', 'pdf', 'xlsx']) await exportar(page, tipo);
    await expect(registroDaExportacao(page, 'pdf')).toHaveText('Ainda não exportado.');
    // O link: o Gestor o copia; a Secretaria não o vê (como antes, na Escala)
    if (conta === 'gestor') await expect(botaoDoLink(page)).toBeVisible();
    else await expect(botaoDoLink(page)).toBeHidden();
    expect(servidor.gravacoes).toEqual([]);
  });
}

test('a data sem voo: nada a aprovar, sem o botão', async ({ page }) => {
  await abrir(page);
  await irPara(page, 'apr');
  await expect(estadoDaAprovacao(page)).toHaveText('Nenhum voo nesta data: não há escala para aprovar.');
  await expect(botaoAprovar(page)).toHaveCount(0);
  await expect(dataAberta(page)).toHaveAttribute('data-data', AMANHA);
});

for (const largura of [1280, 800, 375, 320]) {
  test(`${largura} px: a página não rola para o lado, os controles têm nome e, no celular, 44 px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 740 });
    // A da Sala Ground tem uma linha só: a altura dela vem do alvo de toque
    const estado = comPendencias();
    await abrir(page, { estado: { ...estado, av: { ...estado.av, 'SALA-GROUND': false } } });
    await irPara(page, 'apr');
    await expect(pendencias(page)).toHaveCount(3);
    const conferir = async () => {
      expect(await larguraDaPagina(page)).toBeLessThanOrEqual(largura);
      expect(await semNome(page, REGIOES.tela)).toEqual([]);
      if (largura < 640) expect(await alvosPequenos(page)).toEqual([]);
      // No tablet também (a pendência de uma linha só)
      if (largura < 1024) expect(await page.locator('#s-apr a.pendencia').evaluateAll(as => as.map(a => a.getBoundingClientRect().height).filter(h => h < 44))).toEqual([]);
      const fora = await page.locator('#s-apr').evaluate(s => [...s.querySelectorAll('button, a[href], p, li, span')]
        .filter(el => el.checkVisibility() && !el.matches('.sr')).filter(el => { const r = el.getBoundingClientRect(); return r.left < 0 || r.right > document.documentElement.clientWidth + 0.5; })
        .map(el => el.id || el.className || el.tagName));
      expect(fora).toEqual([]);
    };
    await conferir();
    // Com a exportação desatualizada, o registro mais comprido
    await exportar(page, 'csv');
    await irPara(page, 'ins');
    await alternarVem(page, 1, false);
    await irPara(page, 'apr');
    await expect(registroDaExportacao(page, 'csv')).toContainText('A escala mudou depois.');
    await conferir();
    await irPara(page, 'ins');
    await alternarVem(page, 1, true);
    await irPara(page, 'apr');
    await aprovar(page, { voltar: false });
    await conferir();
  });
}

// O que nenhum outro teste pegava (mutações): a guarda de quem só consulta e o texto escapado das pendências
test.describe('Aprovar, as guardas', () => {
  test('quem só consulta não aprova, nem com o botão acionado pelo código: nada muda na memória nem no dia', async ({ page }) => {
    await abrir(page, { estado: cenario({ ins: [instrutor(1, 9)], stu: [aluno(1000, { p1: 390, p2: -1 })] }) });
    await irPara(page, 'apr');
    const r = await botaoAprovar(page).evaluate(async b => {
      const { S } = await import('./js/state.js');
      document.body.setAttribute('data-role', 'gestor');
      b.click();
      const armou = Boolean(b.dataset.arm);
      b.click();
      return { armou, aprovacao: S.aprovacao, fixos: Object.keys(S.fixos || {}) };
    });
    expect(r).toEqual({ armou: false, aprovacao: null, fixos: [] });
  });

  test('o nome do aluno numa pendência é texto, nunca HTML', async ({ page }) => {
    const nome = '<img id="injetada" src="data:,x">';
    await abrir(page, { estado: cenario({ ins: [instrutor(1, 9)], stu: [aluno(1000, { nm: nome, p1: 390, p2: -1, kg: 0 })] }) });
    await irPara(page, 'apr');
    await expect(page.locator('#s-apr')).toContainText(nome);
    await expect(page.locator('#injetada')).toHaveCount(0);
  });
});

// A gravação recusada pelo servidor (C13, Pedro, 29/11: "show an error saying something is wrong with the server and to try
// again later"): a faixa do alto diz, em português simples, que algo deu errado no servidor e para tentar de novo mais
// tarde; nenhum aviso diz o contrário; e a tela volta ao que está gravado (a data é lida de novo: sem "Reabrir a escala" nem
// os pinos da aprovação recusada). Também o "Soltar" e o "Automático" das restrições do operador, na Escala (o Automático
// na escala não aprovada, que pergunta antes, e na aprovada, sem o motor). O 409 (outra pessoa gravou antes) é o conflito de
// sempre, com a tela só para consulta (aprovacao.spec.js)
test.describe('A gravação recusada não diz que deu certo, e a tela volta ao que está gravado', () => {
  const SUCESSO = {
    aprovar: 'Escala aprovada: os voos ficam fixos.', reabrir: 'Escala reaberta.', fixar: 'Voo novo fixado',
    soltar: 'Voo solto: o app escalou de novo.', automatico: 'O app volta a escolher o instrutor deste voo.', 'automatico na aprovada': 'A escolha do instrutor saiu do pedido'
  };
  const APROVADA = { em: '2026-11-10T14:00:00.000Z', por: 'Operador de Teste' };
  const acoes = ['aprovar', 'reabrir', 'fixar', 'soltar', 'automatico', 'automatico na aprovada'];
  // A recusa: o status da resposta (400, o dado recusado; 403, sem permissão; 413, grande demais); false, a gravação que dá certo
  const recusas = acao => (acao === 'aprovar' ? [false, 400, 403, 413] : [false, 400]);
  // A tela como está gravada, depois da recusa: o botão da ação de volta
  const deVolta = {
    aprovar: async page => { await expect(botaoAprovar(page)).toBeVisible(); await expect(botaoReabrir(page)).toBeHidden(); },
    reabrir: async page => { await expect(botaoReabrir(page)).toBeVisible(); await expect(botaoAprovar(page)).toBeHidden(); },
    fixar: page => expect(botaoFixarNovos(page)).toBeVisible(),
    soltar: page => expect(soltarVoo(page, '1000_0_1')).toBeVisible(),
    automatico: page => expect(instrutorAutomatico(page, '1001_0_1')).toBeVisible(),
    'automatico na aprovada': page => expect(instrutorAutomatico(page, '1001_0_1')).toBeVisible()
  };
  for (const [acao, recusa] of acoes.flatMap(a => recusas(a).map(r => [a, r]))) {
    test(`${acao}, ${recusa ? `recusada (${recusa}): a faixa do alto, e a tela volta ao que está gravado` : 'gravada: o aviso de sempre (o controle)'}`, async ({ browser }) => {
      const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
      await prepararContexto(contexto);
      const estado = limpo();
      if (['reabrir', 'fixar', 'automatico na aprovada'].includes(acao)) estado.aprovacao = APROVADA;
      if (acao === 'fixar') estado.fixos = { '1000_0_1': { a: 390, b: 450, r: 'PP-LJV', insId: 1 } };
      // O 1000 agendado à mão; o 1001 com o INVA 2 escolhido
      if (acao === 'soltar') estado.fixos = { '1000_0_1': { a: 820, b: 880, r: 'PP-LJV', insId: 1, agendado: true } };
      if (acao.startsWith('automatico')) estado.stu[1].insId = 2;
      const servidor = await instalarSupabaseFalso(contexto, documentosAtuais(estado, AMANHA));
      const page = await contexto.newPage();
      await entrar(page, CONTAS.operador);
      if (['soltar', 'automatico', 'automatico na aprovada'].includes(acao)) await abrirRestricoesDaData(page);
      else await irPara(page, 'apr');
      const avisos = [];
      await page.exposeFunction('__aviso', t => avisos.push(t));
      await page.evaluate(() => new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => window.__aviso(n.textContent)))).observe(document.querySelector('#toast-box'), { childList: true, subtree: true }));
      if (recusa) servidor.falharGravacoes(1, recusa);
      const gravado = JSON.stringify(servidor.dias.get(AMANHA));
      const antes = servidor.gravacoes.length;
      if (acao === 'fixar') await botaoFixarNovos(page).click();
      else if (acao === 'soltar') { await soltarVoo(page, '1000_0_1').click(); await refazer(page); }
      else if (acao === 'automatico') { await instrutorAutomatico(page, '1001_0_1').click(); await refazer(page); }
      else if (acao === 'automatico na aprovada') await instrutorAutomatico(page, '1001_0_1').click();
      else await (acao === 'aprovar' ? aprovar : reabrir)(page, { voltar: false });
      if (recusa) {
        await expect(textoDoConflito(page)).toHaveText(ALGO_DEU_ERRADO);
        await deVolta[acao](page);
        await page.waitForTimeout(400);
        expect(avisos.filter(t => t.includes(SUCESSO[acao]))).toEqual([]);
        expect(JSON.stringify(servidor.dias.get(AMANHA)), 'nada gravado').toBe(gravado);
        await expect(textoDoConflito(page), 'a faixa continua depois de a data ser lida de novo').toHaveText(ALGO_DEU_ERRADO);
      } else {
        await expect.poll(() => servidor.gravacoes.length).toBeGreaterThan(antes);
        await expect.poll(() => avisos.filter(t => t.includes(SUCESSO[acao])).length).toBeGreaterThan(0);
      }
      await contexto.close();
    });
  }
});
