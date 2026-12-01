// Fumaça (C1): o tempo fecha a tarde na data aprovada (modo compartilhado, num dia de tamanho real com a lista de espera
// das 08:20). Fechados os horários, cada voo da tarde fica em conflito, no lugar, com o porquê; o operador resolve um a um:
// metade vai para um horário da manhã pelas Sugestões, a outra metade é cancelada por Meteorologia e o pedido registrado
// de novo para a quinta. No fim, nenhum conflito; a manhã como estava; os cancelados riscados com o motivo; na quinta, os
// pedidos de novo na escala. As invariantes e os pedidos das duas datas depois de cada passo, e uma entrada no Histórico
// por ação
import { test, expect, irPara, atualizarAEscala, abrirEscala, aprovar, fecharHorarios, intervalosFechados, diaSeguinte, dataAberta, situacaoNoProcessamento, campoDaAgenda } from '../fixtures.js';
import {
  lerVoos, lerAvisos, linhaDoVoo, detalheDoStatus, abrirSugestoesDoConflito, opcoesDasSugestoes, aplicarSugestao, cancelarPelasSugestoes, registrarDeNovo, avisosDoApp
} from '../telas/operacao.js';
import { CONTAS, mundo, pedido, presosAs, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, comHistorico, soNoPedido, conferirInvariantes } from './mundo.js';

test.describe.configure({ timeout: 60_000 });

const QUINTA = '2026-11-12';
const TARDE = { de: 12 * 60 + 40, ate: 17 * 60 + 30 };
const naTarde = v => v.a >= TARDE.de && v.a < TARDE.ate;
const foto = v => `${v.aluno} ${v.inicio} ${v.recurso} ${v.instrutor} ${v.fixo} ${v.status}`;

