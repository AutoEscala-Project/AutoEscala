// As entradas da Escala (H, #entradas): as restrições do operador na data, os pedidos processados e os critérios. A lista das
// restrições e o que cada uma permite: "Soltar" (pergunta antes), "Automático" (pergunta na escala não aprovada; na aprovada,
// sem o motor) e "Abrir". Quem só consulta lê. O relógio dos testes está em 10/11/2026, 12:00; a data aberta é 11/11
import {
  test, expect, abrir, abrirEscala, irPara, abrirHistorico, aprovar, refazer, naoRefazer, perguntaDoRefazer, lerEscala, alvosPequenos, larguraDaPagina,
  botaoDasRestricoesDaData, painelDasRestricoesDaData, restricaoDaData, abrirRestricoesDaData, soltarVoo, instrutorAutomatico, botaoDosCriterios, entradaDosPedidos, abrirCriterios, horariosFechados, intervalosFechados } from './fixtures.js';
import { aluno, cenario, instrutor } from '../helpers/montar.js';
import { gavetaDasRestricoes, restricoesDoPedido } from './telas/restricoes.js';

const pino = (a, insId, extra = {}) => ({ a, b: a + 60, r: 'PP-LJV', insId, ...extra });
// O 1000 agendado às 13:40 (pediu 08:20), o 1001 com o INVA 2 escolhido
const dia = (extra = {}) => ({
  ...cenario({ ins: [instrutor(1, 9), instrutor(2, 9)], stu: [aluno(1000, { p1: 500, p2: -1 }), aluno(1001, { p1: 610, p2: -1, insId: 2 })] }),
  fixos: { '1000_0_1': pino(820, 1, { agendado: true }) }, ...extra
});
const linhas = async page => (await lerEscala(page)).linhas.filter(l => l.includes('Aluno 100'));
const guardado = page => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('acpm4_dia_')))));

test.describe('As entradas da Escala', () => {
  test('a fileira: as restrições com a conta, os pedidos e os critérios; os dois painéis fechados abrem pelo botão', async ({ page }) => {
    await abrir(page, { estado: dia() });
    await abrirEscala(page);
    await expect(botaoDasRestricoesDaData(page)).toHaveText('Restrições do operador · 2');
    await expect(entradaDosPedidos(page)).toHaveText('Pedidos processados · 2');
    await expect(botaoDosCriterios(page)).toHaveText('Critérios · INVA · Na disponibilidade');
    for (const [botao, painel] of [[botaoDasRestricoesDaData(page), painelDasRestricoesDaData(page)], [botaoDosCriterios(page), page.locator('#compactacao')]]) {
      await expect(botao).toHaveAttribute('aria-expanded', 'false');
      await expect(painel).toBeHidden();
      await botao.click();
      await expect(botao).toHaveAttribute('aria-expanded', 'true');
      await expect(painel).toBeVisible();
      await botao.click();
      await expect(painel).toBeHidden();
    }
    await entradaDosPedidos(page).click();
    await expect(page.locator('#s-proc')).toBeVisible();
  });

  test('a lista por tipo, com o lugar do voo agendado e o INVA escolhido', async ({ page }) => {
    await abrir(page, { estado: dia() });
    await abrirRestricoesDaData(page);
    await expect(painelDasRestricoesDaData(page).locator('h3')).toHaveText(['Voos agendados', 'Instrutor escolhido']);
    await expect(restricaoDaData(page, 'agendado', '1000_0_1')).toContainText('Aluno 1000 · Voo Local · 13:40 · PP-LJV · Instrutor 01');
    await expect(restricaoDaData(page, 'escolhido', '1001_0_1')).toContainText('Aluno 1001 · Voo Local · Instrutor 02');
  });

  test('sem nada posto à mão, diz isso; a data sem voo mantém a fileira, e os horários fechados continuam ao alcance', async ({ page }) => {
    await abrir(page, { estado: cenario({ ins: [instrutor(1, 9)], stu: [aluno(1000, { fly: false })] }) });
    await abrirRestricoesDaData(page);
    await expect(botaoDasRestricoesDaData(page)).toHaveText('Restrições do operador · 0');
    await expect(painelDasRestricoesDaData(page)).toContainText('Nada posto à mão nesta data.');
    await expect(horariosFechados(page)).toBeVisible();
    await expect(botaoDosCriterios(page)).toBeVisible();
  });

  test('a data que abre com horário fechado abre o painel, com ele à vista e na conta', async ({ page }) => {
    await abrir(page, { estado: dia({ fechamentos: [{ de: 900, ate: 1000 }] }) });
    await abrirEscala(page);
    await expect(botaoDasRestricoesDaData(page)).toHaveText('Restrições do operador · 3');
    await expect(intervalosFechados(page)).toBeVisible();
  });
});

