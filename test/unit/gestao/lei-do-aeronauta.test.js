// As regras da Lei do Aeronauta (js/gestao/regras/lei-do-aeronauta.js), com os números da lei, numa organização pequena
// montada aqui: um piloto, aeronaves de cada propulsão e viagens de um dia
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { LEI, avaliarPiloto, contextoDaLei, folgasDoMes, horasDoPiloto, repousoDepoisDe } from '../../../js/gestao/regras/lei-do-aeronauta.js';
import { LIMITES_DA_LEI } from '../../../js/limites.js';
import { REFERENCIAS } from '../../../js/gestao/referencias.js';
import { instante, somarDias } from '../../../js/gestao/datas.js';

const HOJE = '2026-12-16';
const AERONAVES = [
  { id: 'jato', modelo: 'phenom-100ev', matricula: 'PS-ZZA', tripulacao_minima: 2 },
  { id: 'turbo', modelo: 'king-air-250', matricula: 'PS-ZZB', tripulacao_minima: 2 },
  { id: 'pistao', modelo: 'baron-g58', matricula: 'PS-ZZC', tripulacao_minima: 1 }
];
const HABILITACOES = ['tipo_e50p', 'tipo_be20', 'mlte', 'ifr'];

// viagens: [aeronave, data, partida 'HH:MM', chegada 'HH:MM', comigo?]; partida pode ser a lista das pernas
// ([['08:00', '10:00'], ['17:00', '19:00']]), e aí a chegada fica de fora
function montar({ viagens = [], ausencias = [], cma = '2027-06-30', habilitacoes = HABILITACOES } = {}) {
  const minuto = h => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
  const tabelas = {
    aeronaves: AERONAVES, pilotos: [{ id: 'p', nome: 'Piloto' }],
    viagens: viagens.map(([aeronave, data], i) => ({ id: `v${i}`, aeronave_id: aeronave, situacao: data < HOJE ? 'realizado' : 'confirmado', dia: data })),
    pernas: viagens.flatMap(([, data, partida, chegada], i) => (Array.isArray(partida) ? partida : [[partida, chegada]]).map(([de, ate], ordem) => ({
      viagem_id: `v${i}`, ordem: ordem + 1, partida_prevista: instante(data, minuto(de)), chegada_prevista: instante(data, minuto(ate)),
      calco_saida: null, calco_chegada: null }))),
    tripulantes: viagens.flatMap((v, i) => ((Array.isArray(v[2]) ? v[3] : v[4]) ?? true ? [{ viagem_id: `v${i}`, piloto_id: 'p', funcao: 'comandante' }] : [])),
    habilitacoes_do_piloto: habilitacoes.map(h => ({ piloto_id: 'p', habilitacao: h, validade: '2027-12-31' })),
    habilitacoes_exigidas_da_aeronave: [],
    documentos_do_piloto: cma ? [{ piloto_id: 'p', tipo: 'cma', validade: cma }] : [],
    ausencias_do_piloto: ausencias.map(([de, ate, motivo]) => ({ piloto_id: 'p', de, ate, motivo }))
  };
  return contextoDaLei(tabelas, REFERENCIAS, HOJE);
}
// A última viagem da lista, sem o piloto, avaliada para ele
const avaliarAUltima = opcoes => {
  const ctx = montar(opcoes);
  return avaliarPiloto(ctx, 'p', `v${opcoes.viagens.length - 1}`);
};

describe('os números da lei', () => {
  test('os valores que a escola também usa são os de js/limites.js', () => {
    assert.equal(LEI.apresentacao, LIMITES_DA_LEI.apresentacaoMin);
    assert.equal(LEI.liberacao, LIMITES_DA_LEI.encerramentoMin);
    assert.equal(LEI.jornada, LIMITES_DA_LEI.jornadaMin);
    assert.equal(LEI.vooPorJornada, LIMITES_DA_LEI.vooPorJornadaMin);
    assert.equal(repousoDepoisDe(LIMITES_DA_LEI.jornadaMin), LIMITES_DA_LEI.repousoMin);
  });

  test('as horas por propulsão (art. 33, I a IV) e o repouso (art. 48)', () => {
    assert.deepEqual(Object.fromEntries(Object.entries(LEI.horas).map(([p, h]) => [p, [h.mes, h.ano]])),
      { jato: [80, 800], turbo_helice: [85, 850], convencional: [100, 960], helicoptero: [90, 930] });
    assert.deepEqual([repousoDepoisDe(12 * 60), repousoDepoisDe(12 * 60 + 1), repousoDepoisDe(15 * 60), repousoDepoisDe(15 * 60 + 1)], [720, 960, 960, 1440]);
  });
});

