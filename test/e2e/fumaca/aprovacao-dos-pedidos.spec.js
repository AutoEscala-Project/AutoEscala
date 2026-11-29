// Fumaça (2): o pedido registrado sem aprovação fica fora da escala até ser aprovado, e entra quando é; retirada a
// aprovação, ele sai. No modo compartilhado (a Secretaria registra, o Operador aprova) e no local (o Operador registra
// com "Registrar sem aprovar"), num dia de tamanho real. Na data já aprovada, "Registrar sem aprovar" não mexe na escala
// fixa, e aprovado, o pedido entra em volta dos voos fixos (nos dois modos). Numa data que não é a aberta, ele aguarda lá
// (o aviso de Pedidos e a marca do calendário na data aberta são do PR #117, que não entrou na prévia: o teste deles vem
// depois dele)
import {
  test, expect, irPara, registrarPedido, linhaDaLista, linhasDosPedidos, grupoDosPedidos, aprovarNaLinha, escolherPedido, acaoDoPedido, campoDoDetalhe, campoDaAgenda,
  atualizarAEscala, botaoAtualizarAEscala, situacaoNoProcessamento, avisosDaData, abrirEscala, aprovar, botaoReabrir, diaSeguinte, dataAberta
} from '../fixtures.js';
import { avisosDoApp, lerVoos, tarefaDaLinha, linhaDoVoo } from '../telas/operacao.js';
import {
  DIA, CONTAS, MODOS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, abrirLocal, abrirOperador, fonteLocal, fonteDoServidor, comHistorico, soNoPedido,
  conferirInvariantes, conferirPinosDaAprovacao
} from './mundo.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

const voam = async page => new Set((await lerVoos(page)).filter(v => !v.cancelado).map(v => v.aluno));

// O caminho do pedido de Aluno 1030 (o Voo Local das 10:10), do registro sem aprovação à retirada, com o Operador na
// página o; idDoPedido: o id dele, depois de registrado
async function ciclo(o, fonte, idDoPedido) {
  const id = await idDoPedido();
  // Ele aguarda: o grupo, o "Aprovar" da linha, a tarefa do cartão de Pedidos e o aviso do trilho
  await irPara(o, 'age');
  await expect(linhaDaLista(o, id)).toBeVisible();
  await expect(grupoDosPedidos(o, 'aguardando')).toBeVisible();
  await expect(linhaDaLista(o, id)).toContainText(/aguardando aprovação/i);
  await expect(aprovarNaLinha(o, id)).toBeVisible();
  await expect(tarefaDaLinha(o, 'aguardando')).toHaveAttribute('data-estado', 'atencao');
  await expect(avisosDaData(o, '1 pedido aguardando aprovação')).toHaveCount(1);

  // "Atualizar a escala" não o conta (o botão só aparece com um aprovado fora da escala): o Processamento diz que ele
  // aguarda, e a Escala não o tem
  await irPara(o, 'proc');
  await expect(situacaoNoProcessamento(o, 'Aluno 1030')).toHaveText('Aguardando aprovação');
  await expect(botaoAtualizarAEscala(o)).toBeHidden();
  expect((await voam(o)).has('Aluno 1030')).toBe(false);
  await conferirInvariantes(o, fonte);

  // Aprovado, ele entra na escala na hora, com a entrada no Histórico
  await irPara(o, 'age');
  await comHistorico(fonte, () => aprovarNaLinha(o, id).click());
  await expect(avisosDoApp(o)).toContainText(/Pedido aprovado: Aluno 1030 na escala \d\d:\d\d/);
  await expect(tarefaDaLinha(o, 'aguardando')).not.toHaveAttribute('data-estado', 'atencao');
  expect((await voam(o)).has('Aluno 1030')).toBe(true);
  await conferirInvariantes(o, fonte);
  expect((await fonte.dia()).importadas).toContain(id);

  // Retirada a aprovação (o segundo clique confirma), ele sai da escala e volta a aguardar
  await irPara(o, 'age');
  await escolherPedido(o, id);
  await acaoDoPedido(o, 'retirar').click();
  await expect(acaoDoPedido(o, 'retirar')).toHaveText('Confirmar retirada');
  await comHistorico(fonte, () => acaoDoPedido(o, 'retirar').click());
  await expect(avisosDoApp(o)).toContainText('Aprovação retirada: o pedido volta a aguardar. Aluno 1030 saiu da escala.');
  await expect(campoDoDetalhe(o, 'Situação')).toHaveText('Aguardando aprovação');
  await expect(linhaDaLista(o, id)).toContainText('Aprovação retirada por');
  await expect(aprovarNaLinha(o, id)).toBeVisible();
  expect((await voam(o)).has('Aluno 1030')).toBe(false);
  await conferirInvariantes(o, fonte);
  // E "Atualizar a escala" não o traz de volta
  await irPara(o, 'proc');
  await expect(situacaoNoProcessamento(o, 'Aluno 1030')).toHaveText('Aguardando aprovação');
  await expect(botaoAtualizarAEscala(o)).toBeHidden();
}