test.describe('"Soltar"', () => {
  test('pergunta antes; "Cancelar" não muda nada e devolve o foco; confirmado, o app escolhe de novo, o Histórico diz e o ↶ devolve', async ({ page }) => {
    await abrir(page, { estado: dia() });
    await abrirRestricoesDaData(page);
    const antes = await linhas(page);
    const gravadoAntes = JSON.stringify((await guardado(page))?.fixos);
    await soltarVoo(page, '1000_0_1').click();
    await expect(page.locator('#refazer-texto')).toContainText('(Aluno 1000: soltar o voo)');
    await naoRefazer(page);
    expect(await linhas(page)).toEqual(antes);
    expect(JSON.stringify((await guardado(page))?.fixos)).toBe(gravadoAntes);
    await expect(soltarVoo(page, '1000_0_1')).toBeFocused();

    await soltarVoo(page, '1000_0_1').click();
    await refazer(page);
    await expect(restricaoDaData(page, 'agendado', '1000_0_1')).toHaveCount(0);
    await expect(botaoDasRestricoesDaData(page)).toHaveText('Restrições do operador · 1');
    await expect(botaoDasRestricoesDaData(page)).toBeFocused();
    expect((await linhas(page)).find(l => l.includes('Aluno 1000'))).toContain('08:20');
    expect((await guardado(page)).fixos['1000_0_1']).toBeUndefined();

    await abrirHistorico(page);
    const entrada = page.locator('#audit-log-list .audit-item', { hasText: 'Voo solto: Aluno 1000 (13:40–14:40)' });
    await entrada.locator('[data-act="rev-log"]').click();
    await expect.poll(async () => (await guardado(page)).fixos['1000_0_1']?.agendado).toBe(true);
    expect((await linhas(page)).find(l => l.includes('Aluno 1000'))).toContain('13:40');
  });

  test('o INVA escolhido do voo solto também volta ao app, e a pergunta avisa; o ↶ devolve os dois', async ({ page }) => {
    const estado = dia();
    estado.stu[0].insId = 1;
    await abrir(page, { estado });
    await abrirRestricoesDaData(page);
    await soltarVoo(page, '1000_0_1').click();
    await expect(page.locator('#refazer-avisos')).toContainText('O instrutor escolhido deste voo também volta a ser do app.');
    await refazer(page);
    expect((await guardado(page)).pedidos['1000'].insId).toBeUndefined();
    await abrirHistorico(page);
    await page.locator('#audit-log-list .audit-item', { hasText: 'Voo solto' }).locator('[data-act="rev-log"]').click();
    await expect.poll(async () => (await guardado(page)).pedidos['1000'].insId).toBe(1);
  });

  // Como o "Soltar" das Sugestões (js/views/reparo.js): o botão desligado fica na linha e diz por quê, à vista e ao leitor de
  // tela (os porquês, um por caso: test/unit/restricoes-da-data.test.js)
  test('no voo Em Voo, "Soltar" fica desligado e diz por quê', async ({ page }) => {
    await abrir(page, { estado: dia({ fStatus: { '1000_0_1': 'Em Voo' } }) });
    await abrirRestricoesDaData(page);
    await expect(soltarVoo(page, '1000_0_1')).toBeDisabled();
    await expect(soltarVoo(page, '1000_0_1')).toHaveAccessibleDescription('Com o status Em Voo, o voo fica fixo.');
    await expect(restricaoDaData(page, 'agendado', '1000_0_1')).toContainText('Com o status Em Voo, o voo fica fixo.');
    await expect(soltarVoo(page, '1001_0_1')).toHaveCount(0);
  });

  test('na escala aprovada, o voo agendado fica na lista com "Soltar" desligado (reabra a escala), e os fixos pela aprovação numa linha', async ({ page }) => {
    await abrir(page, { estado: dia() });
    await abrirEscala(page);
    await aprovar(page);
    await abrirRestricoesDaData(page);
    await expect(restricaoDaData(page, 'agendado', '1000_0_1')).toHaveCount(1);
    await expect(soltarVoo(page, '1000_0_1')).toBeDisabled();
    await expect(soltarVoo(page, '1000_0_1')).toHaveAccessibleName('Soltar Aluno 1000');
    await expect(soltarVoo(page, '1000_0_1')).toHaveAccessibleDescription('Reabra a escala para soltar o voo.');
    await soltarVoo(page, '1000_0_1').click({ force: true });
    await expect(perguntaDoRefazer(page)).toBeHidden();
    await expect(painelDasRestricoesDaData(page)).toContainText('1 voo fixo pela aprovação');
  });
});

