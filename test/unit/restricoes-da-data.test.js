// As restrições do operador na data (H, js/restricoes-da-data.js): o que ela pôs à mão, por tipo, com o que cada uma permite
// soltar. Sai do estado e da escala, sem campo guardado. Puro
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { restricoesDoOperador } from '../../js/restricoes-da-data.js';
import { normalizarFechamentos } from '../../js/fechamentos.js';
import { aluno, cenario, instrutor, missaoExtra } from '../helpers/montar.js';

const voo = (stuId, mid = 0, extra = {}) => ({ fKey: `${stuId}_${mid}_1`, stuId, mid, s: `Aluno ${stuId}`, mis: 'Voo Local', a: 500, b: 560, r: 'PP-LJV', insId: 1, ins: 'Instrutor 01', ...extra });
const pino = (extra = {}) => ({ a: 500, b: 560, r: 'PP-LJV', insId: 1, ...extra });
const estado = (stu, extra = {}) => ({ ...cenario({ ins: [instrutor(1, 9), instrutor(2, 9)], stu }), fixos: {}, fStatus: {}, importadas: [], fechamentos: [], aprovacao: null, ...extra });
const ler = (e, out = [], opcoes) => restricoesDoOperador(e, { out }, opcoes);
const APROVADA = { em: '2026-11-10T12:00:00Z', por: '' };
const [FECHADO] = normalizarFechamentos([{ de: 760, ate: 1050, categorias: [] }]);

