// A casca (F1a): a linha das etapas no lugar das abas, as telas com nome e endereço (#/<tela>[/<item>]), quem vê cada uma,
// Aprovar, Voltar e Avançar, a rolagem de cada entrada e o estado da linha (aberta, recolhida ou a faixa do celular). Os
// padrões do produto, de propósito: nenhum teste guarda uma preferência antes
import { test, expect, abrir, abrirComExemplo, entrar, irPara, abrirEscala, aprovar, botaoAprovar, botaoReabrir, estadoDaAprovacao, exportar, botaoDaTela, botaoDaEscala, rotulosDasTelas, mudarData, AMANHA, REGIOES, botaoDoTrilho, rotuloDaData, botaoDoMenuDaConta, larguraDaPagina, percorrerTelas, semNome, trilhoParado } from './fixtures.js';
import { razaoDeContraste } from '../helpers/contraste.js';
import { instalarSupabaseFalso, documentosAtuais, CONTAS } from './supabase-falso.js';
import { estadoSintetico } from '../helpers/estado.js';
import { comExemplo } from '../helpers/exemplo.js';

// Os padrões do produto: nada guardado neste navegador (o trilho ao lado a partir de 1280 px, a linha pela largura)
test.use({ preferencias: false });

const atual = page => page.locator('[aria-current="page"]');
const cartao = (page, id) => page.locator(`#linha li.estagio[data-estagio="${id}"]`);
const endereco = page => new URL(page.url());

