// Fumaça (2): sem aprovação (Pedro, 30/11: "there should only be pedidos from now on"), o pedido registrado vai para a
// escala, e o pedido editado ("Make pedidos editable") muda o voo, num dia de tamanho real. No modo compartilhado, a
// Secretaria registra e edita (a escala não muda: "Atualizar a escala", do Operador, leva o pedido e a edição); no local, o
// Operador registra e edita na data aberta já gravada, e o voo entra e muda na hora. Na data já aprovada, o pedido novo
// entra em volta dos voos fixos, e o fixo editado deixa o pino (nos dois modos). Numa data que não é a aberta, o pedido
// fica lá: aberta a data, ele está em Pedidos e entra com "Atualizar a escala"
import {
  test, expect, irPara, registrarPedido, editarPedido, linhaDaLista, linhasDosPedidos, grupoDosPedidos, escolherPedido, campoDoDetalhe, campoDaAgenda,
  atualizarAEscala, botaoAtualizarAEscala, situacaoNoProcessamento, avisosDaData, abrirEscala, aprovar, botaoReabrir, diaSeguinte, dataAberta
} from '../fixtures.js';
import { avisosDoApp, lerVoos, tarefaDaLinha, linhaDoVoo } from '../telas/operacao.js';
import {
  CONTAS, MODOS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, abrirLocal, abrirOperador, fonteLocal, fonteDoServidor, comHistorico, soNoPedido,
  conferirInvariantes, conferirPinosDaAprovacao
} from './mundo.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

const voosDe = async (page, nome) => (await lerVoos(page)).filter(v => !v.cancelado && v.aluno === nome);
// Nada da aprovação em Pedidos: o grupo, o "Aprovar" da linha, as tarefas do cartão e o aviso do trilho
async function semAprovacao(page, id) {
  await expect(grupoDosPedidos(page, 'pedidos')).toBeVisible();
  await expect(grupoDosPedidos(page, 'aguardando')).toHaveCount(0);
  await expect(linhaDaLista(page, id)).not.toContainText(/aguardando aprovação/i);
  await expect(linhaDaLista(page, id).locator('[data-act="aprovar-pedido"]')).toHaveCount(0);
  await expect(tarefaDaLinha(page, 'aguardando')).toHaveCount(0);
  await expect(avisosDaData(page, 'aguardando aprovação')).toHaveCount(0);
}

