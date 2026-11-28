// Fumaça (C16): a data que já passou e o domingo, no modo compartilhado. A quarta aprovada, e o relógio (o das páginas e o do
// servidor) anda para a quinta ao meio-dia: aberta a quarta, ela é a mesma, e os pedidos dela não têm "Aprovar", "Retirar
// aprovação" nem "Cancelar pedido" (o servidor os recusaria), o voo cancelado não tem Sugestões, e o status ainda se registra, com a entrada no
// Histórico. O formulário dos pedidos não oferece o domingo
import { test, expect, irPara, atualizarAEscala, abrirEscala, aprovar, mudarData, dataAberta, appPronto, escolherPedido, acaoDoPedido, aprovarNaLinha, linhaDaLista } from '../fixtures.js';
import { lerVoos, linhaDoVoo, mudarStatus, datasDoFormulario } from '../telas/operacao.js';
import { DIA, CONTAS, mundo, pedido, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, comHistorico, conferirInvariantes } from './mundo.js';

test.describe.configure({ timeout: 60_000 });

const QUINTA_AO_MEIO_DIA = '2026-11-12T12:00:00-03:00';
const DOMINGO = '2026-11-15';

test('(C16) a data que já passou: os pedidos dela não se aprovam, retiram ou cancelam, o voo cancelado não tem Sugestões, e o status ainda se registra; o domingo não é oferecido', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: [...pedidosDoDia(16), pedido(100, 1030, { horario: '12:40', aprovado: false })] });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const o = operador.page;
  await comHistorico(fonte, () => atualizarAEscala(o));
  await abrirEscala(o);
  await comHistorico(fonte, () => aprovar(o));
  const aprovada = await lerVoos(o);

  // O dia seguinte: a quarta já passou
  await operador.context.clock.setFixedTime(new Date(QUINTA_AO_MEIO_DIA));
  servidor.acertarRelogio(QUINTA_AO_MEIO_DIA);
  await o.reload();
  await appPronto(o);
  await mudarData(o, DIA);
  await expect(dataAberta(o)).toHaveAttribute('data-data', DIA);
  await abrirEscala(o);
  expect((await lerVoos(o)).map(v => `${v.aluno} ${v.inicio} ${v.recurso}`)).toEqual(aprovada.map(v => `${v.aluno} ${v.inicio} ${v.recurso}`));

  // Pedidos: o que aguarda não tem "Aprovar"; o aprovado não tem "Retirar aprovação" nem "Cancelar pedido" (o servidor os
  // recusaria: PT403), e nada é gravado
  await irPara(o, 'age');
  const registro = (await fonte.registro()).length;
  await expect(linhaDaLista(o, 100)).toBeVisible();
  await expect(aprovarNaLinha(o, 100)).toHaveCount(0);
  await escolherPedido(o, 1);
  await expect(acaoDoPedido(o, 'repetir')).toBeVisible();
  await expect(acaoDoPedido(o, 'retirar')).toBeHidden();
  await expect(acaoDoPedido(o, 'cancelar')).toBeHidden();
  const pedido1 = servidor.solicitacoes.find(p => p.id === 1);
  expect([Boolean(pedido1.aprovada_em), pedido1.cancelada_em]).toEqual([true, null]);
  expect((await fonte.registro()).slice(registro), 'nada gravado').toEqual([]);

  // O status ainda se registra (o voo pousou; outro foi cancelado), com a entrada no Histórico; o cancelado não tem Sugestões
  await abrirEscala(o);
  await comHistorico(fonte, () => mudarStatus(o, aprovada[0].aluno, 'Pousou'), { entradas: 1 });
  await comHistorico(fonte, () => mudarStatus(o, aprovada[1].aluno, 'Cancelado', { motivo: 'Meteorologia' }), { entradas: 1 });
  await expect(linhaDoVoo(o, aprovada[1].aluno)).toHaveClass(/\bst-Cancelado\b/);
  await expect(linhaDoVoo(o, aprovada[1].aluno).getByRole('button', { name: 'Sugestões' })).toHaveCount(0);
  await conferirInvariantes(o, fonte);

  // O domingo não é oferecido no formulário (nem a quarta, que passou)
  await irPara(o, 'age');
  const datas = await datasDoFormulario(o);
  expect(datas).not.toContain(DOMINGO);
  expect(datas.every(d => d >= '2026-11-12')).toBe(true);
  await fecharContas(operador);
});
