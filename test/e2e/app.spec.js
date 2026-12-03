import { test, expect, abrir, irPara, abrirMenuDaConta, botaoDaTela, dataAberta, diaAnterior, diaSeguinte, relativoDaData, rotuloDaData, rotulosDasTelas, mudarData, botaoDoTrilho, abrirOTrilho, recolherOTrilho, linhaDaData, horariosFechados, trilho, caixaDe, abrirRestricoesDaData } from './fixtures.js';
import { GLOSSARIO } from '../../js/glossario.js';
import { FRASES_QUE_SAIRAM, FRASES_DO_MANUAL } from './manual-frases.js';

test.describe('Aplicação', () => {
  // linha-fix-polimento-da-tela (Pedro, 28/11): a navegação no topo (a Escala primeiro, os cadastros, o Rodízio e a Análise),
  // a linha das etapas embaixo dele, só na Escala; o título da página diz a tela
  test('abre na Escala, com a navegação do topo e a linha das etapas, na ordem de uso', async ({ page }) => {
    await abrir(page);
    await expect(page).toHaveTitle('Escala · AutoEscala');
    await expect(page.locator('meta[name="application-name"]')).toHaveAttribute('content', 'AutoEscala');
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'AutoEscala');
    await expect(rotulosDasTelas(page)).toHaveText(['Escala', 'Alunos', 'INVAs', 'Recursos', 'Cursos', 'Rodízio', 'Análise', 'Pedidos', 'Processamento', 'Escala', 'Aprovar']);
    await expect(page.locator('#s-esc')).toBeVisible();
    await expect(botaoDaTela(page, 'esc')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#s-rec')).toBeHidden();
  });

  // O localhost mostra a marca neutra, como a prévia (scripts/marcas.mjs); a da produção, a do ACPM, é a dos arquivos do
  // repositório (test/unit/marcas.test.js e test/unit/pasta-publicada.test.js)
  test('a marca neutra no topo e como ícone da página; no topo, o avião e "AutoEscala", alinhados, sem a sigla', async ({ page }) => {
    await abrir(page);
    const icone = page.locator('link[rel="icon"]');
    await expect(icone).toHaveAttribute('href', 'img/autoescala-32.png');
    expect((await page.request.get(await icone.evaluate(l => l.href))).ok()).toBe(true);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', 'img/autoescala-180.png');
    const logo = page.locator('.topo-marca img.topo-logo');
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute('alt', '');
    expect(await logo.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(page.locator('.topo-marca')).toHaveText('AutoEscala');
    const centros = await page.evaluate(() => ['.topo-logo', '.topo-titulo'].map(s => {
      const r = document.querySelector(s).getBoundingClientRect();
      return r.top + r.height / 2;
    }));
    expect(Math.max(...centros) - Math.min(...centros)).toBeLessThanOrEqual(1);
  });

  // linha-fix-polimento-da-tela (Pedro, 28/11): com o calendário aberto, a data fica só na linha dela, em cima dos avisos (o
  // alto do trilho sai); recolhido, ela fica no alto dele, curta
  test('a data em uso fica no trilho, em todas as telas: aberto, na linha em cima dos avisos; recolhido, no alto; o calendário troca o dia', async ({ page }) => {
    await abrir(page);
    await abrirOTrilho(page);
    await expect(linhaDaData(page)).toHaveText('Amanhã · quarta-feira · 11 de novembro');
    await expect(rotuloDaData(page)).toBeHidden();
    await irPara(page, 'proc');
    await expect(linhaDaData(page)).toBeVisible();
    await diaSeguinte(page);
    await expect(dataAberta(page)).toHaveAttribute('data-data', '2026-11-12');
    await expect(linhaDaData(page)).toHaveText('Quinta-feira · 12 de novembro');
    await recolherOTrilho(page);
    await expect(rotuloDaData(page)).toBeVisible();
    await expect(rotuloDaData(page)).toHaveText(/^qui\.\s*12\/11$/, { useInnerText: true });
    await expect(relativoDaData(page)).toBeHidden();
    await diaAnterior(page);
    await expect(dataAberta(page)).toHaveAttribute('data-data', '2026-11-11');
    await diaAnterior(page);
    await expect(dataAberta(page)).toHaveAttribute('data-data', '2026-11-10');
    await expect(relativoDaData(page)).toHaveText('hoje');
    await expect(relativoDaData(page)).toBeVisible();
  });

  for (const largura of [1280, 560, 360]) test(`o botão que recolhe o calendário não sai do lugar quando a data muda (${largura} px)`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 800 });
    await abrir(page);
    const caixas = () => botaoDoTrilho(page).evaluate(el => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.width)];
    });
    const inicial = await caixas();
    for (const data of ['2026-11-12', '2026-11-10', '2026-11-14', '2026-11-16', '2027-01-04', '2026-12-31']) {
      await mudarData(page, data);
      expect(await caixas(), data).toEqual(inicial);
    }
  });

  // Nenhum link de dentro de uma tela para outra (o "Abrir a Demanda" de Alunos saiu no passo A: os voos do aluno na data
  // ficam no detalhe dele, "Nesta data"); a navegação é a da linha
  test('navega pelas abas; sem os botões "Próximo" de um passo a passo', async ({ page }) => {
    await abrir(page);
    for (const tela of ['ins', 'alu', 'cur', 'proc', 'esc', 'analise', 'rec']) {
      await irPara(page, tela);
      await expect(botaoDaTela(page, tela)).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('main#conteudo > section.on')).toHaveCount(1);
      await expect(page).toHaveURL(new RegExp(`#/${tela}$`));
    }
    await expect(page).toHaveTitle('Recursos · AutoEscala');
    await expect(page.getByRole('button', { name: /^Próximo:/ })).toHaveCount(0);
    await expect(page.locator('main#conteudo a[href^="#/"]:not([href^="#/manual"]):not(#entrada-pedidos a)')).toHaveCount(0);
  });

  test('aplica a folha de estilos (tokens de cor, layout e fontes)', async ({ page }) => {
    const fontes = [];
    page.on('request', r => { if (r.url().startsWith('https://fonts.googleapis.com/css2?family=Barlow')) fontes.push(r.url()); });
    await abrir(page);
    const estilos = () => page.evaluate(() => ({
      tinta: getComputedStyle(document.documentElement).getPropertyValue('--ink').trim(),
      fundo: getComputedStyle(document.body).backgroundColor,
      fonte: getComputedStyle(document.body).fontFamily,
      secaoInativa: getComputedStyle(document.querySelector('#s-analise')).display,
      principalMax: getComputedStyle(document.querySelector('.casca')).maxWidth
    }));
    expect(await estilos()).toEqual({
      tinta: '#12263A', fundo: 'rgb(238, 242, 245)', fonte: expect.stringContaining('Barlow'), secaoInativa: 'none', principalMax: '1612px'
    });
    expect(fontes).toHaveLength(1);

    await abrirMenuDaConta(page);
    await page.locator('#btn-theme').click();
    expect((await estilos()).fundo).not.toBe('rgb(238, 242, 245)');
  });

  test('alterna o tema e lembra a escolha após recarregar', async ({ page }) => {
    await abrir(page);
    const html = page.locator('html');
    await abrirMenuDaConta(page);
    const tema = page.locator('#btn-theme');
    // Um interruptor com ícones (sol e lua), sem texto
    await expect(tema).toHaveAttribute('role', 'menuitemcheckbox');
    await expect(tema).toHaveAttribute('aria-label', 'Tema escuro');
    await expect(tema).toHaveAttribute('aria-checked', 'false');
    await expect(tema).toHaveText('');
    await expect(tema.locator('use')).toHaveCount(2);
    await tema.click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(tema).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#menu-conta')).toBeVisible();
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await abrirMenuDaConta(page);
    await page.locator('#btn-theme').click();
    await expect(html).toHaveAttribute('data-theme', 'light');
  });

  test('o botão Manual abre, de qualquer tela, o manual com as regras em vigor', async ({ page }) => {
    await abrir(page);
    await irPara(page, 'proc');
    await page.locator('#btn-manual').click();
    const manual = page.locator('#s-manual');
    await expect(manual).toBeVisible();
    await expect(page.locator('#s-proc')).toBeHidden();

    // As tabelas de regras saem do código (missões, pesos e rodízio; as janelas de operação saíram no J)
    await expect(page.locator('#manual-missoes tbody tr')).toHaveCount(18);
    await expect(page.locator('#manual-missoes tbody tr', { hasText: 'Cheque PC MLTE IFR' })).toContainText('Checador PC + Checador MLTE + Checador IFR');
    await expect(page.locator('#manual-janelas')).toHaveCount(0);
    await expect(page.locator('#manual-pesos')).toContainText('C152: 170 kg');
    await expect(page.locator('#manual-rodizio li')).toHaveText(['Voos de cheque', 'Voo MLTE (PA-34)', 'Voo noturno', 'Voo C172']);

    await expect(manual.locator('h2')).toHaveText('Manual do AutoEscala');
    // Nada das regras e dos nomes antigos (test/e2e/manual-frases.js)
    const texto = await manual.innerText();
    for (const antigo of FRASES_QUE_SAIRAM) {
      expect(texto, antigo).not.toContain(antigo);
    }
    await expect(manual.locator('h3')).toHaveText(['Primeiros passos: a rotina do operador', 'Perfis de acesso', 'As telas',
      'Como a escala é montada', 'Para o gestor', 'TV da recepção', 'Glossário', 'Perguntas frequentes']);
    // O Glossário sai do glossário das dicas
    await expect(page.locator('#manual-glossario-lista dt')).toHaveCount(Object.keys(GLOSSARIO).length);
    await expect(page.locator('#manual-glossario-lista')).toContainText(GLOSSARIO['horario-livre'].texto);
    // As telas na ordem da linha (as etapas, os cadastros, o Rodízio e o BI), com os nomes dos botões e das vistas
    await expect(manual.locator('#manual-telas h4')).toHaveText(['Pedidos', 'Processamento', 'Escala', 'Aprovar', 'Alunos', 'INVAs', 'Recursos', 'Cursos', 'Rodízio', 'Análise']);
    for (const novo of FRASES_DO_MANUAL) {
      expect(texto, novo).toContain(novo);
    }

    // O índice leva às seções e a linha continua funcionando
    await manual.locator('.manual-indice a[href="#manual-regras"]').click();
    await expect(page.locator('#manual-regras')).toBeInViewport();
    await irPara(page, 'esc');
    await expect(manual).toBeHidden();
  });

  test('o manual tem a largura das outras páginas, entre a margem e o trilho', async ({ page }) => {
    await abrir(page);
    await irPara(page, 'esc');
    // O bloco dos horários fechados nesta data (B: na Escala), da largura da página
    await abrirRestricoesDaData(page);
    const outra = await caixaDe(horariosFechados(page));
    await page.locator('#btn-manual').click();
    const cartao = await caixaDe(page.locator('#s-manual .pn').first());
    expect(Math.round(cartao.x)).toBe(Math.round(outra.x));
    expect(Math.round(cartao.width)).toBe(Math.round(outra.width));
    // À esquerda, a margem da página (16 px); à direita, o vão (12 px) até o trilho
    const lado = await trilho(page).boundingBox();
    expect(Math.round(cartao.x)).toBe(16);
    expect(Math.abs(lado.x - (cartao.x + cartao.width) - 12)).toBeLessThanOrEqual(1);
  });
});