test.describe('Fumaça: o pedido sem aprovação e editável', () => {
  test('(2) compartilhado: o pedido da Secretaria entra com "Atualizar a escala", sem aprovação; a edição dela também', async ({ browser }) => {
    const servidor = servidorDoMundo({ estado: mundo({ alunos: 36 }), solicitacoes: pedidosDoDia(14) });
    const secretaria = await abrirConta(browser, servidor, CONTAS.secretaria);
    const operador = await abrirConta(browser, servidor, CONTAS.operador);
    const o = operador.page, s = secretaria.page;
    const fonte = fonteDoServidor(servidor, o);
    await atualizarAEscala(o);
    await irPara(o, 'age');
    // A Secretaria registra; a página do Operador, aberta em Pedidos, vê o pedido em até um minuto (a vigia, D3)
    await registrarPedido(s, { aluno: 'Aluno 1030', horario: '10:10' });
    await expect(avisosDoApp(s)).toContainText('Pedido registrado');
    await expect(avisosDoApp(s)).not.toContainText('aprova');
    const id = servidor.solicitacoes.find(p => p.aluno === 1030).id;
    await o.clock.runFor(60_000);
    await expect(linhaDaLista(o, id)).toBeVisible();
    await semAprovacao(o, id);
    // O Processamento: ele entra com "Atualizar a escala" (não aguarda nada)
    await irPara(o, 'proc');
    await expect(situacaoNoProcessamento(o, `p:${id}`)).toHaveText('Entra com Atualizar a escala');
    await comHistorico(fonte, () => atualizarAEscala(o));
    expect(await voosDe(o, 'Aluno 1030')).toHaveLength(1);
    await conferirInvariantes(o, fonte);

    // A Secretaria edita o horário e a duração: só o pedido muda (a escala é do Operador); a vigia leva ao Operador (a
    // página dele aberta em Pedidos)
    await irPara(o, 'age');
    await soNoPedido(fonte, () => editarPedido(s, id, { horario: '12:40', horas: 1.5, por: 'Júlia' }), 'editar_solicitacao', { paginas: [s, o] });
    await expect(avisosDoApp(s)).toContainText('Pedido editado');
    expect(servidor.solicitacoes.find(p => p.id === id)).toMatchObject({ horario: '12:40', horas: 1.5, editada_por: 'Júlia' });
    await o.clock.runFor(60_000);
    await expect(linhaDaLista(o, id)).toContainText('Editado por Júlia');
    await irPara(o, 'proc');
    await expect(situacaoNoProcessamento(o, '1030_0_1')).toHaveText('Pedido editado por Júlia: muda com Atualizar a escala');
    await conferirInvariantes(o, fonte);
    await comHistorico(fonte, () => atualizarAEscala(o));
    await expect.poll(async () => { const r = (await fonte.dia()).pedidos[1030]; return [r.jan, r.nb, r.solicitacao]; }).toEqual(['h760', 1.5, id]);
    expect(await voosDe(o, 'Aluno 1030')).toHaveLength(1);
    await conferirInvariantes(o, fonte);
    await fecharContas(secretaria, operador);
  });

  test('(2) local: o pedido registrado na data aberta entra na hora; editado, o voo muda na hora, o mesmo pedido', async ({ page }) => {
    await abrirLocal(page, { estado: mundo({ alunos: 36 }), agenda: pedidosDoDia(14) });
    const fonte = fonteLocal(page);
    await atualizarAEscala(page);
    await irPara(page, 'age');
    await comHistorico(fonte, () => registrarPedido(page, { aluno: 'Aluno 1030', horario: '10:10', por: 'Coordenação' }));
    await expect(avisosDoApp(page)).toContainText(/Pedido registrado: Aluno 1030 (na escala|em espera)/);
    const id = (await fonte.pedidos()).find(p => p.aluno === 1030).id;
    await semAprovacao(page, id);
    expect(await voosDe(page, 'Aluno 1030')).toHaveLength(1);
    await conferirInvariantes(page, fonte);
    expect((await fonte.dia()).importadas).toContain(id);

    // Editado (o horário e a duração), o voo muda na hora, com a entrada no Histórico
    await irPara(page, 'age');
    await comHistorico(fonte, () => editarPedido(page, id, { horario: '12:40', horas: 1.5, por: 'Coordenação' }));
    await expect(avisosDoApp(page)).toContainText(/Pedido editado: Aluno 1030 /);
    await expect(linhaDaLista(page, id)).toContainText('Editado por Coordenação às 12:00');
    await escolherPedido(page, id);
    await expect(campoDoDetalhe(page, 'Editado por')).toHaveText('Coordenação em 10/11 12:00');
    const agenda = await fonte.pedidos();
    expect(agenda.filter(p => p.aluno === 1030)).toHaveLength(1);
    expect(agenda.find(p => p.id === id)).toMatchObject({ horario: '12:40', horas: 1.5, editada_por: 'Coordenação' });
    await expect.poll(async () => { const r = (await fonte.dia()).pedidos[1030]; return [r.jan, r.nb]; }).toEqual(['h760', 1.5]);
    expect(await voosDe(page, 'Aluno 1030')).toHaveLength(1);
    await conferirInvariantes(page, fonte);
  });
});

const QUINTA = '2026-11-12';
const fotoDosVoos = voos => voos.map(v => `${v.aluno} ${v.inicio} ${v.recurso} ${v.instrutor} ${v.status}`).sort();

