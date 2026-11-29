// Fumaça (C10): o Noturno de dois dias cancelado no primeiro dia. Com a quarta aprovada e a quinta já com a volta de BH na
// escala gravada, o Noturno cancelado por meteorologia na quarta avisa que a quinta ainda tem a volta de antes; aberta a
// quinta, a volta sai da escala (o Histórico diz por quê), e o local das 08:20 do aluno, que esperava a volta, voa. As
// invariantes nas duas datas
import { test, expect, atualizarAEscala, abrirEscala, aprovar, diaSeguinte, diaAnterior, dataAberta, situacaoNoProcessamento, abrirHistorico, entradasDoHistorico } from '../fixtures.js';
import { lerVoos, mudarStatus, detalheDoStatus, textoDoConflito, fecharHistorico } from '../telas/operacao.js';
import { DIA, pedido, pedidosDoDia, abrirLocal, fonteLocal, comHistorico, conferirInvariantes } from './mundo.js';

test.describe.configure({ timeout: 60_000 });

const QUINTA = '2026-11-12';

test('(C10) o Noturno cancelado por meteorologia no primeiro dia: a quinta perde a volta de BH (o Histórico diz por quê), e o local das 08:20 do aluno voa', async ({ page }) => {
  const agenda = [
    ...pedidosDoDia(14), pedido(100, 1030, { missao: 'Noturno', recurso: 'C172', horario: '17:30', horas: 4 }),
    pedido(200, 1030, { data: QUINTA, horario: '08:20' }),
    ...pedidosDoDia(10, { primeiroId: 201, primeiroAluno: 1014 }).map(p => ({ ...p, data: QUINTA }))
  ];
  await abrirLocal(page, { agenda });
  const fonte = fonteLocal(page);
  await comHistorico(fonte, () => atualizarAEscala(page));
  await abrirEscala(page);
  await comHistorico(fonte, () => aprovar(page));
  const noturno = (await lerVoos(page)).find(v => v.aluno === 'Aluno 1030');
  expect([noturno.inicio, noturno.tipo]).toEqual(['17:30', 'C172']);

  // A quinta com a volta: o local das 08:20 do aluno não voa (o aluno volta de BH até as 10:10)
  await diaSeguinte(page);
  await expect(dataAberta(page)).toHaveAttribute('data-data', QUINTA);
  await comHistorico(fonte, () => atualizarAEscala(page));
  await abrirEscala(page);
  const comVolta = await lerVoos(page);
  expect(comVolta.some(v => v.aluno === 'Aluno 1030' && /volta de BH/.test(v.missao))).toBe(true);
  expect(comVolta.some(v => v.aluno === 'Aluno 1030' && v.inicio === '08:20')).toBe(false);
  await conferirInvariantes(page, fonte, { data: QUINTA });

  // Na quarta, o Noturno cancelado por meteorologia: o aviso diz que a quinta ainda tem a volta de antes
  await diaAnterior(page);
  await expect(dataAberta(page)).toHaveAttribute('data-data', DIA);
  await abrirEscala(page);
  await comHistorico(fonte, () => mudarStatus(page, 'Aluno 1030', 'Cancelado', { motivo: 'Meteorologia' }), { entradas: 1 });
  await expect(detalheDoStatus(page, 'Aluno 1030')).toHaveText('Meteorologia');
  await expect(textoDoConflito(page)).toContainText('A escala gravada de 12/11 ainda tem a volta do Noturno de antes.');
  await conferirInvariantes(page, fonte);

  // Aberta a quinta: a volta sai, com a entrada no Histórico, e o local das 08:20 do aluno voa
  await diaSeguinte(page);
  await expect(dataAberta(page)).toHaveAttribute('data-data', QUINTA);
  await abrirEscala(page);
  await expect.poll(async () => (await lerVoos(page)).some(v => /volta de BH/.test(v.missao))).toBe(false);
  await abrirHistorico(page);
  await expect(entradasDoHistorico(page, 'Volta do Noturno (o Noturno de ontem mudou)')).toHaveCount(1);
  await expect(entradasDoHistorico(page, 'Volta do Noturno (o Noturno de ontem mudou)')).toContainText('a volta saiu da escala');
  await fecharHistorico(page);
  await expect(situacaoNoProcessamento(page, 'Aluno 1030')).toHaveText(/^Na escala 08:20/);
  await conferirInvariantes(page, fonte, { data: QUINTA });
});
