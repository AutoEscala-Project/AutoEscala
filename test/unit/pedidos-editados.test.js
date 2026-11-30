// Os pedidos editáveis (Pedro, 30/11: "Make pedidos editable"): o pedido editado na agenda (editada_em, editar_solicitacao)
// depois de entrar no dia leva ao registro dele a missão, o recurso, o horário e a duração novos, na conciliação (os
// editados do plano), com o instrutor escolhido e a prioridade do operador; o voo fixo que muda deixa o pino. O registro
// guarda a edição que já recebeu (edicao, formato 32): a conciliação seguinte não o recebe de novo
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { conciliarPedidos, aplicarConciliacao, quadroDoProcessamento } from '../../js/processamento.js';
import { aluno } from '../helpers/montar.js';

const EM = '2026-11-10T15:00:00.000Z';
const amb = { data: '2026-11-11', hoje: '2026-11-10', agora: 600 };
const linha = (id, alunoId, extra = {}) => ({
  id, data: '2026-11-11', aluno: alunoId, aluno_nome: `Aluno ${alunoId}`, missao: 'Voo Local', janela: 'horario', horario: '08:20', recurso: 'C152', horas: 1,
  cancelada_em: null, editada_em: null, ...extra
});
const editada = (id, alunoId, extra = {}) => linha(id, alunoId, { horario: '10:10', horas: 1.5, editada_em: EM, editada_por: 'Maria', ...extra });
// O dia com o pedido 1 do Aluno 1000 já recebido (08:20, 1 h), voando, com o instrutor escolhido e a prioridade do operador
const estado = (registro = {}) => ({
  importadas: [1],
  stu: [aluno(1000, { solicitacao: 1, jan: 'h500', p1: 500, p2: 500, nb: 1, insId: 3, pr: 5, ...registro })],
  fixos: {}, fStatus: {}, fObs: {}, resultados: { situacao: [], doDia: [] }
});

describe('Os pedidos editados na conciliação', () => {
  it('o pedido editado depois de entrar no dia está no plano; sem edição, ou com a edição que o registro já tem, não', () => {
    assert.deepEqual(conciliarPedidos(estado(), [editada(1, 1000)], amb).editados.map(x => [x.id, x.stuId, x.mid]), [[1, 1000, 0]]);
    assert.equal(conciliarPedidos(estado(), [editada(1, 1000)], amb).pendente, true);
    assert.deepEqual(conciliarPedidos(estado(), [linha(1, 1000)], amb).editados, []);
    assert.deepEqual(conciliarPedidos(estado({ edicao: EM }), [editada(1, 1000)], amb).editados, []);
    // Numa data que já passou, nada muda; o voo que já decolou (B1) também não
    assert.deepEqual(conciliarPedidos(estado(), [editada(1, 1000)], { ...amb, hoje: '2026-11-12' }).editados, []);
    const decolou = estado();
    decolou.fStatus = { '1000_0_1': 'Em Voo' };
    assert.deepEqual(conciliarPedidos(decolou, [editada(1, 1000)], amb).editados, []);
    // O cancelado sai, como sempre (não é um editado)
    assert.deepEqual(conciliarPedidos(estado(), [editada(1, 1000, { cancelada_em: EM })], amb).editados, []);
  });

  it('a aprovação de antes não conta: o pedido sem ela entra, e o de aprovação retirada não sai', () => {
    const e = estado();
    e.stu.push(aluno(1001, { fly: false }));
    const plano = conciliarPedidos(e, [linha(1, 1000, { aprovada_em: null, aprovacao_retirada_em: EM }), linha(2, 1001, { aprovada_em: null })], amb);
    assert.deepEqual(plano.entram.map(s => s.id), [2]);
    assert.deepEqual([plano.saem, plano.ficam, plano.conferir], [[], [], []]);
  });

  it('o registro recebe o pedido editado: o horário, a duração e o recurso novos, com o instrutor escolhido, a prioridade e o voo', () => {
    const e = estado();
    const plano = conciliarPedidos(e, [editada(1, 1000, { recurso: 'C172' })], amb);
    const feito = aplicarConciliacao(e, plano);
    const r = e.stu[0];
    assert.deepEqual([r.jan, r.p1, r.nb, r.eq, r.insId, r.pr, r.fly, r.solicitacao, r.edicao], ['h610', 610, 1.5, 'C172', 3, 5, true, 1, EM]);
    assert.deepEqual(feito.editados, [{ id: 1, stuId: 1000, mid: 0, nome: 'Aluno 1000' }]);
    assert.deepEqual(feito.historico, [['mod', 'Pedidos: pedido de Aluno 1000 editado por Maria (Voo Local · às 10:10 · 1,5 h)']]);
    // A conciliação seguinte não o recebe de novo
    assert.deepEqual(conciliarPedidos(e, [editada(1, 1000, { recurso: 'C172' })], amb).editados, []);
  });

  it('o voo fixo cujo horário pedido mudou deixa o pino; o que só mudou a observação fica fixo', () => {
    const pino = { a: 500, b: 560, r: 'PP-LJV', insId: 3 };
    const mudou = estado();
    mudou.fixos = { '1000_0_1': { ...pino } };
    aplicarConciliacao(mudou, conciliarPedidos(mudou, [editada(1, 1000)], amb));
    assert.equal(Object.hasOwn(mudou.fixos, '1000_0_1'), false);
    const igual = estado();
    igual.fixos = { '1000_0_1': { ...pino } };
    aplicarConciliacao(igual, conciliarPedidos(igual, [linha(1, 1000, { observacao: 'chega às 8h', editada_em: EM })], amb));
    assert.deepEqual(igual.fixos['1000_0_1'], pino);
    assert.equal(igual.stu[0].edicao, EM);
  });

  it('o registro tirado da escala pelo operador recebe o pedido editado e continua fora', () => {
    const e = estado({ fly: false });
    aplicarConciliacao(e, conciliarPedidos(e, [editada(1, 1000)], amb));
    assert.deepEqual([e.stu[0].fly, e.stu[0].jan], [false, 'h610']);
  });

  it('o pedido que entra já editado guarda a edição: a conciliação seguinte não o recebe de novo', () => {
    const e = { importadas: [], stu: [aluno(1000, { fly: false })], fixos: {}, fStatus: {}, fObs: {}, resultados: { situacao: [], doDia: [] } };
    aplicarConciliacao(e, conciliarPedidos(e, [editada(1, 1000)], amb));
    assert.equal(e.stu[0].edicao, EM);
    assert.deepEqual(conciliarPedidos(e, [editada(1, 1000)], amb).editados, []);
  });

  it('no Processamento, o voo do pedido editado diz quem editou e que muda com Atualizar a escala', () => {
    const e = estado();
    const { linhas } = quadroDoProcessamento(e, [editada(1, 1000)], null, amb);
    assert.deepEqual(linhas.map(l => [l.situacao, l.texto]), [['para-entrar', 'Pedido editado por Maria: muda com Atualizar a escala']]);
  });
});