test.describe('Fumaça: o pedido sem aprovação', () => {
  test('(2) compartilhado: o da Secretaria aguarda fora da escala; aprovado, entra; retirada a aprovação, sai', async ({ browser }) => {
    const servidor = servidorDoMundo({ estado: mundo({ alunos: 36 }), solicitacoes: pedidosDoDia(14) });
    const secretaria = await abrirConta(browser, servidor, CONTAS.secretaria);
    const operador = await abrirConta(browser, servidor, CONTAS.operador);
    const o = operador.page;
    await atualizarAEscala(o);
    await irPara(o, 'age');
    // A Secretaria registra; a página do Operador, aberta em Pedidos, vê o pedido em até um minuto (a vigia, D3)
    await registrarPedido(secretaria.page, { aluno: 'Aluno 1030', horario: '10:10' });
    await expect(avisosDoApp(secretaria.page)).toContainText('Pedido registrado: aguardando aprovação.');
    await o.clock.runFor(60_000);
    await expect(avisosDoApp(o)).toContainText(`Pedidos de qua 11/11: 1 novo.`);
    await ciclo(o, fonteDoServidor(servidor), () => servidor.solicitacoes.find(p => p.aluno === 1030).id);
    expect(servidor.solicitacoes.find(p => p.aluno === 1030)).toMatchObject({ aprovada_em: null, aprovacao_retirada_por: 'Operador de Teste' });
    await fecharContas(secretaria, operador);
  });

  test('(2) local: "Registrar sem aprovar" aguarda fora da escala; aprovado, entra; retirada a aprovação, sai', async ({ page }) => {
    await abrirLocal(page, { estado: mundo({ alunos: 36 }), agenda: pedidosDoDia(14) });
    const fonte = fonteLocal(page);
    await atualizarAEscala(page);
    await irPara(page, 'age');
    await registrarPedido(page, { aluno: 'Aluno 1030', horario: '10:10', botao: 'sem-aprovar' });
    await expect(avisosDoApp(page)).toContainText('Pedido registrado: aguardando aprovação.');
    const agenda = () => page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_agenda')));
    await ciclo(page, fonte, async () => (await agenda()).find(p => p.aluno === 1030).id);
    expect((await fonte.dia(DIA)).pedidos[1030].fly).toBe(false);
  });
});

const QUINTA = '2026-11-12';
const fotoDosVoos = voos => voos.map(v => `${v.aluno} ${v.inicio} ${v.recurso} ${v.instrutor} ${v.status}`).sort();

for (const modo of MODOS) {
  test(`(2) ${modo}: na data já aprovada, "Registrar sem aprovar" aguarda sem mexer na escala fixa; aprovado, entra em volta dos voos fixos, sem mexer neles`, async ({ browser, page }) => {
    const op = await abrirOperador({ modo, browser, page, estado: mundo({ alunos: 36 }), pedidos: pedidosDoDia(14) });
    const { o, fonte } = op;
    await comHistorico(fonte, () => atualizarAEscala(o));
    await abrirEscala(o);
    await comHistorico(fonte, () => aprovar(o));
    await irPara(o, 'apr');
    await expect(botaoReabrir(o)).toBeVisible();
    await abrirEscala(o);
    // Aprovada, cada voo é fixo (o que a escala aprovada guarda e o que as conferências abaixo comparam)
    await conferirPinosDaAprovacao(o, fonte);
    const aprovada = await lerVoos(o);
    const fixos = Object.keys((await fonte.dia()).fixos).sort();

    // Sem aprovar: só o pedido é gravado; ele aguarda (o grupo, o "Aprovar", o cartão, o trilho, o Processamento) e a escala
    // aprovada não muda (os voos, os pinos, o selo)
    await irPara(o, 'age');
    await soNoPedido(fonte, () => registrarPedido(o, { aluno: 'Aluno 1030', horario: '10:10', por: 'Coordenação', botao: 'sem-aprovar' }), 'registrar_solicitacao');
    await expect(avisosDoApp(o)).toContainText('Pedido registrado: aguardando aprovação.');
    const id = (await op.pedidos()).find(p => p.aluno === 1030).id;
    await expect(grupoDosPedidos(o, 'aguardando')).toBeVisible();
    await expect(linhaDaLista(o, id)).toContainText(/aguardando aprovação/i);
    await expect(aprovarNaLinha(o, id)).toBeVisible();
    await expect(tarefaDaLinha(o, 'aguardando')).toHaveAttribute('data-estado', 'atencao');
    await expect(avisosDaData(o, '1 pedido aguardando aprovação')).toHaveCount(1);
    await irPara(o, 'proc');
    await expect(situacaoNoProcessamento(o, 'Aluno 1030')).toHaveText('Aguardando aprovação');
    expect(fotoDosVoos(await lerVoos(o))).toEqual(fotoDosVoos(aprovada));
    expect(Object.keys((await fonte.dia()).fixos).sort()).toEqual(fixos);
    await expect(botaoReabrir(o)).toBeAttached();
    await conferirInvariantes(o, fonte);

    // Aprovado: entra na escala aprovada em volta dos voos fixos, sem mexer neles e sem ser fixado (o Manual: "sem fixar quem
    // entrou"); a entrada no Histórico
    await irPara(o, 'age');
    await comHistorico(fonte, () => aprovarNaLinha(o, id).click());
    await expect(avisosDoApp(o)).toContainText(/Pedido aprovado: Aluno 1030 na escala \d\d:\d\d/);
    const depois = await lerVoos(o);
    expect(fotoDosVoos(depois.filter(v => v.aluno !== 'Aluno 1030'))).toEqual(fotoDosVoos(aprovada));
    expect(depois.filter(v => v.aluno === 'Aluno 1030' && !v.cancelado)).toHaveLength(1);
    await expect(linhaDoVoo(o, 'Aluno 1030').locator('.fixo')).toHaveCount(0);
    expect(Object.keys((await fonte.dia()).fixos).sort()).toEqual(fixos);
    await conferirInvariantes(o, fonte);
    await op.fechar();
  });
}

