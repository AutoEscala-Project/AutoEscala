// A disponibilidade de uma aeronave num dia (js/gestao/regras/aeronaves.js), com linhas montadas à mão
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bloqueiosNoDia, contextoDaFrota, podeVoar, situacaoNoRab, utilizacaoNoMes } from '../../../js/gestao/regras/aeronaves.js';

const A = 'a1';
const base = (extra = {}) => ({
  fornecedores: [{ id: 'f1', nome: 'Oficina Alfa' }],
  ordens_de_servico: [], indisponibilidades_da_aeronave: [],
  documentos_da_aeronave: [{ aeronave_id: A, tipo: 'cva', validade: '2027-01-10' }, { aeronave_id: A, tipo: 'ca', validade: '2028-01-01' }],
  consultas_rab: [{ aeronave_id: A, situacao_codigo: 'N' }],
  ...extra
});

test('em dia: pode voar', () => {
  assert.deepEqual(podeVoar(contextoDaFrota(base()), A, '2026-12-16'), { pode: true, motivos: [], bloqueios: [] });
});

test('a ordem de serviço aberta ou prevista bloqueia os dias dela; a concluída e a cancelada não', () => {
  for (const situacao of ['aberta', 'prevista', 'concluida', 'cancelada']) {
    const frota = contextoDaFrota(base({ ordens_de_servico: [{ aeronave_id: A, fornecedor_id: 'f1', de: '2026-12-15', ate: '2026-12-17', situacao, descricao: 'Freios' }] }));
    const bloqueia = situacao === 'aberta' || situacao === 'prevista';
    assert.equal(bloqueiosNoDia(frota, A, '2026-12-17').length, bloqueia ? 1 : 0, situacao);
    assert.equal(bloqueiosNoDia(frota, A, '2026-12-18').length, 0);
  }
  const frota = contextoDaFrota(base({ ordens_de_servico: [{ aeronave_id: A, fornecedor_id: 'f1', de: '2026-12-15', ate: '2026-12-17', situacao: 'aberta', descricao: 'Freios' }] }));
  assert.equal(bloqueiosNoDia(frota, A, '2026-12-15')[0].motivo, 'Em manutenção em Oficina Alfa de 15/12 a 17/12 (ordem de serviço aberta: Freios).');
});

test('o CVA e o CA: valem até o dia da validade; sem o documento, não voa', () => {
  const frota = contextoDaFrota(base());
  assert.equal(bloqueiosNoDia(frota, A, '2027-01-10').length, 0);
  assert.deepEqual(bloqueiosNoDia(frota, A, '2027-01-11').map(b => b.motivo), ['CVA vence em 10/01/2027, antes de 11/01/2027.']);
  const semCa = contextoDaFrota(base({ documentos_da_aeronave: [{ aeronave_id: A, tipo: 'cva', validade: '2027-01-10' }] }));
  assert.deepEqual(bloqueiosNoDia(semCa, A, '2026-12-16').map(b => b.motivo), ['Sem CA registrado.']);
});

test('a indisponibilidade informada, pelo dia em São Paulo', () => {
  const frota = contextoDaFrota(base({ indisponibilidades_da_aeronave: [{ aeronave_id: A, de: '2026-12-16T22:00:00-03:00', ate: '2026-12-17T10:00:00-03:00', motivo: 'Pintura' }] }));
  assert.equal(bloqueiosNoDia(frota, A, '2026-12-15').length, 0);
  assert.deepEqual(bloqueiosNoDia(frota, A, '2026-12-17').map(b => b.motivo), ['Indisponível: Pintura.']);
});

test('a situação no RAB: só o código N é normal; um código desconhecido aparece como código e bloqueia', () => {
  assert.equal(situacaoNoRab('N').normal, true);
  assert.equal(situacaoNoRab('S8').descricao, 'CERTIFICADO DE AERONAVEGABILIDADE (C.A) SUSPENSO');
  assert.deepEqual(situacaoNoRab('R'), { codigo: 'R', descricao: 'sem situação publicada (código “R”)', normal: false });
  const frota = contextoDaFrota(base({ consultas_rab: [{ aeronave_id: A, situacao_codigo: 'S8' }] }));
  assert.deepEqual(bloqueiosNoDia(frota, A, '2026-12-16').map(b => b.regra), ['rab']);
});

test('a utilização no mês: as feitas (calço a calço) e as marcadas; as canceladas e as de outro mês não contam', () => {
  const viagem = (id, situacao, data, minutos) => ({ v: { id, aeronave_id: A, situacao },
    p: { viagem_id: id, partida_prevista: `${data}T10:00:00-03:00`, chegada_prevista: `${data}T11:00:00-03:00`,
      calco_saida: situacao === 'realizado' ? `${data}T10:00:00-03:00` : null,
      calco_chegada: situacao === 'realizado' ? new Date(Date.parse(`${data}T10:00:00-03:00`) + minutos * 6e4).toISOString() : null } });
  const linhas = [viagem('v1', 'realizado', '2026-12-02', 95), viagem('v2', 'realizado', '2026-12-10', 60), viagem('v3', 'cancelado', '2026-12-11', 0),
    viagem('v4', 'confirmado', '2026-12-20', 0), viagem('v5', 'realizado', '2026-11-30', 60)];
  const u = utilizacaoNoMes({ viagens: linhas.map(l => l.v), pernas: linhas.map(l => l.p) }, A, '2026-12-16');
  assert.deepEqual(u, { feitas: 2, minutos: 155, marcadas: 1 });
});