test.describe('A linha e as telas', () => {
  test('cada cartão e cada link abre a tela dele, com o endereço e um só aria-current', async ({ page }) => {
    await abrirComExemplo(page);
    await expect(page).toHaveURL(/#\/esc$/);
    for (const [tela, secao] of [['age', 's-age'], ['proc', 's-proc'], ['esc', 's-esc'], ['apr', 's-apr'], ['alu', 's-alu'], ['ins', 's-ins'], ['rec', 's-rec'], ['cur', 's-cur'], ['rod', 's-rod'], ['analise', 's-analise']]) {
      await irPara(page, tela);
      await expect(page.locator(`#${secao}`)).toBeVisible();
      await expect(page.locator('main#conteudo > section.on')).toHaveCount(1);
      await expect(atual(page)).toHaveCount(1);
      await expect(atual(page)).toHaveAttribute('href', `#/${tela}`);
      expect(endereco(page).hash).toBe(`#/${tela}`);
      expect(endereco(page).searchParams.get('data')).toBe(AMANHA);
    }
    await page.locator('#btn-manual').click();
    await expect(page.locator('#s-manual h2')).toBeFocused();
    await expect(atual(page)).toHaveCount(1);
    await expect(atual(page)).toHaveId('btn-manual');
    expect(endereco(page).hash).toBe('#/manual');
  });

  test('o cartão da tela aberta tem a borda de destaque; os outros, não', async ({ page }) => {
    await abrirComExemplo(page);
    const borda = id => cartao(page, id).evaluate(li => getComputedStyle(li).borderTopWidth);
    expect(await borda('escala')).toBe('2px');
    expect(await borda('pedidos')).toBe('1px');
    await irPara(page, 'age');
    expect(await borda('pedidos')).toBe('2px');
    expect(await borda('escala')).toBe('1px');
  });

  // linha-fix-polimento-da-tela (Pedro, 28/11): a navegação do topo, na barra azul com a marca (sem "Cadastros"): a Escala
  // primeiro, os cadastros, o Rodízio e a Análise; o link aberto com o dourado e o sublinhado (uma borda de verdade, que
  // continua nas cores forçadas), do tamanho dos outros, e o anel do foco que não cai em cima dele
  test('a navegação do topo: o link aberto em dourado e sublinhado, do tamanho dos outros, nas cores forçadas também', async ({ page }) => {
    await abrirComExemplo(page);
    const topo = page.locator('header.topo');
    await expect(topo.locator('#navegacao a[data-nav]')).toHaveText(['Escala', 'Alunos', 'INVAs', 'Recursos', 'Cursos', 'Rodízio', 'Análise']);
    await expect(page.locator('#navegacao')).toHaveAccessibleName('Telas');
    await expect(page.getByText('Cadastros', { exact: true })).toHaveCount(0);
    const caixa = async tela => {
      const { height } = await botaoDaTela(page, tela).boundingBox();
      return Math.round(height * 2) / 2;
    };
    const antes = await caixa('alu');
    const estilo = tela => botaoDaTela(page, tela).evaluate(a => {
      const e = getComputedStyle(a), cor = v => {
        const t = document.createElement('i');
        t.style.color = `var(${v})`;
        document.body.append(t);
        const c = getComputedStyle(t).color;
        t.remove();
        return c;
      };
      return { cor: e.color === cor('--ye'), sublinhado: `${e.borderBottomWidth} ${e.borderBottomStyle}`, corDoSublinhado: e.borderBottomColor === cor('--ye'), topo: getComputedStyle(a.closest('header')).backgroundColor, texto: e.color };
    });
    await irPara(page, 'alu');
    await expect(botaoDaTela(page, 'alu')).toHaveAttribute('aria-current', 'page');
    expect(await caixa('alu')).toBe(antes);
    expect(await caixa('ins')).toBe(antes);
    for (const tema of ['light', 'dark']) {
      await page.evaluate(t => { document.documentElement.dataset.theme = t; }, tema);
      const aberto = await estilo('alu');
      expect([aberto.cor, aberto.sublinhado, aberto.corDoSublinhado], tema).toEqual([true, '3px solid', true]);
      expect(razaoDeContraste(aberto.texto, aberto.topo), tema).toBeGreaterThanOrEqual(4.5);
      const outro = await estilo('ins');
      expect([outro.cor, outro.corDoSublinhado], tema).toEqual([false, false]);
    }
    // Nas etapas, o link Escala do topo diz que a tela é dele (aria-current="true"; a página é a da etapa, no cartão)
    await irPara(page, 'proc');
    await expect(botaoDaEscala(page)).toHaveAttribute('aria-current', 'true');
    await expect(botaoDaTela(page, 'proc')).toHaveAttribute('aria-current', 'page');
    expect((await estilo('alu')).cor).toBe(false);
    expect(await botaoDaEscala(page).evaluate(a => getComputedStyle(a).borderBottomStyle)).toBe('solid');
    // O anel do foco do teclado fica dentro do link (a faixa rola), sem tocar o sublinhado, a 1440 px e no celular
    for (const largura of [1440, 390]) {
      await page.setViewportSize({ width: largura, height: 900 });
      const link = botaoDaTela(page, 'rec');
      await link.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      const anel = await link.evaluate(a => {
        const e = getComputedStyle(a);
        return { visivel: a.matches(':focus-visible'), estilo: e.outlineStyle, cor: e.outlineColor };
      });
      expect([anel.visivel, anel.estilo, anel.cor], `${largura} px`).toEqual([true, 'solid', 'rgb(255, 255, 255)']);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    // Nas cores forçadas (o Alto contraste do Windows), o sublinhado continua: o link aberto se distingue sem a cor
    await irPara(page, 'alu');
    await page.emulateMedia({ forcedColors: 'active' });
    expect((await estilo('alu')).sublinhado).toBe('3px solid');
    // (o dos outros, da cor do fundo: não se vê)
    const [aberto, outro, fundo] = await page.evaluate(() => [...['#/alu', '#/ins'].map(h => getComputedStyle(document.querySelector(`#navegacao a[href="${h}"]`)).borderBottomColor), getComputedStyle(document.querySelector('header.topo')).backgroundColor]);
    expect(outro).toBe(fundo);
    expect(aberto).not.toBe(fundo);
  });

  // A linha das etapas fica só na Escala (as telas das quatro etapas). O link Escala do topo abre os Pedidos (os que
  // aguardam aprovação: "should show the main view of pedidos to aprovar", Pedro, 28/11), de qualquer tela, também de
  // outra etapa; o #/ no endereço não fica (recarregar fica nos Pedidos), também digitado com uma etapa já aberta
  test('a linha das etapas só na Escala; o link Escala do topo abre os Pedidos, e o #/ vira #/age', async ({ page }) => {
    await abrirComExemplo(page);
    await expect(page.locator('#linha')).toBeVisible();
    await expect(botaoDaEscala(page)).toHaveAttribute('href', '#/');
    for (const [tela, titulo] of [['alu', 'Alunos'], ['rod', 'Rodízio'], ['analise', 'Análise']]) {
      await irPara(page, tela);
      await expect(page.locator('#linha')).toBeHidden();
      await expect(botaoDaEscala(page)).not.toHaveAttribute('aria-current');
      await expect(page).toHaveTitle(`${titulo} · AutoEscala - ACPM`);
    }
    await irPara(page, 'proc');
    await irPara(page, 'cur');
    await botaoDaEscala(page).click();
    await expect(page.locator('#s-age')).toBeVisible();
    await expect(page.locator('#linha')).toBeVisible();
    await expect(page).toHaveURL(/#\/age$/);
    await expect(botaoDaEscala(page)).toHaveAttribute('aria-current', 'true');
    // De outra etapa (a Escala do dia), também os Pedidos
    await irPara(page, 'esc');
    await botaoDaEscala(page).click();
    await expect(page.locator('#s-age')).toBeVisible();
    await expect(page).toHaveURL(/#\/age$/);
    // O endereço #/ digitado: os Pedidos, e o endereço deles
    await irPara(page, 'ins');
    await page.evaluate(() => { location.hash = '#/'; });
    await expect(page.locator('#s-age')).toBeVisible();
    await expect(page).toHaveURL(/#\/age$/);
    // Digitado com os Pedidos já abertos: o endereço também vira o deles (recarregar fica nos Pedidos)
    await page.evaluate(() => { location.hash = '#/'; });
    await expect(page).toHaveURL(/#\/age$/);
    await expect(page.locator('#s-age')).toBeVisible();
  });

  // O link Escala abre os Pedidos para os três perfis (o Operador e o Gestor abrem o app na Escala do dia; a Secretaria, nos
  // Pedidos)
  for (const perfil of ['operador', 'gestor', 'secretaria']) {
    test(`o link Escala abre os Pedidos para o perfil ${perfil}`, async ({ page, context }) => {
      await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
      await entrar(page, CONTAS[perfil]);
      await irPara(page, 'alu');
      await botaoDaEscala(page).click();
      await expect(page.locator('#s-age')).toBeVisible();
      await expect(page).toHaveURL(/#\/age$/);
    });
  }

  test('o endereço de antes do BI abre a Análise', async ({ page }) => {
    await abrir(page, { url: './#/bi' });
    await expect(page.locator('#s-analise')).toBeVisible();
    await expect(page.locator('#s-analise h2')).toHaveText('Análise');
    await expect(botaoDaTela(page, 'analise')).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveURL(/#\/analise$/);
    await expect(page).toHaveTitle('Análise · AutoEscala - ACPM');
    // Digitado (ou um link antigo aberto com o app já aberto): o endereço também vira o da Análise
    await irPara(page, 'alu');
    await page.evaluate(() => { location.hash = '#/bi'; });
    await expect(page.locator('#s-analise')).toBeVisible();
    await expect(page).toHaveURL(/#\/analise$/);
  });

  test('Voltar e Avançar trocam a tela, não a data; recarregar fica na tela e na data', async ({ page }) => {
    await abrirComExemplo(page);
    await irPara(page, 'alu');
    await irPara(page, 'rec');
    await mudarData(page, '2026-11-12');
    await irPara(page, 'cur');
    await page.goBack();
    await expect(page.locator('#s-rec')).toBeVisible();
    await expect(page).toHaveURL(/data=2026-11-12#\/rec$/);
    // A entrada de Alunos foi criada com a data de antes: a data aberta volta para o endereço
    await page.goBack();
    await expect(page.locator('#s-alu')).toBeVisible();
    await expect(atual(page)).toHaveAttribute('href', '#/alu');
    await expect(page).toHaveURL(/data=2026-11-12#\/alu$/);
    await expect(page.locator('body')).toHaveAttribute('data-data', '2026-11-12');
    await page.goForward();
    await expect(page.locator('#s-rec')).toBeVisible();
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-pronto', '1');
    await expect(page.locator('#s-rec')).toBeVisible();
    await expect(page).toHaveURL(/data=2026-11-12#\/rec$/);
    await page.goBack();
    await expect(page.locator('#s-alu')).toBeVisible();
  });

  // O clique é dado sem rolar até o link (o Playwright rolaria a página até ele antes de clicar)
  test('Voltar devolve a rolagem da tela de antes', async ({ page }) => {
    await abrirComExemplo(page);
    await page.locator('#btn-manual').click();
    await page.evaluate(() => window.scrollTo(0, 1500));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1500);
    await page.evaluate(() => document.querySelector('#navegacao a[href="#/analise"]').click());
    await expect(page.locator('#s-analise')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await page.goBack();
    await expect(page.locator('#s-manual')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1500);
  });

  test('um endereço com a tela abre nela; um item de uma vez sai do endereço depois de usado', async ({ page }) => {
    await abrir(page, { url: './#/cur' });
    await expect(page.locator('#s-cur')).toBeVisible();
    await expect(atual(page)).toHaveAttribute('href', '#/cur');
    await page.goto('./#/manual/manual-tela-rodizio');
    await expect(page.locator('body')).toHaveAttribute('data-pronto', '1');
    await expect(page.locator('#manual-tela-rodizio')).toBeInViewport();
    await expect(page).toHaveURL(/#\/manual$/);
  });

  test('uma tela que o perfil não vê volta para a dele: #/conta sem o servidor, #/proc para a Secretaria', async ({ page, context }) => {
    await abrir(page, { url: './#/conta' });
    await expect(page.locator('#s-esc')).toBeVisible();
    await expect(page).toHaveURL(/#\/esc$/);

    await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.secretaria, { url: './?supabase=teste#/proc' });
    await expect(page.locator('#s-age')).toBeVisible();
    await expect(page.locator('#s-proc')).toBeHidden();
    await expect(page).toHaveURL(/#\/age$/);
  });

  test('o que cada perfil vê na navegação: a Secretaria sem o Processamento, os Recursos, o Rodízio e a Análise', async ({ page, context }) => {
    await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.secretaria);
    await expect(rotulosDasTelas(page, { visiveis: true })).toHaveText(['Escala', 'Alunos', 'INVAs', 'Cursos', 'Pedidos', 'Escala', 'Aprovar']);
    await expect(atual(page)).toHaveAttribute('href', '#/age');
  });

  test('o link que pula para o conteúdo leva o foco para dentro dele sem mudar o endereço', async ({ page }) => {
    await abrirComExemplo(page);
    await irPara(page, 'alu');
    const antes = page.url();
    await page.locator('a.pular').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('main#conteudo')).toBeFocused();
    expect(page.url()).toBe(antes);
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.querySelector('main#conteudo').contains(document.activeElement))).toBe(true);
  });
});

// Aprovar tem a tela dela (H, #s-apr): o cartão a abre, como os outros; as tarefas da linha levam a cada bloco
test.describe('Aprovar', () => {
  const tarefa = (page, id) => page.locator(`#linha a.tarefa[data-tarefa="${id}"]`);

  test('o cartão abre a tela de Aprovar; a tarefa "aprovada" leva o foco ao botão, com o estado anunciado', async ({ page }) => {
    await abrirComExemplo(page);
    await irPara(page, 'proc');
    await botaoDaTela(page, 'apr').click();
    await expect(page.locator('#s-apr')).toBeVisible();
    await expect(page.locator('#s-esc')).toBeHidden();
    await expect(atual(page)).toHaveAttribute('href', '#/apr');
    await expect(estadoDaAprovacao(page)).toHaveText('Escala ainda não aprovada.');
    await expect(botaoAprovar(page)).toBeVisible();
    expect(endereco(page).hash).toBe('#/apr');

    // A tarefa da linha aberta leva à Aprovação, com o foco no botão (a linha só aparece nas etapas)
    await irPara(page, 'proc');
    await page.locator('#btn-linha').click();
    await tarefa(page, 'aprovada').click();
    await expect(botaoAprovar(page)).toBeFocused();
    await expect(botaoAprovar(page)).toBeInViewport();
    await expect(page.locator('#anuncio')).toHaveText('Escala ainda não aprovada.');
    expect(endereco(page).hash).toBe('#/apr');

    // Aprovada: o selo e o Reabrir; a tarefa diz a hora, e o cartão continua pendente: falta exportar
    await aprovar(page);
    await irPara(page, 'alu');
    await irPara(page, 'proc');
    await tarefa(page, 'aprovada').click();
    await expect(botaoReabrir(page)).toBeFocused();
    await expect(page.locator('#anuncio')).toHaveText(/^Escala aprovada em \d\d\/\d\d às \d\d:\d\d/);
    await expect(tarefa(page, 'aprovada')).toHaveAttribute('data-estado', 'feito');
    await expect(tarefa(page, 'exportada')).toHaveAttribute('data-estado', 'pendente');
    await expect(cartao(page, 'aprovar')).not.toHaveAttribute('data-estado', 'feito');
    await exportar(page, 'csv');
    await expect(tarefa(page, 'exportada')).toHaveAttribute('data-estado', 'feito');
    await expect(cartao(page, 'aprovar')).toHaveAttribute('data-estado', 'feito');
  });

  test('as tarefas das pendências e das exportações levam o foco ao título do bloco de cada uma', async ({ page }) => {
    await abrirComExemplo(page);
    await page.locator('#btn-linha').click();
    await tarefa(page, 'pendencias').click();
    await expect(page.locator('#s-apr')).toBeVisible();
    await expect(page.locator('#apr-pendencias h3')).toBeFocused();
    await irPara(page, 'esc');
    await tarefa(page, 'exportada').click();
    await expect(page.locator('#apr-exportacoes h3')).toBeFocused();
    expect(endereco(page).hash).toBe('#/apr');
  });

  test('quem só consulta: o foco vai para o título da Aprovação, com o porquê', async ({ page }) => {
    await abrirComExemplo(page, { url: './?role=gestor' });
    await page.locator('#btn-linha').click();
    await tarefa(page, 'aprovada').click();
    await expect(page.locator('#apr-aprovacao h3')).toBeFocused();
    await expect(page.locator('#anuncio')).toHaveText('Escala ainda não aprovada. Quem só consulta não aprova.');
    await expect(estadoDaAprovacao(page)).toHaveText('Escala ainda não aprovada. Quem só consulta não aprova.');
  });

  test('a data sem voo: o foco vai para o título da Aprovação, com o porquê', async ({ page }) => {
    await abrir(page);
    await page.locator('#btn-linha').click();
    await tarefa(page, 'aprovada').click();
    await expect(page.locator('#apr-aprovacao h3')).toBeFocused();
    await expect(page.locator('#anuncio')).toHaveText('Nenhum voo nesta data: não há escala para aprovar.');
    await expect(cartao(page, 'aprovar')).toHaveAttribute('data-estado', 'nenhum');
  });
});

test.describe('O desenho da linha', () => {
  test('os pontos são 12 px na linha, com a borda dentro; a linha corre atrás dos cartões', async ({ page }) => {
    await abrirComExemplo(page);
    const ponto = await cartao(page, 'escala').evaluate(li => {
      const p = getComputedStyle(li, '::before');
      return { largura: p.width, altura: p.height, caixa: p.boxSizing, topo: p.top, conteudo: p.content };
    });
    expect(ponto).toEqual({ largura: '12px', altura: '12px', caixa: 'border-box', topo: '16px', conteudo: '""' });
    const fundo = await page.locator('#linha-estagios').evaluate(ol => getComputedStyle(ol).backgroundImage);
    expect(fundo).toContain('linear-gradient');
  });

  // Os pontos ligam um cartão ao seguinte: o primeiro (Pedidos) não tem o da esquerda e o último (Aprovar), o da
  // direita; nenhum passa da fileira (Pedro, 29/11: o ponto cinza à esquerda de Pedidos saía da fileira)
  test('nenhum ponto da linha passa da fileira: o primeiro cartão sem o da esquerda, o último sem o da direita', async ({ page }) => {
    for (const [largura, pontos] of [[1280, 6], [800, 6], [390, 0]]) {
      await page.setViewportSize({ width: largura, height: 900 });
      await abrirComExemplo(page);
      const medida = await page.locator('#linha-estagios').evaluate(ol => {
        const fileira = ol.getBoundingClientRect(), fora = [];
        let visiveis = 0;
        for (const li of ol.querySelectorAll('li.estagio')) {
          const r = li.getBoundingClientRect(), borda = getComputedStyle(li);
          for (const lado of ['before', 'after']) {
            const p = getComputedStyle(li, `::${lado}`);
            if (p.display === 'none' || p.content === 'none') continue;
            visiveis++;
            const esquerda = lado === 'before' ? r.left + parseFloat(borda.borderLeftWidth) + parseFloat(p.left) : r.right - parseFloat(borda.borderRightWidth) - parseFloat(p.right) - parseFloat(p.width);
            if (esquerda < fileira.left - 0.5 || esquerda + parseFloat(p.width) > fileira.right + 0.5) fora.push(`${li.dataset.estagio}::${lado}`);
          }
        }
        return { visiveis, fora };
      });
      expect(medida, `${largura} px`).toEqual({ visiveis: pontos, fora: [] });
    }
    // Sem o cartão de Aprovar (o perfil que não vê a etapa, como a Secretaria), a Escala é a ponta: sem o ponto da direita
    await page.setViewportSize({ width: 1280, height: 900 });
    const pontoDaDireita = await page.locator('#linha-estagios').evaluate(ol => {
      ol.querySelector('li[data-estagio="aprovar"]').hidden = true;
      return getComputedStyle(ol.querySelector('li[data-estagio="escala"]'), '::after').display;
    });
    expect(pontoDaDireita).toBe('none');
  });

  // .etapa é a etiqueta da missão do curso (no Processamento e na Lista da Escala): os pontos são só de #linha .estagio
  test('a etiqueta da missão do curso (.etapa) não ganha os pontos da linha', async ({ page }) => {
    await abrirComExemplo(page);
    await abrirEscala(page);
    const conteudo = await page.locator('#out').evaluate(out => {
      const etapa = Object.assign(document.createElement('span'), { className: 'etapa', textContent: 'PP-07' });
      out.prepend(etapa);
      const antes = getComputedStyle(etapa, '::before').content;
      etapa.remove();
      return antes;
    });
    expect(conteudo).toBe('none');
  });

  // Aberta por padrão com 1540 px de linha e a janela alta: a 1920 × 1080 (a moldura de 1612 px), a linha abre com as
  // tarefas. Recolhida pelo botão, ela fica assim ao recarregar
  test('a 1920 × 1080, a linha abre com as tarefas; recolhida pelo botão, fica assim', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await abrirComExemplo(page);
    await expect(page.locator('#linha')).toHaveAttribute('data-estado', 'aberta');
    await expect(page.locator('#linha .estagio-tarefas').first()).toBeVisible();
    await expect(page.locator('#btn-linha')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#btn-linha')).toHaveAccessibleName('Esconder as tarefas das etapas');
    // A tarefa leva à tela dela, com o foco no título
    await page.locator('#linha a.tarefa[data-tarefa="recursos"]').click();
    await expect(page.locator('#s-rec h2')).toBeFocused();
    // Fora da Escala, a linha some (linha-fix-polimento-da-tela); de volta nela, o botão a recolhe
    await expect(page.locator('#linha')).toBeHidden();
    await irPara(page, 'esc');
    await page.locator('#btn-linha').click();
    await expect(page.locator('#linha')).toHaveAttribute('data-estado', 'recolhida');
    await expect(page.locator('#linha .estagio-tarefas').first()).toBeHidden();
    await expect(page.locator('#btn-linha')).toHaveAccessibleName('Mostrar as tarefas das etapas');
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-pronto', '1');
    await expect(page.locator('#linha')).toHaveAttribute('data-estado', 'recolhida');
  });

  test('a 1280 × 720, recolhida numa fileira só, sem cortar o nome de nenhum cartão', async ({ page }) => {
    await abrirComExemplo(page);
    await expect(page.locator('#linha')).toHaveAttribute('data-estado', 'recolhida');
    // O botão das tarefas no fim da fileira dos cartões, da altura do título deles, com o texto (linha-fix-polimento-da-tela)
    const caixas = await page.locator('#linha .estagio-titulo, #btn-linha').evaluateAll(els => els.map(el => el.getBoundingClientRect().toJSON()));
    const meio = c => (c.top + c.bottom) / 2;
    expect(Math.max(...caixas.map(meio)) - Math.min(...caixas.map(meio))).toBeLessThan(3);
    expect(caixas.at(-1).left).toBeGreaterThan(Math.max(...caixas.slice(0, -1).map(c => c.right)));
    await expect(page.locator('#btn-linha')).toHaveText('Tarefas');
    await expect(page.locator('#btn-linha')).toHaveAccessibleName('Mostrar as tarefas das etapas');
    const cortados = await page.locator('#linha .estagio-nome').evaluateAll(els => els.filter(el => el.scrollWidth > el.clientWidth + 0.5).map(el => el.textContent));
    expect(cortados).toEqual([]);
  });

  // Entre 700 e 900 px de linha (o tablet, a janela estreita), o botão Tarefas desce para uma fileira dele, embaixo dos
  // cartões e à direita: os cartões ficam com a largura toda, sem cortar o nome nem as tarefas (revisão do polimento)
  test('a 800 px, o botão Tarefas desce para uma fileira dele, e nenhum cartão corta o nome ou as tarefas', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await abrirComExemplo(page);
    const cortados = () => page.locator('#linha :is(.estagio-titulo, .estagio-nome, .tarefa-nome):visible')
      .evaluateAll(els => els.filter(el => el.scrollWidth > el.clientWidth + 0.5).map(el => el.textContent.trim()));
    await expect(page.locator('#linha')).toHaveAttribute('data-estado', 'recolhida');
    const [ultimo, botao] = await Promise.all([page.locator('#linha .estagio').last().boundingBox(), page.locator('#btn-linha').boundingBox()]);
    expect(botao.y).toBeGreaterThanOrEqual(ultimo.y + ultimo.height);
    expect(Math.abs((botao.x + botao.width) - (ultimo.x + ultimo.width))).toBeLessThanOrEqual(1);
    expect(await cortados()).toEqual([]);
    await page.locator('#btn-linha').click();
    await expect(page.locator('#linha')).toHaveAttribute('data-estado', 'aberta');
    expect(await cortados()).toEqual([]);
    // Logo acima, a 1000 px, o botão volta para a fileira dos cartões, e nada é cortado também (o nome da tarefa quebra)
    await page.setViewportSize({ width: 1000, height: 900 });
    expect(await cortados()).toEqual([]);
    // A 1280 px, na mesma fileira dos cartões (o teste de 1280 × 720)
    await page.setViewportSize({ width: 1280, height: 900 });
    const [card, btn] = await Promise.all([page.locator('#linha .estagio').last().boundingBox(), page.locator('#btn-linha').boundingBox()]);
    expect(btn.x).toBeGreaterThan(card.x + card.width);
  });

  // A faixa que rola para o lado mostra que há mais: a ponta com links escondidos esmaece (a do topo e a das etapas, no
  // celular), e a ponta sem nada a mais, não (revisão do polimento: o Rodízio e a Análise sumiam à direita)
  test('no celular, a ponta da faixa com mais links esmaece; rolada até o fim, a outra ponta', async ({ page }) => {
    for (const largura of [390, 320]) {
      await page.setViewportSize({ width: largura, height: 844 });
      await abrirComExemplo(page);
      for (const seletor of ['#navegacao .topo-nav-lista', '#linha .linha-corpo']) {
        const faixa = page.locator(seletor);
        const pontas = () => faixa.evaluate(el => ({ antes: el.hasAttribute('data-mais-antes'), depois: el.hasAttribute('data-mais-depois'), mascara: getComputedStyle(el).maskImage !== 'none' }));
        await faixa.evaluate(el => { el.scrollLeft = 0; });
        await expect.poll(pontas, `${seletor} a ${largura} px`).toEqual({ antes: false, depois: true, mascara: true });
        await faixa.evaluate(el => { el.scrollLeft = el.scrollWidth; });
        await expect.poll(pontas, `${seletor} a ${largura} px`).toEqual({ antes: true, depois: false, mascara: true });
      }
    }
    // Na largura em que tudo cabe, nada esmaece
    await page.setViewportSize({ width: 1600, height: 900 });
    await expect.poll(() => page.locator('#navegacao .topo-nav-lista').evaluate(el => getComputedStyle(el).maskImage)).toBe('none');
  });

  test('no celular (390 e 320 px), uma faixa que rola dentro de si, sem rolar a página', async ({ page }) => {
    for (const largura of [390, 320]) {
      await page.setViewportSize({ width: largura, height: 844 });
      await abrirComExemplo(page);
      await expect(page.locator('#btn-linha')).toBeHidden();
      await expect(page.locator('#linha .estagio-tarefas').first()).toBeHidden();
      const faixa = await page.locator('#linha .linha-corpo').evaluate(el => ({ rola: el.scrollWidth > el.clientWidth, overflow: getComputedStyle(el).overflowX }));
      expect(faixa).toEqual({ rola: true, overflow: 'auto' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura);
      // A navegação do topo também rola dentro de si: o link aberto vem inteiro para a parte à vista, com 44 px
      const nav = await page.locator('#navegacao .topo-nav-lista').evaluate(el => ({ rola: el.scrollWidth > el.clientWidth, overflow: getComputedStyle(el).overflowX }));
      expect(nav).toEqual({ rola: true, overflow: 'auto' });
      await irPara(page, 'analise');
      const analise = await botaoDaTela(page, 'analise').evaluate(a => {
        const r = a.getBoundingClientRect(), f = a.closest('.topo-nav-lista').getBoundingClientRect();
        return r.left >= f.left - 0.5 && r.right <= f.right + 0.5 && r.height >= 44;
      });
      expect(analise, `${largura} px`).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura);
    }
  });
});

// A seta das listas (select): a nativa do Chrome fica a uns 4 px da borda, e o recuo à direita não a move (Pedro, 29/11:
// "practically on the border"). A seta desenhada (css/base.css) fica a 10 px da borda, com folga para o texto, na cor do
// texto discreto (no topo, a do texto do topo), com contraste de 3:1 nos dois temas; nas cores forçadas, a do sistema
test.describe('A seta das listas', () => {
  const setas = page => page.evaluate(() => {
    const fundo = el => {
      for (let e = el; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor;
        if (!/rgba\(.*,\s*0\)$/.test(c) && c !== 'transparent') return c;
      }
      return 'rgb(255, 255, 255)';
    };
    return [...document.querySelectorAll('select')].filter(s => !s.multiple && s.size <= 1 && s.checkVisibility()).map(s => {
      const e = getComputedStyle(s);
      return {
        nome: s.id || s.dataset.cf || s.dataset.f || s.className || s.getAttribute('aria-label'), aparencia: e.appearance,
        seta: (/rgba?\([^)]*\) 50%\)/.exec(e.backgroundImage) || [''])[0].replace(/ 50%\)$/, ''), recuo: parseFloat(e.paddingRight), fundo: fundo(s)
      };
    });
  });
  const problemas = (lista, razaoDeContraste) => lista.filter(s => s.aparencia !== 'none' || !s.seta || s.recuo < 20 || razaoDeContraste(s.seta, s.fundo) < 3)
    .map(s => `${s.nome}: ${s.aparencia} ${s.seta || 'sem seta'} recuo ${s.recuo} sobre ${s.fundo}`);

  test('toda lista de todas as telas tem a seta a 10 px da borda, com folga e contraste, nos dois temas', async ({ page }) => {
    // Percorre todas as telas nos dois temas: no runner do CI passou dos 30 s (#143)
    test.slow();
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const tema of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: tema });
      await abrirComExemplo(page);
      let vistas = 0;
      await percorrerTelas(page, async onde => {
        const lista = await setas(page);
        vistas += lista.length;
        expect(problemas(lista, razaoDeContraste), `${tema}, ${onde}`).toEqual([]);
      });
      expect(vistas).toBeGreaterThan(10);
    }
    // A posição: a seta (dois triângulos de 6 px) termina a 10 px da borda de dentro
    const posicao = await page.locator('#cursos select, main select').first().evaluate(s => getComputedStyle(s).backgroundPosition);
    expect(posicao).toBe('calc(100% - 16px) 50%, calc(100% - 10px) 50%');
  });

  test('nas cores forçadas, a lista volta à seta do sistema', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await abrirComExemplo(page);
    await irPara(page, 'age');
    const aparencias = await page.locator('main select').evaluateAll(els => [...new Set(els.filter(s => s.checkVisibility()).map(s => getComputedStyle(s).appearance))]);
    expect(aparencias.length).toBeGreaterThan(0);
    expect(aparencias).not.toContain('none');
  });
});

test.describe('A moldura', () => {
  // A distância da linha até a tela é a mesma com o calendário aberto e recolhido: um trilho alto não abre um vão
  test('com o calendário aberto ou recolhido, a tela fica à mesma distância da linha', async ({ page }) => {
    await abrir(page);
    const vao = () => page.evaluate(() => document.querySelector('main#conteudo').getBoundingClientRect().top - document.querySelector('#linha').getBoundingClientRect().bottom);
    await expect(page.locator('body')).toHaveAttribute('data-trilho', 'aberto');
    const aoLado = await vao();
    const topos = () => page.evaluate(() => [document.querySelector('main#conteudo'), document.querySelector('aside.trilho')].map(el => el.getBoundingClientRect().top));
    const [tela, lado] = await topos();
    expect(tela).toBe(lado);
    await botaoDoTrilho(page).click();
    await trilhoParado(page);
    await expect(page.locator('body')).toHaveAttribute('data-trilho', 'recolhido');
    expect(await vao()).toBe(aoLado);
    const [tela2, lado2] = await topos();
    expect(tela2).toBe(lado2);
  });

  // linha-fix-escala-sem-caixas (Pedro, 28/11): a data sai do topo; o trilho é o único lugar dela
  test('o topo não tem a data: a marca e as ferramentas, numa linha', async ({ page }) => {
    for (const largura of [1440, 1024, 390]) {
      await page.setViewportSize({ width: largura, height: 800 });
      await abrir(page);
      await expect(page.locator('header.topo')).not.toContainText('11/11');
      await expect(page.locator('header.topo svg use[href="#i-calendario"]')).toHaveCount(0);
      const [marca, menu] = await Promise.all([page.locator('.topo-marca').boundingBox(), botaoDoMenuDaConta(page).boundingBox()]);
      expect(Math.abs((marca.y + marca.height / 2) - (menu.y + menu.height / 2)), `${largura} px`).toBeLessThanOrEqual(2);
      await expect(rotuloDaData(page)).toContainText('11/11');
    }
  });

  test('a 1280 px com o trilho ao lado, nenhuma tela rola a página de lado, e todo controle tem nome', async ({ page }) => {
    test.slow();
    await abrirComExemplo(page);
    await expect(page.locator('body')).toHaveAttribute('data-trilho', 'aberto');
    await percorrerTelas(page, async tela => {
      expect(await larguraDaPagina(page), tela).toBeLessThanOrEqual(1280);
      expect(await semNome(page, `${REGIOES.casca}, ${REGIOES.tela}`), tela).toEqual([]);
    });
  });

  test('a 1920 px, o Painel mostra uma lista, com o calendário aberto e recolhido', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await abrirComExemplo(page);
    await abrirEscala(page, { vista: 'painel' });
    const listas = page.locator('#out .fids .fids-tabela');
    await expect(listas).toHaveCount(1);
    await botaoDoTrilho(page).click();
    await trilhoParado(page);
    await expect(page.locator('body')).toHaveAttribute('data-trilho', 'recolhido');
    await page.waitForTimeout(200);
    await expect(listas).toHaveCount(1);
  });

  // A moldura das telas de lista e detalhe (F2): a página tem a altura da janela; a lista, o detalhe e o trilho rolam cada
  // um por conta própria. Com a janela baixa, a página rola. A tela é de mentira: duas regiões altas no lugar de Alunos,
  // dentro da borda de 1 px da tela de lista e detalhe (o fundo da região fica 1 px acima do da moldura, 704)
  test('na tela de lista e detalhe, os painéis rolam e a página não; com a janela baixa, a página rola', async ({ page }) => {
    await abrirComExemplo(page);
    await page.locator('#s-alu').evaluate(secao => {
      secao.dataset.forma = 'lista-detalhe';
      secao.innerHTML = '<div id="bancada" style="display:grid;grid-template-columns:1fr 2fr;height:100%;min-height:0">'
        + ['lista', 'detalhe'].map(r => `<div data-regiao="${r}" style="overflow:auto;min-height:0"><div style="height:3000px">${r}</div></div>`).join('') + '</div>';
    });
    await irPara(page, 'alu');
    await expect(page.locator('body')).toHaveAttribute('data-forma', 'lista-detalhe');
    const medidas = () => page.evaluate(() => {
      const rola = el => el.scrollHeight > el.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(el).overflowY);
      const t = document.querySelector('aside.trilho');
      return {
        pagina: document.documentElement.scrollHeight > innerHeight + 1,
        // (as regiões da tela de mentira, em Alunos: Recursos e INVAs, antes dela na página, também são de lista e detalhe
        // desde o B e o C)
        lista: rola(document.querySelector('#s-alu [data-regiao="lista"]')), detalhe: rola(document.querySelector('#s-alu [data-regiao="detalhe"]')),
        noFundo: Math.round(document.querySelector('#s-alu [data-regiao="lista"]').getBoundingClientRect().bottom),
        trilho: { posicao: getComputedStyle(t).position, rola: getComputedStyle(t).overflowY, fundo: Math.round(t.getBoundingClientRect().bottom) }
      };
    });
    expect(await medidas()).toEqual({ pagina: false, lista: true, detalhe: true, noFundo: 703, trilho: { posicao: 'static', rola: 'auto', fundo: expect.any(Number) } });
    expect((await medidas()).trilho.fundo).toBeLessThanOrEqual(704);
    // Recolhido, o trilho é uma faixa ao lado, e a página continua sem rolar
    await botaoDoTrilho(page).click();
    await trilhoParado(page);
    await expect(page.locator('body')).toHaveAttribute('data-trilho', 'recolhido');
    const recolhido = await medidas();
    expect([recolhido.pagina, recolhido.lista, recolhido.noFundo]).toEqual([false, true, 703]);
    // Em cima da tela (abaixo de 1024 px), aberto: a página rola, e a tela fica com a altura da janela embaixo dele (os painéis
    // continuam rolando cada um; com a trava, o calendário tiraria metade da altura deles); recolhido numa linha, a página
    // volta a ter a altura da janela
    await botaoDoTrilho(page).click();
    await trilhoParado(page);
    await page.setViewportSize({ width: 1000, height: 720 });
    const emCima = await medidas();
    expect([emCima.pagina, emCima.lista]).toEqual([true, true]);
    expect(Math.abs((await page.locator('#s-alu').boundingBox()).height - (720 - 32))).toBeLessThanOrEqual(1);
    await botaoDoTrilho(page).click();
    await trilhoParado(page);
    await expect(page.locator('body')).toHaveAttribute('data-trilho', 'recolhido');
    const linhaEmCima = await medidas();
    expect([linhaEmCima.pagina, linhaEmCima.lista]).toEqual([false, true]);
    await botaoDoTrilho(page).click();
    await trilhoParado(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.setViewportSize({ width: 1280, height: 560 });
    expect((await medidas()).pagina).toBe(true);
    // Fora dela, a página rola como sempre
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.locator('#btn-manual').click();
    await expect(page.locator('body')).not.toHaveAttribute('data-forma');
    expect((await page.evaluate(() => document.documentElement.scrollHeight > innerHeight))).toBe(true);
  });
});