test('(2) local: "Registrar sem aprovar" para outra data (qui 12/11, com qua 11/11 aberta) aguarda nela: a data aberta não muda; aberta a quinta, ele está lá, aguardando, e aprovado voa', async ({ page }) => {
  await abrirLocal(page, { estado: mundo({ alunos: 36 }), agenda: pedidosDoDia(14) });
  const fonte = fonteLocal(page);
  await atualizarAEscala(page);
  const quarta = await lerVoos(page);
  await irPara(page, 'age');
  await campoDaAgenda(page, 'data').selectOption(QUINTA);
  await soNoPedido(fonte, () => registrarPedido(page, { aluno: 'Aluno 1030', horario: '10:10', por: 'Coordenação', botao: 'sem-aprovar' }), 'registrar_solicitacao');
  await expect(avisosDoApp(page)).toContainText('Pedido registrado para qui 12/11: aguardando aprovação.');
  const agenda = await fonte.pedidos();
  const pedido = agenda.find(p => p.aluno === 1030);
  expect([pedido.data, pedido.aprovada_em]).toEqual([QUINTA, null]);
  // A quarta (a aberta) fica como estava: a lista dela não tem o pedido, e a escala não mudou
  await expect(linhasDosPedidos(page)).toHaveCount(14);
  await expect(linhaDaLista(page, pedido.id)).toHaveCount(0);
  expect(fotoDosVoos(await lerVoos(page))).toEqual(fotoDosVoos(quarta));
  await conferirInvariantes(page, fonte);

  // A quinta: ele aguarda (o grupo, o "Aprovar", o Processamento); aprovado, voa ("Atualizar a escala" na data ainda sem
  // escala gravada)
  await diaSeguinte(page);
  await expect(dataAberta(page)).toHaveAttribute('data-data', QUINTA);
  await irPara(page, 'age');
  await expect(linhaDaLista(page, pedido.id)).toContainText(/aguardando aprovação/i);
  await expect(grupoDosPedidos(page, 'aguardando')).toBeVisible();
  await expect(avisosDaData(page, '1 pedido aguardando aprovação')).toHaveCount(1);
  // Antes da aprovação, ele não voa na quinta: o Processamento diz que aguarda, e "Atualizar a escala" não aparece (a
  // quinta ainda não tem escala: nenhum pedido aprovado para fazê-la)
  await irPara(page, 'proc');
  await expect(situacaoNoProcessamento(page, 'Aluno 1030')).toHaveText('Aguardando aprovação');
  await expect(botaoAtualizarAEscala(page)).toBeHidden();
  expect(await fonte.dia(QUINTA), 'nem a quinta gravada').toBeNull();
  await irPara(page, 'age');
  await aprovarNaLinha(page, pedido.id).click();
  await expect(avisosDoApp(page)).toContainText('Pedido aprovado');
  await expect.poll(async () => (await fonte.pedidos()).find(p => p.id === pedido.id).aprovada_em).not.toBeNull();
  await irPara(page, 'proc');
  if (await botaoAtualizarAEscala(page).isVisible()) await comHistorico(fonte, () => atualizarAEscala(page));
  await expect(situacaoNoProcessamento(page, 'Aluno 1030')).toHaveText(/^Na escala 10:10/);
  await conferirInvariantes(page, fonte, { data: QUINTA });
});
