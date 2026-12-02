// Fumaça (C16): a data que já passou e o domingo, no modo compartilhado. A quarta aprovada, e o relógio (o das páginas e o do
// servidor) anda para a quinta ao meio-dia: aberta a quarta, ela é a mesma, e os pedidos dela não têm "Editar pedido" nem
// "Cancelar pedido" (e o servidor os recusa, chamados direto; não há aprovação de pedidos, Pedro, 30/11), o voo cancelado não tem Sugestões, e o status
// ainda se registra, com a entrada no Histórico. O formulário dos pedidos não oferece o domingo
import { test, expect, irPara, atualizarAEscala, abrirEscala, aprovar, mudarData, dataAberta, appPronto, escolherPedido, acaoDoPedido, linhaDaLista } from '../fixtures.js';
import { lerVoos, linhaDoVoo, mudarStatus, datasDoFormulario } from '../telas/operacao.js';
import { DIA, CONTAS, mundo, pedido, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, comHistorico, conferirInvariantes } from './mundo.js';

test.describe.configure({ timeout: 60_000 });

const QUINTA_AO_MEIO_DIA = '2026-11-12T12:00:00-03:00';
const DOMINGO = '2026-11-15';

test('(C16) a data que já passou: os pedidos dela não se editam nem se cancelam, o voo cancelado não tem Sugestões, e o status ainda se registra; o domingo não é oferecido', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: [...pedidosDoDia(16), pedido(100, 1030, { horario: '12:40' })] });
  // O pedido 1 foi aprovado antes (a aprovação saiu do app, Pedro, 30/11; as colunas ficam no banco)
  Object.assign(servidor.solicitacoes.find(p => p.id === 1), { aprovada_em: '2026-11-10T14:30:00.000Z', aprovada_por: 'Operador de Teste' });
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

  // Pedidos: nenhum tem "Editar pedido" nem "Cancelar pedido" (nem nada da aprovação), e nada é gravado
  await irPara(o, 'age');
  const registro = (await fonte.registro()).length;
  await expect(linhaDaLista(o, 100)).toBeVisible();
  await expect(linhaDaLista(o, 100).locator('[data-act="aprovar-pedido"]')).toHaveCount(0);
  for (const id of [1, 100]) {
    await escolherPedido(o, id);
    await expect(acaoDoPedido(o, 'repetir')).toBeVisible();
    await expect(acaoDoPedido(o, 'editar')).toBeHidden();
    await expect(acaoDoPedido(o, 'cancelar')).toBeHidden();
  }
  expect((await fonte.registro()).slice(registro), 'nada gravado').toEqual([]);
  // E o servidor os recusa mesmo assim, chamados direto (o cliente do app, com a sessão do Operador): a edição e o
  // cancelamento com PT403. (O cancelamento só é recusado no pedido aprovado antes: cancelar_solicitacao, no banco, no modo
  // local e no servidor falso, ainda pede a aprovação para recusar a data que passou; o do pedido 100, nunca aprovado,
  // passaria: um achado no app)
  const errosAntes = operador.erros.length;
  const recusas = await o.evaluate(async () => {
    const { ApiClient } = await import('./js/storage.js');
    const resultado = async chamada => { try { return { aceito: await chamada() ?? null }; } catch (e) { return { codigo: e.code }; } };
    return {
      editar: await resultado(() => ApiClient.editarSolicitacao({ id: 1, missao: 'Voo Local', horario: '10:10', horas: 1, editadoPor: 'Coordenação', recurso: 'C152' })),
      cancelar: await resultado(() => ApiClient.cancelarSolicitacao(1, 'Coordenação'))
    };
  });
  expect(recusas).toEqual({ editar: { codigo: 'PT403' }, cancelar: { codigo: 'PT403' } });
  expect(servidor.solicitacoes.filter(p => [1, 100].includes(p.id)).map(p => [p.id, p.horario, p.editada_em ?? null, p.cancelada_em])).toEqual([[1, '06:30', null, null], [100, '12:40', null, null]]);
  // (as duas recusas são as únicas mensagens novas do navegador: o 403 de cada chamada)
  expect(operador.erros.slice(errosAntes)).toHaveLength(2);
  expect(operador.erros.slice(errosAntes).every(e => /status of 403/.test(e))).toBe(true);
  operador.erros.splice(errosAntes);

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