test.describe('"Automático" e "Abrir"', () => {
  test('na escala não aprovada pergunta antes; confirmado, a escolha sai do pedido e da lista; o ↶ devolve', async ({ page }) => {
    await abrir(page, { estado: dia() });
    await abrirRestricoesDaData(page);
    await instrutorAutomatico(page, '1001_0_1').click();
    await expect(page.locator('#refazer-texto')).toContainText('(Aluno 1001: Instrutor 02 → Automático)');
    await refazer(page);
    await expect(restricaoDaData(page, 'escolhido', '1001_0_1')).toHaveCount(0);
    expect((await guardado(page)).pedidos['1001'].insId).toBeUndefined();
    await abrirHistorico(page);
    await page.locator('#audit-log-list .audit-item', { hasText: 'Instrutor de Aluno 1001' }).locator('[data-act="rev-log"]').click();
    await expect.poll(async () => (await guardado(page)).pedidos['1001'].insId).toBe(2);
  });

  test('na escala aprovada não pergunta nem roda o motor: só a escolha sai, e nenhum voo muda', async ({ page }) => {
    await abrir(page, { estado: dia() });
    await abrirEscala(page);
    await aprovar(page);
    await abrirRestricoesDaData(page);
    const antes = await linhas(page);
    await instrutorAutomatico(page, '1001_0_1').click();
    await expect(perguntaDoRefazer(page)).toBeHidden();
    await expect(restricaoDaData(page, 'escolhido', '1001_0_1')).toHaveCount(0);
    expect(await linhas(page)).toEqual(antes);
    const d = await guardado(page);
    expect([d.pedidos['1001'].insId, Boolean(d.aprovacao), d.fixos['1001_0_1'].insId]).toEqual([undefined, true, 2]);
  });

  // B1 (Pedro, 29/11): o pedido cujo voo já decolou não muda. "Automático" fica desligado e diz por quê, como o "Soltar"
  // do voo Em Voo; acionado pelo código, só diz por quê, e a escolha fica no pedido
  for (const status of ['Em Voo', 'Pousou']) {
    test(`no voo ${status}, "Automático" fica desligado e diz por quê; pelo código, a escolha fica`, async ({ page }) => {
      await abrir(page, { estado: dia({ fStatus: { '1001_0_1': status } }) });
      await abrirRestricoesDaData(page);
      const motivo = 'O voo deste pedido já decolou (Em Voo ou Pousou): o pedido não é cancelado nem muda.';
      await expect(instrutorAutomatico(page, '1001_0_1')).toBeDisabled();
      await expect(instrutorAutomatico(page, '1001_0_1')).toHaveAccessibleDescription(motivo);
      await expect(restricaoDaData(page, 'escolhido', '1001_0_1')).toContainText(motivo);
      await page.evaluate(() => { const b = document.createElement('button'); Object.assign(b.dataset, { act: 'instrutor-automatico', id: '1001', mid: '0' }); document.body.append(b); b.click(); b.remove(); });
      await expect(perguntaDoRefazer(page)).toBeHidden();
      await expect(page.locator('#toast-box')).toContainText(motivo);
      expect((await guardado(page)).pedidos['1001'].insId).toBe(2);
    });
  }

  test('"Abrir" abre as restrições do pedido', async ({ page }) => {
    await abrir(page, { estado: dia() });
    await abrirRestricoesDaData(page);
    await restricaoDaData(page, 'escolhido', '1001_0_1').getByRole('button', { name: 'Abrir as restrições de Aluno 1001' }).click();
    await expect(gavetaDasRestricoes(page)).toBeVisible();
    await expect(restricoesDoPedido(page, 1001)).toBeVisible();
  });
});

