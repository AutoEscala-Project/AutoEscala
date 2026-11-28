// Fumaça (3): os cancelamentos num dia de tamanho real, nos dois modos. Dez Voos Locais pedidos às 08:20 (o máximo é 6
// no mesmo horário): os quatro últimos esperam, na ordem do registro (N14, U3). Cancelar o pedido antes e depois de
// aprovar a data e cancelar o voo pelo status (Cancelado, com o motivo) dão o lugar ao 1º da lista de espera: fora da
// escala aprovada, sozinhos; na aprovada, o pedido cancelado também, e o voo cancelado pelas Sugestões ("Dar a vaga")
import {
  test, expect, irPara, escolherPedido, campoDaAgenda, confirmar, atualizarAEscala, situacaoNoProcessamento, aprovar, refazer, abrirHistorico, entradasDoHistorico
} from '../fixtures.js';
import { avisosDoApp, lerVoos, linhaDoVoo, mudarStatus, detalheDoStatus, abrirSugestoes, vagaDaListaDeEspera, darAVaga } from '../telas/operacao.js';
import { MODOS, mundo, pedido, pedidosDoDia, abrirOperador, idDoPedido, comHistorico, conferirInvariantes } from './mundo.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

// Os pedidos: 14 do dia em outros horários (Aluno 1000 a 1013) e os dez locais das 08:20 (Aluno 1020 a 1029, registrados
// nesta ordem)
const PEDIDOS = [...pedidosDoDia(14), ...Array.from({ length: 10 }, (_, i) => pedido(100 + i, 1020 + i, { horario: '08:20' }))];
const situacao = (o, id) => situacaoNoProcessamento(o, `Aluno ${id}`);
// Os locais das 08:20 que ocupam lugar (os cancelados não): nunca mais que seis
async function locaisDas0820(o) {
  const voos = (await lerVoos(o)).filter(v => v.inicio === '08:20' && /^Voo Local/.test(v.missao) && !v.cancelado);
  expect(voos.length, 'no máximo seis voos locais no mesmo horário').toBeLessThanOrEqual(6);
  return new Set(voos.map(v => v.aluno));
}
async function cancelarPedido(op, alunoId) {
  const { o } = op;
  await irPara(o, 'age');
  // Quem cancela é o "Por" do formulário (aberto só sem um pedido escolhido; o valor fica)
  if (await campoDaAgenda(o, 'por').isVisible()) await campoDaAgenda(o, 'por').fill('Coordenação');
  await escolherPedido(o, await idDoPedido(op, alunoId));
  await comHistorico(op.fonte, () => confirmar(o, '#det-age-cancelar'));
  await expect(avisosDoApp(o)).toContainText(`Pedido cancelado. Aluno ${alunoId} saiu da escala.`);
}

for (const modo of MODOS) {
  test(`(3) ${modo}: cancelar pedidos e voos antes e depois de aprovar a data; o 1º da lista de espera recebe o lugar`, async ({ browser, page }) => {
    const op = await abrirOperador({ modo, browser, page, estado: mundo({ alunos: 36 }), pedidos: PEDIDOS });
    const { o, fonte } = op;
    await atualizarAEscala(o);
    for (const [id, lugar] of [[1026, 1], [1027, 2], [1028, 3], [1029, 4]]) await expect(situacao(o, id)).toHaveText(`Em espera às 08:20 · ${lugar}º`);
    expect([...await locaisDas0820(o)].sort()).toEqual(['Aluno 1020', 'Aluno 1021', 'Aluno 1022', 'Aluno 1023', 'Aluno 1024', 'Aluno 1025']);
    await conferirInvariantes(o, fonte);

    // Antes de aprovar: o pedido cancelado sai, e o 1º da lista de espera (Aluno 1026) entra às 08:20
    await cancelarPedido(op, 1020);
    await irPara(o, 'proc');
    await expect(situacao(o, 1026)).toHaveText(/^Na escala 08:20/);
    await expect(situacao(o, 1027)).toHaveText('Em espera às 08:20 · 1º');
    expect(await locaisDas0820(o)).not.toContain('Aluno 1020');
    await conferirInvariantes(o, fonte);

    // Antes de aprovar: o voo cancelado pelo status (meteorologia) fica riscado, sem ocupar nada; refeita a escala, o 1º da
    // lista (Aluno 1027) entra
    await comHistorico(fonte, async () => {
      await mudarStatus(o, 'Aluno 1021', 'Cancelado', { motivo: 'Meteorologia' });
      await refazer(o);
    });
    await expect(linhaDoVoo(o, 'Aluno 1021')).toHaveClass(/\bst-Cancelado\b/);
    await expect(detalheDoStatus(o, 'Aluno 1021')).toHaveText('Meteorologia');
    expect(await locaisDas0820(o)).toContain('Aluno 1027');
    await conferirInvariantes(o, fonte);

    // A data aprovada: todos os voos fixos
    await comHistorico(fonte, () => aprovar(o));
    await conferirInvariantes(o, fonte);
    const antes = await lerVoos(o);

    // Depois de aprovar: o pedido cancelado sai, e o 1º da lista (Aluno 1028) entra às 08:20; nenhum outro voo muda
    await cancelarPedido(op, 1022);
    await irPara(o, 'proc');
    await expect(situacao(o, 1028)).toHaveText(/^Na escala 08:20/);
    await expect(situacao(o, 1029)).toHaveText('Em espera às 08:20 · 1º');
    const depois = await lerVoos(o);
    for (const v of antes.filter(x => !['Aluno 1022', 'Aluno 1028'].includes(x.aluno))) {
      expect(depois.find(x => x.aluno === v.aluno && x.inicio === v.inicio && x.recurso === v.recurso), `${v.aluno} não muda`).toBeTruthy();
    }
    await conferirInvariantes(o, fonte);

    // Depois de aprovar: o voo cancelado pelo status não chama o motor; as Sugestões dão a vaga ao 1º da lista (Aluno 1029)
    await comHistorico(fonte, () => mudarStatus(o, 'Aluno 1023', 'Cancelado', { motivo: 'Meteorologia' }));
    await expect(linhaDoVoo(o, 'Aluno 1023')).toHaveClass(/\bst-Cancelado\b/);
    expect(await locaisDas0820(o)).not.toContain('Aluno 1029');
    await abrirSugestoes(o, 'Aluno 1023');
    await expect(vagaDaListaDeEspera(o)).toContainText('Dar a vaga a Aluno 1029 (1º da lista de espera das 08:20)');
    await comHistorico(fonte, () => darAVaga(o));
    expect(await locaisDas0820(o)).toContain('Aluno 1029');
    await expect(linhaDoVoo(o, 'Aluno 1029').locator('.fixo')).toHaveCount(1);
    await conferirInvariantes(o, fonte);
    await abrirHistorico(o);
    await expect(entradasDoHistorico(o, 'Vaga do voo cancelado de Aluno 1023')).toHaveCount(1);
    await op.fechar();
  });
}

