// Fumaça (3): os cancelamentos num dia de tamanho real, nos dois modos. Doze Voos Locais pedidos às 08:20 (o máximo é 6
// no mesmo horário) por alunos que só podem nesse horário (as limitações deles: sem elas, o motor poria os outros em outro
// horário, Pedro, 30/11): os seis últimos esperam, na ordem do registro (N14, U3). Cancelar o pedido antes e depois de
// aprovar a data e cancelar o voo pelo status (Cancelado, com o motivo) dão o lugar ao 1º da lista de espera: fora da
// escala aprovada, sozinhos; na aprovada, o pedido cancelado também, e o voo cancelado pelas Sugestões ("Dar a vaga", com
// três ainda esperando: a vaga é do 1º, e a lista anda: o 2º passa a 1º, o 3º a 2º). Depois de "Dar a vaga", os números
// da lista de espera andam também recarregada a página e na próxima vaga
import {
  test, expect, irPara, abrirEscala, appPronto, escolherPedido, campoDaAgenda, confirmar, atualizarAEscala, situacaoNoProcessamento, aprovar, refazer, abrirHistorico, entradasDoHistorico
} from '../fixtures.js';
import { avisosDoApp, lerVoos, linhaDoVoo, mudarStatus, detalheDoStatus, abrirSugestoes, vagaDaListaDeEspera, darAVaga } from '../telas/operacao.js';
import { MODOS, mundo, pedido, presosAs, pedidosDoDia, abrirOperador, idDoPedido, comHistorico, conferirInvariantes, conferirPinosDaAprovacao } from './mundo.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

// Os pedidos: 14 do dia em outros horários (Aluno 1000 a 1013) e os doze locais das 08:20 (Aluno 1020 a 1031, registrados
// nesta ordem)
const PEDIDOS = [...pedidosDoDia(14), ...Array.from({ length: 12 }, (_, i) => pedido(100 + i, 1020 + i, { horario: '08:20' }))];
// Os alunos dos locais das 08:20 só podem nesse horário
const PRESOS = presosAs('08:20', Array.from({ length: 12 }, (_, i) => 1020 + i));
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
    const op = await abrirOperador({ modo, browser, page, estado: mundo({ alunos: 36, presos: PRESOS }), pedidos: PEDIDOS });
    const { o, fonte } = op;
    await atualizarAEscala(o);
    for (const [id, lugar] of [[1026, 1], [1027, 2], [1028, 3], [1029, 4], [1030, 5], [1031, 6]]) await expect(situacao(o, id)).toHaveText(`Em espera às 08:20 · ${lugar}º`);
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
    await conferirPinosDaAprovacao(o, fonte);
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

    // Depois de aprovar: o voo cancelado pelo status não chama o motor; as Sugestões dão a vaga ao 1º da lista (Aluno 1029,
    // com Aluno 1030 e 1031 esperando atrás dele), e os outros dois andam um lugar
    await comHistorico(fonte, () => mudarStatus(o, 'Aluno 1023', 'Cancelado', { motivo: 'Meteorologia' }));
    await expect(linhaDoVoo(o, 'Aluno 1023')).toHaveClass(/\bst-Cancelado\b/);
    expect(await locaisDas0820(o)).not.toContain('Aluno 1029');
    await abrirSugestoes(o, 'Aluno 1023');
    await expect(vagaDaListaDeEspera(o)).toContainText('Dar a vaga a Aluno 1029 (1º da lista de espera das 08:20)');
    await comHistorico(fonte, () => darAVaga(o));
    expect(await locaisDas0820(o)).toContain('Aluno 1029');
    await expect(linhaDoVoo(o, 'Aluno 1029').locator('.fixo')).toHaveCount(1);
    // Os outros dois continuam esperando, na ordem do registro, um lugar à frente
    await irPara(o, 'proc');
    await expect(situacao(o, 1030), 'o 2º passa a 1º').toHaveText('Em espera às 08:20 · 1º');
    await expect(situacao(o, 1031)).toHaveText('Em espera às 08:20 · 2º');
    await conferirInvariantes(o, fonte);
    await abrirHistorico(o);
    await expect(entradasDoHistorico(o, 'Vaga do voo cancelado de Aluno 1023')).toHaveCount(1);
    await op.fechar();
  });
}

// "Dar a vaga" na data aprovada: o motor não roda de novo, e a escala conferida sem ele (js/conferencia.js) refaz a lista de
// espera do horário na ordem da fila, como o motor a numera: quem era o 2º passa a 1º no Processamento, também recarregada a
// página, e a próxima vaga é dele
test('(3) local: depois de "Dar a vaga" na data aprovada, a lista de espera do horário anda: quem era o 2º passa a 1º, também recarregada a página e na próxima vaga', async ({ browser, page }) => {
  const pedidos = [...pedidosDoDia(14), ...Array.from({ length: 9 }, (_, i) => pedido(100 + i, 1020 + i, { horario: '08:20' }))];
  const op = await abrirOperador({ modo: 'local', browser, page, estado: mundo({ alunos: 36, presos: PRESOS }), pedidos });
  const { o, fonte } = op;
  await atualizarAEscala(o);
  await abrirEscala(o);
  await comHistorico(fonte, () => aprovar(o));
  await comHistorico(fonte, () => mudarStatus(o, 'Aluno 1020', 'Cancelado', { motivo: 'Meteorologia' }));
  await abrirSugestoes(o, 'Aluno 1020');
  await expect(vagaDaListaDeEspera(o)).toContainText('Dar a vaga a Aluno 1026 (1º da lista de espera das 08:20)');
  await comHistorico(fonte, () => darAVaga(o));
  const esperando = async () => {
    await irPara(o, 'proc');
    await expect(situacao(o, 1026)).toHaveText(/^Na escala 08:20/);
    await expect(situacao(o, 1027), 'o 2º passa a 1º').toHaveText('Em espera às 08:20 · 1º');
    await expect(situacao(o, 1028)).toHaveText('Em espera às 08:20 · 2º');
  };
  await esperando();
  await o.reload();
  await appPronto(o);
  await esperando();
  await conferirInvariantes(o, fonte);
  // A próxima vaga: o voo de quem recebeu a primeira, cancelado, vai para o 1º de agora
  await abrirEscala(o);
  await comHistorico(fonte, () => mudarStatus(o, 'Aluno 1026', 'Cancelado', { motivo: 'Meteorologia' }));
  await abrirSugestoes(o, 'Aluno 1026');
  await expect(vagaDaListaDeEspera(o)).toContainText('Dar a vaga a Aluno 1027 (1º da lista de espera das 08:20)');
  await op.fechar();
});