describe('a primeira regra que a escala quebraria', () => {
  test('apto: habilitado, em dia, descansado, sem passar de nada', () => {
    assert.deepEqual(avaliarAUltima({ viagens: [['jato', '2026-12-18', '08:00', '10:00', false]] }), { apto: true, regra: null, motivo: null });
  });

  test('a habilitação que falta, e o CMA que vence antes da viagem', () => {
    assert.match(avaliarAUltima({ viagens: [['jato', '2026-12-18', '08:00', '10:00', false]], habilitacoes: ['mlte', 'ifr'] }).motivo, /^Sem a habilitação Tipo Phenom 100\.$/);
    assert.equal(avaliarAUltima({ viagens: [['jato', '2026-12-18', '08:00', '10:00', false]], cma: '2026-12-17' }).motivo, 'CMA vence em 17/12/2026, antes da viagem de 18/12/2026.');
    assert.equal(avaliarAUltima({ viagens: [['jato', '2026-12-18', '08:00', '10:00', false]], cma: '2026-12-01' }).motivo, 'CMA vencido desde 01/12/2026.');
  });

  test('a folga e as férias', () => {
    assert.equal(avaliarAUltima({ viagens: [['jato', '2026-12-18', '08:00', '10:00', false]], ausencias: [['2026-12-18', '2026-12-18', 'folga']] }).motivo, 'De folga em 18/12.');
    assert.equal(avaliarAUltima({ viagens: [['jato', '2026-12-18', '08:00', '10:00', false]], ausencias: [['2026-12-14', '2026-12-27', 'ferias']] }).motivo, 'De férias até 27/12.');
  });

  test('a jornada de 11 h (art. 37, I), com a apresentação e a liberação, e o voo de 9h30 por jornada (art. 32, I)', () => {
    // Ida 08:00–10:00 e volta até 18:00: jornada de 07:30 às 18:30, 11h00, cabe; até 18:05, 11h05, não
    assert.equal(avaliarAUltima({ viagens: [['jato', '2026-12-18', [['08:00', '10:00'], ['16:00', '18:00']], false]] }).apto, true);
    const longa = avaliarAUltima({ viagens: [['jato', '2026-12-18', [['08:00', '10:00'], ['16:05', '18:05']], false]] });
    assert.equal(longa.regra, 'jornada');
    assert.equal(longa.motivo, 'A jornada da viagem é de 11h05 e passa das 11 h (art. 37, I).');
    // 9h30 de voo cabe; 9h35, não
    assert.equal(avaliarAUltima({ viagens: [['jato', '2026-12-18', '08:00', '17:30', false]] }).apto, true);
    assert.equal(avaliarAUltima({ viagens: [['jato', '2026-12-18', '08:00', '17:35', false]] }).motivo, 'A viagem tem 9h35 de voo e passa das 9h30 por jornada (art. 32, I).');
  });

  test('o repouso de 12 h depois da jornada da véspera (art. 48), contado da liberação à apresentação', () => {
    // Liberação às 23:00 (chegada 22:30); apresentação às 06:30 (partida 07:00): 7h30
    const curto = avaliarAUltima({ viagens: [['jato', '2026-12-17', '18:00', '22:30'], ['jato', '2026-12-18', '07:00', '09:00', false]] });
    assert.equal(curto.regra, 'repouso');
    assert.equal(curto.motivo, 'Repouso de 7h30 desde a liberação às 23:00 de 17/12; a lei pede 12 h (art. 48).');
    // Exatamente 12 h: liberação 23:00, apresentação 11:00
    assert.equal(avaliarAUltima({ viagens: [['jato', '2026-12-17', '18:00', '22:30'], ['jato', '2026-12-18', '11:30', '13:00', false]] }).apto, true);
    // A viagem nova tiraria o repouso da que vem depois
    const depois = avaliarAUltima({ viagens: [['jato', '2026-12-19', '07:00', '09:00'], ['jato', '2026-12-18', '16:00', '21:00', false]] });
    // Liberação às 21:30, apresentação às 06:30 do dia seguinte: 9h00
    assert.equal(depois.motivo, 'Ficaria com 9h00 de repouso antes da viagem de 19/12; a lei pede 12 h (art. 48).');
  });

  test('a outra viagem no mesmo dia', () => {
    assert.equal(avaliarAUltima({ viagens: [['turbo', '2026-12-18', '06:00', '07:00'], ['jato', '2026-12-18', '15:00', '16:00', false]] }).regra, 'sobreposicao');
  });

  test('as horas do mês: o limite menor quando voou jato e turbo-hélice (art. 33, § 1º)', () => {
    // 79 h de turbo-hélice no mês (9h00 de voo em 8 dias, depois 7 h) e uma viagem de jato de 2 h: 81 h
    const dias = Array.from({ length: 8 }, (_, i) => ['turbo', somarDias('2026-12-01', i * 2), '07:00', '16:00']);
    const viagens = [...dias, ['turbo', '2026-12-19', '07:00', '14:00'], ['jato', '2026-12-21', '08:00', '10:00', false]];
    const r = avaliarAUltima({ viagens });
    assert.equal(r.regra, 'horas');
    assert.equal(r.motivo, 'Ultrapassaria 80 h no mês (voou jato e turbo-hélice: vale o limite menor, art. 33, § 1º).');
    // Só turbo-hélice: 81 h cabe nas 85
    const soTurbo = avaliarAUltima({ viagens: [...dias, ['turbo', '2026-12-19', '07:00', '14:00'], ['turbo', '2026-12-21', '08:00', '10:00', false]] });
    assert.equal(soTurbo.apto, true);
    const ctx = montar({ viagens: [...dias, ['jato', '2026-12-19', '07:00', '09:00']] });
    assert.deepEqual(horasDoPiloto(ctx, 'p', '2026-12-20').mes.texto, { valor: '80 h no mês', regra: 'voou jato e turbo-hélice: vale o limite menor, art. 33, § 1º' });
    assert.deepEqual(horasDoPiloto(montar({ viagens: dias }), 'p', '2026-12-20').mes.texto, { valor: '85 h no mês', regra: 'turbo-hélice, art. 33, II' });
  });

  test('as folgas do mês: 8 dias sem jornada e um sábado e domingo seguidos (art. 52)', () => {
    // Dezembro de 2026: sábados 5, 12, 19 e 26. Voa nos sábados 5, 12 e 26: o de 19 é o último livre
    const sabados = ['2026-12-05', '2026-12-12', '2026-12-26'].map(d => ['pistao', d, '08:00', '10:00']);
    const r = avaliarAUltima({ viagens: [...sabados, ['pistao', '2026-12-19', '08:00', '10:00', false]] });
    assert.equal(r.motivo, 'Perderia o último sábado e domingo de folga possível do mês (art. 52).');
    // No domingo, também
    assert.equal(avaliarAUltima({ viagens: [...sabados, ['pistao', '2026-12-20', '08:00', '10:00', false]] }).regra, 'folgas');
    // Com o sábado de 26 livre, pode
    assert.equal(avaliarAUltima({ viagens: [...sabados.slice(0, 2), ['pistao', '2026-12-19', '08:00', '10:00', false]] }).apto, true);
    // 24 dias com jornada em dezembro: sobram 7
    const muitos = Array.from({ length: 23 }, (_, i) => ['pistao', somarDias('2026-12-01', i), '08:00', '09:00']);
    const r2 = avaliarAUltima({ viagens: [...muitos, ['pistao', '2026-12-31', '08:00', '09:00', false]] });
    assert.equal(r2.regra, 'folgas');
    assert.match(r2.motivo, /Ficaria com 7 dias sem jornada em 12\/2026; a lei pede 8 folgas no mês \(art\. 52\)\./);
    const folgas = folgasDoMes(montar({ viagens: sabados }), 'p', '2026-12');
    assert.deepEqual(folgas.fimDeSemana, ['2026-12-19']);
    assert.equal(folgas.livres, 28);
  });
});