describe('restricoesDoOperador', () => {
  it('sem nada posto à mão: tudo vazio, e a conta é 0', () => {
    assert.deepEqual(ler(estado([aluno(1000)]), [voo(1000)]), { fechamentos: [], agendados: [], escolhidos: [], prioridades: [], tirados: [], peloStatus: 0, pelaAprovacao: 0, doOperador: 0 });
    assert.equal(restricoesDoOperador(estado([aluno(1000)]), null).doOperador, 0, 'sem escala');
  });

  it('o voo agendado: o lugar dele e se pode ser solto', () => {
    const r = ler(estado([aluno(1000)], { fixos: { '1000_0_1': pino({ agendado: true }) } }), [voo(1000, 0, { agendado: true })]);
    assert.deepEqual(r.agendados, [{ fKey: '1000_0_1', stuId: 1000, mid: 0, nome: 'Aluno 1000', mis: 'Voo Local', a: 500, b: 560, r: 'PP-LJV', ins: 'Instrutor 01', turma: false, conflito: false, solta: true, travado: null }]);
    assert.equal(r.doOperador, 1);
  });

  it('"Soltar" nunca: em conflito, na escala aprovada, com um status que fixa, no Noturno, nem fora da escala', () => {
    const solta = (extra = {}, p = {}, o = {}) => ler(estado([aluno(1000)], { fixos: { '1000_0_1': pino({ agendado: true, ...p }) }, ...extra }), [voo(1000, 0, o)]).agendados[0].solta;
    assert.equal(solta(), true);
    assert.equal(solta({}, {}, { conflito: ['o instrutor não está disponível'] }), false, 'em conflito: pelas Sugestões');
    assert.equal(solta({ aprovacao: APROVADA }), false, 'aprovada (d34)');
    for (const s of ['Em Voo', 'Atrasado', 'Pousou', 'Cancelado']) assert.equal(solta({ fStatus: { '1000_0_1': s } }), false, s);
    for (const s of ['Pendente', 'Confirmado']) assert.equal(solta({ fStatus: { '1000_0_1': s } }), true, s);
    assert.equal(solta({}, { noturno: true }), false, 'a volta segue o pino');
    const fora = ler(estado([aluno(1000)], { fixos: { '1000_0_1': pino({ agendado: true }) } }), []).agendados;
    assert.deepEqual([fora.length, fora[0].solta, fora[0].ins], [1, false, null], 'agendado que não está na escala');
  });

  // O "Soltar" desligado diz por quê, como o das Sugestões (js/views/reparo.js): o voo fora da escala, a escala aprovada, o
  // status que fixa (com o nome da tela), o Noturno e o conflito, nesta ordem
  it('"Soltar" desligado: o porquê, um só, na ordem; o que solta não tem', () => {
    const porque = (extra = {}, p = {}, o = {}, out = [voo(1000, 0, o)]) => ler(estado([aluno(1000)], { fixos: { '1000_0_1': pino({ agendado: true, ...p }) }, ...extra }), out).agendados[0].travado;
    assert.equal(porque(), null);
    assert.equal(porque({}, {}, {}, []), 'o voo não está na escala');
    assert.equal(porque({ aprovacao: APROVADA }), 'reabra a escala para soltar o voo');
    assert.equal(porque({ fStatus: { '1000_0_1': 'Em Voo' } }), 'com o status Em Voo, o voo fica fixo');
    assert.equal(porque({ fStatus: { '1000_0_1': 'Pousou' } }, {}, { mis: 'Simulador' }), 'com o status Concluída, o voo fica fixo', 'o nome da tela');
    assert.equal(porque({}, { noturno: true }), 'o Noturno fica fixo: a volta do dia seguinte vai no mesmo avião');
    assert.equal(porque({}, {}, { conflito: ['x'] }), 'em conflito: solte o voo pelas Sugestões');
    assert.equal(porque({ aprovacao: APROVADA, fStatus: { '1000_0_1': 'Em Voo' } }, { noturno: true }, { conflito: ['x'] }), 'reabra a escala para soltar o voo', 'a aprovada vem antes');
    assert.equal(porque({ fStatus: { '1000_0_1': 'Em Voo' } }, { noturno: true }, { conflito: ['x'] }), 'com o status Em Voo, o voo fica fixo', 'o status antes do Noturno e do conflito');
  });

  it('a turma de Ground agendada é uma linha só, e o conflito ou o status de um aluno é da turma', () => {
    const g = (id, extra) => voo(id, 0, { mis: 'Ground C152', r: 'SALA-GROUND', isGround: true, classKey: 'g1', ...extra });
    const fixos = Object.fromEntries([1000, 1001].map(id => [`${id}_0_1`, pino({ agendado: true, classKey: 'g1' })]));
    const turma = (outros = {}, o = {}) => ler(estado([aluno(1000), aluno(1001)], { fixos, ...outros }), [g(1000), g(1001, o)]);
    assert.deepEqual(turma().agendados.map(x => [x.turma, x.solta]), [[true, true]]);
    assert.equal(turma().doOperador, 1);
    assert.deepEqual(turma({}, { conflito: ['x'] }).agendados.map(x => [x.conflito, x.solta]), [[true, false]]);
    assert.equal(turma({ fStatus: { '1001_0_1': 'Cancelado' } }).agendados[0].solta, false);
    assert.equal(turma({ fStatus: { '1001_0_1': 'Cancelado' } }).agendados[0].travado, 'com o status Cancelado, o voo fica fixo', 'o status de um aluno');
  });

  it('o instrutor escolhido: do pedido que voa, com o nome dele; o que saiu do cadastro também', () => {
    const r = ler(estado([aluno(1000, { insId: 2 }), aluno(1001, { insId: 99 }), aluno(1002, { insId: 2, fly: false })]), []);
    assert.deepEqual(r.escolhidos.map(x => [x.stuId, x.insId, x.ins]), [[1000, 2, 'Instrutor 02'], [1001, 99, null]]);
    assert.equal(ler(estado([{ ...aluno(1000, { fly: false }), extra: [missaoExtra(3, { insId: 2 })] }])).escolhidos[0].mid, 3, 'a missão extra');
  });

  it('a prioridade só com a funcionalidade ligada, só a fora do padrão, com o número da tela', () => {
    const e = estado([aluno(1000, { pr: 5 }), aluno(1001, { pr: 3 }), aluno(1002, { pr: 5, fly: false })]);
    assert.deepEqual(ler(e, []).prioridades, []);
    assert.deepEqual(ler(e, [], { prioridade: true }).prioridades.map(x => [x.stuId, x.naTela]), [[1000, 1]]);
  });

  it('o tirado da escala: o pedido da agenda já posto, ou o agendamento, sem voar; o aluno que só não voa não conta', () => {
    const e = estado([aluno(1000, { fly: false, solicitacao: 7 }), aluno(1001, { fly: false, solicitacao: 8 }), aluno(1002, { fly: false }), aluno(1003, { fly: false })],
      { importadas: [7], fixos: { '1003_0_1': pino({ agendado: true }) } });
    const r = ler(e, []);
    assert.deepEqual(r.tirados.map(x => x.stuId), [1000, 1003]);
    assert.deepEqual(r.agendados, [], 'o agendado que não voa está só em tirados');
  });

  it('os horários fechados; os fixos pelo status e pela aprovação são só contagens, fora da conta do operador', () => {
    const e = estado([aluno(1000), aluno(1001)], { fechamentos: [FECHADO], fixos: { '1000_0_1': pino(), '1001_0_1': pino() }, fStatus: { '1000_0_1': 'Em Voo' } });
    const r = ler(e, [voo(1000), voo(1001)]);
    assert.deepEqual(r.fechamentos, ['12:40–17:30 · todos os recursos']);
    assert.deepEqual([r.peloStatus, r.pelaAprovacao, r.doOperador], [1, 0, 1]);
    const aprovada = ler({ ...e, aprovacao: APROVADA }, [voo(1000), voo(1001)]);
    assert.deepEqual([aprovada.peloStatus, aprovada.pelaAprovacao, aprovada.doOperador], [1, 1, 1]);
  });

  it('a volta do noturno não é um voo agendado a mais, e a lista de conflitos vazia não é conflito', () => {
    const e = estado([aluno(1000)], { fixos: { '1000_0_1': pino({ agendado: true }) }, fStatus: { '1000_0_1': 'Em Voo' } });
    assert.equal(ler(e, [voo(1000), voo(1000, 0, { trecho: 'volta' })]).peloStatus, 1);
    const livre = estado([aluno(1000)], { fixos: { '1000_0_1': pino({ agendado: true }) } });
    assert.deepEqual(ler(livre, [voo(1000, 0, { conflito: [] })]).agendados.map(x => [x.conflito, x.solta]), [[false, true]]);
  });

  it('a conta soma os cinco tipos, e o estado não muda', () => {
    const e = estado([aluno(1000, { insId: 2, pr: 5 }), aluno(1001, { fly: false, solicitacao: 7 })], { importadas: [7], fechamentos: [FECHADO], fixos: { '1000_0_1': pino({ agendado: true }) } });
    const antes = structuredClone(e);
    assert.equal(ler(e, [voo(1000)], { prioridade: true }).doOperador, 5);
    assert.deepEqual(e, antes);
  });
});