test.describe('Quem só consulta, o texto e o celular', () => {
  test('o Gestor lê a lista sem "Soltar" nem "Automático", nem com o clique pelo código', async ({ page }) => {
    await abrir(page, { estado: dia(), url: './?role=gestor' });
    await abrirRestricoesDaData(page);
    await expect(restricaoDaData(page, 'agendado', '1000_0_1')).toBeVisible();
    await expect(soltarVoo(page, '1000_0_1')).toHaveCount(0);
    await expect(instrutorAutomatico(page, '1001_0_1')).toHaveCount(0);
    const antes = await page.evaluate(async () => { const { S } = await import('./js/state.js'); return JSON.stringify(S); });
    await page.evaluate(() => {
      for (const [act, extra] of [['soltar-voo', { fkey: '1000_0_1' }], ['instrutor-automatico', { id: '1001', mid: '0' }]]) {
        const b = document.createElement('button');
        Object.assign(b.dataset, { act, ...extra });
        document.body.append(b); b.click(); b.remove();
      }
    });
    await expect(perguntaDoRefazer(page)).toBeHidden();
    expect(await page.evaluate(async () => { const { S } = await import('./js/state.js'); return JSON.stringify(S); })).toBe(antes);
  });

  test('os nomes são texto, nunca HTML', async ({ page }) => {
    const ruim = n => `<img id="injetada${n}" src="data:,x">`;
    const estado = dia();
    estado.stu[0].nm = ruim(1); estado.stu[1].nm = ruim(2); estado.ins[1].nm = ruim(3); estado.ins[0].nm = ruim(4);
    await abrir(page, { estado });
    await abrirRestricoesDaData(page);
    for (const n of [1, 2, 3, 4]) await expect(painelDasRestricoesDaData(page)).toContainText(ruim(n));
    await expect(page.locator('#s-esc [id^="injetada"]')).toHaveCount(0);
  });

  for (const largura of [375, 320]) test(`${largura} px: a página não rola para o lado, e os botões têm 44 px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 740 });
    await abrir(page, { estado: dia() });
    await abrirRestricoesDaData(page);
    await abrirCriterios(page);
    expect(await larguraDaPagina(page)).toBeLessThanOrEqual(largura);
    expect(await alvosPequenos(page, '#entradas')).toEqual([]);
    expect(await alvosPequenos(page, '#restricoes-da-data')).toEqual([]);
  });

  test('o aviso do trilho dos horários fechados abre o painel com o foco no bloco', async ({ page }) => {
    await abrir(page, { estado: dia({ fechamentos: [{ de: 900, ate: 1000 }] }) });
    await irPara(page, 'alu');
    await page.evaluate(() => { window.location.hash = '#/esc/restricoes-da-data'; });
    await expect(painelDasRestricoesDaData(page)).toBeVisible();
    await expect(horariosFechados(page).locator('summary')).toBeFocused();
  });
});

// O que as mutações mostraram sem teste. A outra data tem os mesmos voos (o controle confere: ali também dá para soltar e
// para o Automático), então só a conferência da data impede a confirmação de agir nela
test.describe('A confirmação confere tudo de novo', () => {
  const OUTRA = '2026-11-12';
  async function comOutraData(page) {
    await abrir(page, { estado: dia() });
    await abrirRestricoesDaData(page);
    await page.evaluate(async outra => {
      const { gravarAlteracao, carregarData } = await import('./js/actions.js');
      const { DATA } = await import('./js/state.js');
      gravarAlteracao('mod', null);
      const { resultado, ...semEscala } = JSON.parse(localStorage.getItem('acpm4_dia_' + DATA));
      localStorage.setItem('acpm4_dia_' + outra, JSON.stringify(semEscala));
      await carregarData(outra);
    }, OUTRA);
    await expect(soltarVoo(page, '1000_0_1'), 'o controle: na outra data também se solta').toBeVisible();
    await expect(instrutorAutomatico(page, '1001_0_1'), 'o controle: e o Automático').toBeVisible();
    await page.evaluate(async () => { const { carregarData } = await import('./js/actions.js'); await carregarData('2026-11-11'); });
    await expect(soltarVoo(page, '1000_0_1')).toBeVisible();
  }
  const daOutra = page => page.evaluate(async () => { const { S, DATA } = await import('./js/state.js'); return [DATA, Boolean(S.fixos['1000_0_1']), S.stu.find(x => x.id === 1001).insId]; });
  const abrirOutra = page => page.evaluate(async outra => { const { carregarData } = await import('./js/actions.js'); await carregarData(outra); }, OUTRA);

  test('"Soltar" perguntado numa data e confirmado com outra aberta não solta nada', async ({ page }) => {
    await comOutraData(page);
    await soltarVoo(page, '1000_0_1').click();
    await expect(perguntaDoRefazer(page)).toBeVisible();
    await abrirOutra(page);
    await refazer(page);
    expect(await daOutra(page)).toEqual([OUTRA, true, 2]);
    await expect(page.locator('#toast-box')).toContainText('A escala mudou: nada foi solto.');
  });

  test('"Automático" perguntado numa data e confirmado com outra aberta não muda nada', async ({ page }) => {
    await comOutraData(page);
    await instrutorAutomatico(page, '1001_0_1').click();
    await expect(perguntaDoRefazer(page)).toBeVisible();
    await abrirOutra(page);
    await refazer(page);
    expect(await daOutra(page)).toEqual([OUTRA, true, 2]);
    await expect(page.locator('#toast-box')).toContainText('A escala mudou: a escolha ficou como estava.');
  });

  // A linha também pode mudar com a pergunta aberta (outro computador, na mesma data): a confirmação lê a linha de novo
  const entradasDoHistorico = async (page, texto) => { await abrirHistorico(page); return page.locator('#audit-log-list .audit-item', { hasText: texto }).count(); };

  test('"Soltar" confirmado depois que o voo ficou Em Voo não solta nada', async ({ page }) => {
    await abrir(page, { estado: dia() });
    await abrirRestricoesDaData(page);
    await soltarVoo(page, '1000_0_1').click();
    await expect(perguntaDoRefazer(page)).toBeVisible();
    await page.evaluate(async () => { const { S } = await import('./js/state.js'); S.fStatus = { ...S.fStatus, '1000_0_1': 'Em Voo' }; });
    await refazer(page);
    await expect(page.locator('#toast-box')).toContainText('A escala mudou: nada foi solto.');
    expect(await page.evaluate(async () => { const { S } = await import('./js/state.js'); return S.fixos['1000_0_1']; })).toMatchObject({ a: 820, agendado: true });
    expect(await entradasDoHistorico(page, 'Voo solto')).toBe(0);
  });

  test('"Automático" confirmado depois que a escolha saiu do pedido (em outro computador) não grava nada', async ({ page }) => {
    await abrir(page, { estado: dia() });
    await abrirRestricoesDaData(page);
    await instrutorAutomatico(page, '1001_0_1').click();
    await expect(perguntaDoRefazer(page)).toBeVisible();
    await page.evaluate(async () => { const { S } = await import('./js/state.js'); delete S.stu.find(x => x.id === 1001).insId; });
    await refazer(page);
    await expect(page.locator('#toast-box')).toContainText('A escala mudou: a escolha ficou como estava.');
    expect(await entradasDoHistorico(page, 'Instrutor de Aluno 1001')).toBe(0);
  });

  test('o "Soltar" do voo em andamento, acionado pelo código, nem pergunta', async ({ page }) => {
    await abrir(page, { estado: dia({ fStatus: { '1000_0_1': 'Em Voo' } }) });
    await abrirRestricoesDaData(page);
    await page.evaluate(() => { const b = document.createElement('button'); Object.assign(b.dataset, { act: 'soltar-voo', fkey: '1000_0_1' }); document.body.append(b); b.click(); b.remove(); });
    await expect(perguntaDoRefazer(page)).toBeHidden();
  });

  test('"Automático" muda o pedido da linha, e só ele', async ({ page }) => {
    const estado = dia();
    estado.stu[0].insId = 1;
    await abrir(page, { estado });
    await abrirRestricoesDaData(page);
    await instrutorAutomatico(page, '1001_0_1').click();
    await expect(page.locator('#refazer-texto')).toContainText('(Aluno 1001:');
    await refazer(page);
    const { pedidos } = await guardado(page);
    expect([pedidos['1000'].insId, pedidos['1001'].insId]).toEqual([1, undefined]);
  });

  test('"Automático" na escala aprovada não roda o motor: o pedido que esperava a vaga continua fora', async ({ page }) => {
    const exato = { p1: 390, p2: -1, jan: 'h390' };
    await abrir(page, { estado: cenario({ ins: [instrutor(1, 9), instrutor(2, 9)], stu: [aluno(1000, exato), aluno(1001, { ...exato, insId: 2 }),
      aluno(1003, { ...exato, limitacoes: { horarios: [{ de: 390, ate: 400 }] } })] }) });
    await abrirEscala(page);
    expect((await linhas(page)).some(l => l.includes('Aluno 1003')), 'o controle: o 1003 espera').toBe(false);
    await aprovar(page);
    await abrirRestricoesDaData(page);
    await page.locator('#out tbody tr:not(.win)', { hasText: 'Aluno 1000' }).locator('[data-act="rm-fly"]').click();
    await expect(page.locator('#out tbody tr:not(.win)', { hasText: 'Aluno 1000' })).toHaveCount(0);
    const antes = await linhas(page);
    await instrutorAutomatico(page, '1001_0_1').click();
    await expect(restricaoDaData(page, 'escolhido', '1001_0_1')).toHaveCount(0);
    expect(await linhas(page)).toEqual(antes);
  });

  test('"Automático" na escala aprovada, no voo sem pino: ele fica fixo onde está, com o instrutor dele', async ({ page }) => {
    await abrir(page, { estado: dia({ aprovacao: { em: '2026-11-10T12:00:00.000Z', por: '' } }) });
    await abrirRestricoesDaData(page);
    expect(await page.evaluate(async () => { const { S } = await import('./js/state.js'); return Boolean(S.fixos['1001_0_1']); }), 'o controle: sem pino').toBe(false);
    const antes = (await linhas(page)).find(l => l.includes('Aluno 1001'));
    await instrutorAutomatico(page, '1001_0_1').click();
    await expect(restricaoDaData(page, 'escolhido', '1001_0_1')).toHaveCount(0);
    expect((await guardado(page)).fixos['1001_0_1']?.insId).toBe(2);
    expect((await linhas(page)).find(l => l.includes('Aluno 1001'))).toBe(antes);
  });

  test('#/esc/restricoes-da-data abre o painel que estava fechado', async ({ page }) => {
    await abrir(page, { estado: dia() });
    await irPara(page, 'alu');
    await expect(botaoDasRestricoesDaData(page)).toHaveAttribute('aria-expanded', 'false');
    await page.evaluate(() => { window.location.hash = '#/esc/restricoes-da-data'; });
    await expect(painelDasRestricoesDaData(page)).toBeVisible();
    await expect(botaoDasRestricoesDaData(page)).toHaveAttribute('aria-expanded', 'true');
  });
});