for (const modo of MODOS) {
  test(`(2) ${modo}: na data já aprovada, o pedido novo entra em volta dos voos fixos, sem mexer neles; o voo fixo editado deixa o pino`, async ({ browser, page }) => {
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

    // O pedido novo entra na escala aprovada em volta dos voos fixos, sem mexer neles e sem ser fixado (o Manual: "sem fixar
    // quem entrou"); a entrada no Histórico
    await irPara(o, 'age');
    await comHistorico(fonte, () => registrarPedido(o, { aluno: 'Aluno 1030', horario: '10:10', por: 'Coordenação' }));
    await expect(avisosDoApp(o)).toContainText(/Pedido registrado: Aluno 1030 na escala \d\d:\d\d/);
    const id = (await op.pedidos()).find(p => p.aluno === 1030).id;
    await semAprovacao(o, id);
    const depois = await lerVoos(o);
    expect(fotoDosVoos(depois.filter(v => v.aluno !== 'Aluno 1030'))).toEqual(fotoDosVoos(aprovada));
    expect(depois.filter(v => v.aluno === 'Aluno 1030' && !v.cancelado)).toHaveLength(1);
    await expect(linhaDoVoo(o, 'Aluno 1030').locator('.fixo')).toHaveCount(0);
    expect(Object.keys((await fonte.dia()).fixos).sort()).toEqual(fixos);
    await expect(botaoReabrir(o)).toBeAttached();
    await conferirInvariantes(o, fonte);

    // O pedido de um voo fixo editado (a duração; o Aluno 1006, sem curso, Voo Local de 1,5 h): o voo deixa o pino, e os
    // outros fixos ficam
    const doAluno1006 = (await op.pedidos()).find(p => p.aluno === 1006).id;
    expect(fixos).toContain('1006_0_1');
    await irPara(o, 'age');
    await comHistorico(fonte, () => editarPedido(o, doAluno1006, { horas: 1, por: 'Coordenação' }));
    await expect(avisosDoApp(o)).toContainText(/Pedido editado: Aluno 1006 /);
    await expect.poll(async () => Object.keys((await fonte.dia()).fixos).sort()).toEqual(fixos.filter(f => f !== '1006_0_1'));
    expect((await fonte.dia()).pedidos[1006].nb).toBe(1);
    await conferirInvariantes(o, fonte);
    await op.fechar();
  });
}

test('(2) local: o pedido para outra data (qui 12/11, com qua 11/11 aberta) fica nela: a data aberta não muda; aberta a quinta, ele está em Pedidos e entra com "Atualizar a escala"', async ({ page }) => {
  await abrirLocal(page, { estado: mundo({ alunos: 36 }), agenda: pedidosDoDia(14) });
  const fonte = fonteLocal(page);
  await atualizarAEscala(page);
  const quarta = await lerVoos(page);
  await irPara(page, 'age');
  await campoDaAgenda(page, 'data').selectOption(QUINTA);
  await soNoPedido(fonte, () => registrarPedido(page, { aluno: 'Aluno 1030', horario: '10:10', por: 'Coordenação' }), 'registrar_solicitacao');
  await expect(avisosDoApp(page)).toContainText('Pedido registrado para qui 12/11.');
  const agenda = await fonte.pedidos();
  const pedido = agenda.find(p => p.aluno === 1030);
  expect([pedido.data, pedido.aprovada_em ?? null]).toEqual([QUINTA, null]);
  // A quarta (a aberta) fica como estava: a lista dela não tem o pedido, e a escala não mudou
  await expect(linhasDosPedidos(page)).toHaveCount(14);
  await expect(linhaDaLista(page, pedido.id)).toHaveCount(0);
  expect(fotoDosVoos(await lerVoos(page))).toEqual(fotoDosVoos(quarta));
  await conferirInvariantes(page, fonte);

  // A quinta: ele está em Pedidos (sem nada da aprovação) e entra com "Atualizar a escala" (a quinta ainda sem escala
  // gravada: o registro não a cria)
  await diaSeguinte(page);
  await expect(dataAberta(page)).toHaveAttribute('data-data', QUINTA);
  await irPara(page, 'age');
  await expect(linhaDaLista(page, pedido.id)).toContainText('Registrado por Coordenação');
  await semAprovacao(page, pedido.id);
  expect(await fonte.dia(QUINTA), 'nem a quinta gravada').toBeNull();
  await irPara(page, 'proc');
  await expect(situacaoNoProcessamento(page, `p:${pedido.id}`)).toHaveText('Entra com Atualizar a escala');
  await expect(botaoAtualizarAEscala(page)).toBeVisible();
  await comHistorico(fonte, () => atualizarAEscala(page));
  await expect(situacaoNoProcessamento(page, '1030_0_1')).toHaveText(/^Na escala 10:10/);
  await conferirInvariantes(page, fonte, { data: QUINTA });
});