test('(C1) a tarde fecha por meteorologia na data aprovada: cada voo dela em conflito; metade vai para a manhã pelas Sugestões, metade é cancelada e registrada de novo para a quinta; nenhum conflito no fim', async ({ browser }) => {
  // 20 pedidos do dia (de alunos sem curso: o pedido do aluno do PP é de uma missão do programa) e dez locais às 08:20 (o
  // máximo é 6: quatro esperam; os dez alunos só podem às 08:20, as limitações deles: sem elas, o motor poria os quatro em
  // outro horário)
  const pedidos = [...pedidosDoDia(20, { primeiroAluno: 1006 }), ...Array.from({ length: 10 }, (_, i) => pedido(100 + i, 1030 + i, { horario: '08:20' }))];
  const servidor = servidorDoMundo({ estado: mundo({ alunos: 40, presos: presosAs('08:20', Array.from({ length: 10 }, (_, i) => 1030 + i)) }), solicitacoes: pedidos });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const o = operador.page;
  await comHistorico(fonte, () => atualizarAEscala(o));
  for (const [aluno, lugar] of [[1036, 1], [1037, 2], [1038, 3], [1039, 4]]) await expect(situacaoNoProcessamento(o, `Aluno ${aluno}`)).toHaveText(`Em espera às 08:20 · ${lugar}º`);
  await abrirEscala(o);
  await comHistorico(fonte, () => aprovar(o));
  await conferirInvariantes(o, fonte);
  const aprovada = await lerVoos(o);
  const manha = aprovada.filter(v => !naTarde(v));
  const daTarde = aprovada.filter(naTarde);
  expect(daTarde.length, 'voos à tarde para o tempo fechar').toBeGreaterThanOrEqual(6);

  // O tempo fecha a tarde: nada sai da escala aprovada; cada voo da tarde fica em conflito, com o porquê, uma vez nos avisos
  await comHistorico(fonte, () => fecharHorarios(o, { de: '12:40', ate: '17:30' }), { entradas: 1 });
  await expect(intervalosFechados(o)).toHaveText(['12:40–17:30 · todos os recursos']);
  const fechada = await lerVoos(o);
  expect(fechada.filter(naTarde).map(v => `${v.aluno} ${v.inicio} ${v.conflito}`)).toEqual(daTarde.map(v => `${v.aluno} ${v.inicio} true`));
  const conflitos = (await lerAvisos(o)).filter(a => a.grupo === 'conflitos');
  expect(conflitos.map(a => a.reparo).sort()).toEqual(daTarde.map(v => v.fKey).sort());
  for (const a of conflitos) expect(a.texto).toContain('Conflito na escala aprovada: o horário está fechado nesta data (12:40–17:30).');
  await conferirInvariantes(o, fonte);

  // Metade vai para a manhã: a Sugestão "Passar para as …" de um horário antes das 12:40; o voo fica fixo nele
  const [paraAManha, paraAQuinta] = [daTarde.filter((_, i) => i % 2 === 0), daTarde.filter((_, i) => i % 2 === 1)];
  const cancelados = [], movidos = [];
  for (const v of paraAManha) {
    await abrirSugestoesDoConflito(o, v.fKey);
    const textos = await opcoesDasSugestoes(o).allTextContents();
    const cedo = textos.map(t => t.match(/Passar para as (\d\d):(\d\d), n[oa] [^,]+/)).find(m => m && +m[1] * 60 + +m[2] < TARDE.de);
    if (!cedo) {
      // Sem lugar na manhã para ele: cancelado também, e vai para a quinta
      await comHistorico(fonte, () => cancelarPelasSugestoes(o, { motivo: 'Meteorologia' }), { entradas: 1 });
      cancelados.push(v);
      continue;
    }
    await comHistorico(fonte, () => aplicarSugestao(o, cedo[0]), { entradas: 1 });
    const movido = (await lerVoos(o)).find(x => x.fKey === v.fKey);
    expect([movido.a < TARDE.de, movido.conflito, movido.fixo], `${v.aluno} na manhã, fixo, sem conflito`).toEqual([true, false, true]);
    movidos.push(movido);
    await conferirInvariantes(o, fonte, { pedidos: false });
  }
  expect(movidos.length, 'algum voo da tarde coube na manhã').toBeGreaterThan(0);
  // A outra metade: cancelada por Meteorologia (o operador marca; o fechamento não diz o motivo)
  for (const v of paraAQuinta) {
    await abrirSugestoesDoConflito(o, v.fKey);
    await comHistorico(fonte, () => cancelarPelasSugestoes(o, { motivo: 'Meteorologia' }), { entradas: 1 });
    cancelados.push(v);
  }
  for (const v of cancelados) {
    await expect(linhaDoVoo(o, v.aluno)).toHaveClass(/\bst-Cancelado\b/);
    await expect(detalheDoStatus(o, v.aluno)).toHaveText('Meteorologia');
  }
  // Nenhum conflito; a manhã como estava (o pino, o avião, o INVA)
  expect((await lerAvisos(o)).filter(a => a.grupo === 'conflitos')).toEqual([]);
  const depois = await lerVoos(o);
  for (const v of manha) expect(foto(depois.find(x => x.fKey === v.fKey)), `${v.aluno} da manhã não muda`).toBe(foto(v));
  await conferirInvariantes(o, fonte);

  // Os cancelados registrados de novo para a quinta ("Registrar de novo…" e "Registrar pedido")
  await irPara(o, 'age');
  await campoDaAgenda(o, 'por').fill('Coordenação');
  for (const v of cancelados) {
    const id = servidor.solicitacoes.find(p => p.aluno_nome === v.aluno && p.data !== QUINTA && !p.cancelada_em).id;
    // (a quinta ainda não tem escala gravada: só o pedido é gravado, sem o dia e sem o Histórico)
    await soNoPedido(fonte, () => registrarDeNovo(o, id, QUINTA), 'registrar_solicitacao', { paginas: [o] });
    await expect(avisosDoApp(o)).toContainText('Pedido registrado para qui 12/11');
  }
  expect(servidor.solicitacoes.filter(p => p.data === QUINTA).map(p => p.aluno_nome).sort()).toEqual(cancelados.map(v => v.aluno).sort());
  // A quarta não mudou com isso
  expect((await lerVoos(o)).map(foto)).toEqual(depois.map(foto));

  // Na quinta: os pedidos entram na escala ("Atualizar a escala": a data ainda não tem escala gravada)
  await diaSeguinte(o);
  await expect(dataAberta(o)).toHaveAttribute('data-data', QUINTA);
  await comHistorico(fonte, () => atualizarAEscala(o));
  for (const v of cancelados) await expect(situacaoNoProcessamento(o, v.aluno)).toHaveText(/^Na escala /);
  await conferirInvariantes(o, fonte, { data: QUINTA });
  await fecharContas(operador);
});
