// O valor das horas escaladas (js/valor.js, o issue #116; docs/ANALISE-VALOR.md, seções 3 e 6): o custo por recurso, por
// categoria e por INVA, em centavos e minutos inteiros. Só o custo por enquanto (a decisão 1 do Pedro, 29/11): a receita
// e a margem ficam para depois, e a tabela já as comporta. Os números são todos inventados.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analiseDoValor, valorNaData, linhaVigente, recusaDosValores, centavosDoTexto, reais, horasDoValor, porcentagem, RECUSAS_DOS_VALORES } from '../../js/valor.js';
import { CASOS_DOS_VALORES } from '../helpers/casos-dos-valores.js';

const HOJE = '2026-12-10';
const APROVADA = { em: '2026-11-01T18:00:00.000Z', por: 'Operador' };

// Uma linha da escala gravada (js/escala-gravada.js), com o que a conta lê
let proximoAluno = 1000;
function voo({ r = 'PR-AAA', eqType = 'C152', insId = 1, ins = `INVA ${insId}`, mis = 'Voo Local', h = 1, status = 'Confirmado', ...resto } = {}) {
  const stuId = resto.stuId ?? proximoAluno++;
  return { fKey: `${stuId}_0_1`, stuId, mid: 0, r, eqType, insId, ins, mis, h, status, ...resto };
}
const sim = (o = {}) => voo({ r: 'SIM-A', eqType: 'Sim. Mono', mis: 'Simulador', h: 2, ...o });
// A turma de Ground: uma linha por aluno, a mesma chave (classKey), a sala e o INVA
const turma = (n, o = {}) => Array.from({ length: n }, () => voo({ r: 'SALA-GROUND', eqType: 'Sala Ground', mis: 'Ground C152', h: 1.5, isGround: true, classKey: 'GND_Ground C152_1_2', ...o }));
const dia = (data, out, { aprovacao = APROVADA, fStatus = {}, fObs = {}, ...resto } = {}) => ({ data, conteudo: { resultado: { out, al: [], tot: out.length }, fStatus, fObs, aprovacao, ...resto } });

let id = 0;
const valor = (tipo, alvo, centavos, vale_de = '2026-11-01', atividade = null) => ({ id: ++id, tipo, alvo, atividade, centavos, vale_de, registrado_em: '2026-11-01T12:00:00.000Z', registrado_por: 'Admin' });
// A tabela do exemplo da seção 3: custo por hora de cada recurso e o padrão do INVA por atividade; o PA-34 sem valor
const TABELA = [
  valor('recurso', 'PR-AAA', 30000), valor('recurso', 'PR-BBB', 42000), valor('recurso', 'SIM-A', 9000), valor('recurso', 'SALA-GROUND', 2000),
  valor('inva', '*', 8000, '2026-11-01', 'voo'), valor('inva', '*', 6000, '2026-11-01', 'simulador'), valor('inva', '*', 5000, '2026-11-01', 'ground')
];

// O exemplo da seção 3, só o custo: sete unidades em duas datas
function exemplo() {
  const ground = turma(3, { insId: 2 });
  const noturno = voo({ r: 'PR-BBB', eqType: 'C172', mis: 'Noturno', h: 4, status: 'Pousou' });
  const volta = { ...voo({ r: 'PR-BBB', eqType: 'C172', mis: 'Noturno', h: 1, stuId: noturno.stuId }), fKey: `${noturno.stuId}_0_2`, classKey: `${noturno.stuId}_0_2`, trecho: 'volta', livreAs: 610 };
  const cancelado = voo({ r: 'PR-AAA', h: 1 });
  return [
    dia('2026-11-02', [voo({ h: 1.5, status: 'Pousou' }), sim({ insId: 2 }), ...ground, noturno], { fStatus: { [ground[1].fKey]: 'Cancelado' } }),
    dia('2026-11-03', [volta, cancelado, voo({ r: 'PR-CCC', eqType: 'PA-34', insId: 2, h: 1 })],
      { fStatus: { [cancelado.fKey]: 'Cancelado' }, fObs: { [cancelado.fKey]: { motivo: 'Meteorologia' } } })
  ];
}

describe('O valor: o exemplo da seção 3 (só o custo)', () => {
  const a = analiseDoValor(exemplo(), TABELA, { hoje: HOJE });

  it('os totais: 10,0 h com valor, recursos R$ 2.760, INVAs R$ 715; 1,0 h sem valor (o PA-34)', () => {
    assert.deepEqual(a.total, { unidades: 5, minutos: 600, recurso: 276000, inva: 71500, total: 347500, unidadesSemValor: 1, minutosSemValor: 60 });
    assert.equal(a.custoPorHora, 34750, 'R$ 347,50 por hora');
    assert.equal(reais(a.custoPorHora), 'R$ 347,50');
    assert.equal(porcentagem(a.total.minutos, a.total.minutos + a.total.minutosSemValor), '90,9%');
  });

  it('a parte marcada Pousou: 2 das 6 unidades que entram (a com valor e a sem)', () => {
    assert.deepEqual([a.pousou, a.unidades], [2, 6]);
  });

  it('por recurso, na ordem do custo; o sem valor fica à parte, com as horas', () => {
    assert.deepEqual(a.porRecurso.map(g => [g.r, g.minutos, g.recurso, g.inva, g.minutosSemValor]), [
      ['PR-BBB', 300, 210000, 40000, 0], ['PR-AAA', 90, 45000, 12000, 0], ['SIM-A', 120, 18000, 12000, 0], ['SALA-GROUND', 90, 3000, 7500, 0], ['PR-CCC', 0, 0, 0, 60]
    ]);
  });

  it('por categoria', () => {
    assert.deepEqual(a.porCategoria.map(g => [g.categoria, g.minutos, g.total, g.minutosSemValor]), [
      ['C172', 300, 250000, 0], ['C152', 90, 57000, 0], ['sim', 120, 30000, 0], ['ground', 90, 10500, 0], ['PA-34', 0, 0, 60]
    ]);
  });

  it('por INVA: o 1 com 6,5 h, o 2 com 3,5 h e mais 1,0 h sem valor; somam o total', () => {
    assert.deepEqual(a.porInva.map(g => [g.insId, g.minutos, g.recurso, g.inva, g.minutosSemValor]), [[1, 390, 255000, 52000, 0], [2, 210, 21000, 19500, 60]]);
    for (const campo of ['minutos', 'recurso', 'inva', 'total']) {
      for (const grupos of [a.porRecurso, a.porCategoria, a.porInva]) assert.equal(grupos.reduce((s, g) => s + g[campo], 0), a.total[campo], campo);
    }
  });

  it('fora da conta: o cancelado, pelo motivo; o sem valor, com as horas', () => {
    assert.deepEqual(a.fora.cancelados, { Meteorologia: 1 });
    assert.deepEqual(a.semValor.map(u => [u.data, u.r, u.minutos]), [['2026-11-03', 'PR-CCC', 60]]);
    assert.deepEqual(a.fora.datasNaoAprovadas, []);
  });
});

describe('O valor: os casos-limite da seção 6', () => {
  const um = (out, opcoes) => analiseDoValor([dia('2026-11-05', out, opcoes)], TABELA, { hoje: HOJE });

  it('cancelado depois de Em Voo: vale o último status (fica fora)', () => {
    const v = voo({ status: 'Em Voo' });
    const a = um([v], { fStatus: { [v.fKey]: 'Cancelado' }, fObs: { [v.fKey]: { motivo: 'Manutenção da aeronave' } } });
    assert.equal(a.total.unidades, 0);
    assert.deepEqual(a.fora.cancelados, { 'Manutenção da aeronave': 1 });
  });

  it('atrasado: a mesma duração', () => {
    const v = voo({ h: 1.5 });
    assert.equal(um([v], { fStatus: { [v.fKey]: 'Atrasado' }, fObs: { [v.fKey]: { novoInicio: 600 } } }).total.minutos, 90);
  });

  it('simulador: o custo do simulador e o valor de INVA "simulador"', () => {
    assert.deepEqual(um([sim({ h: 1 })]).porRecurso.map(g => [g.r, g.recurso, g.inva]), [['SIM-A', 9000, 6000]]);
  });

  it('a turma de Ground: uma ocupação da sala e um INVA; cancelada em parte, paga inteira; cancelada toda, sai', () => {
    const t = turma(4);
    const parte = um(t, { fStatus: { [t[0].fKey]: 'Cancelado', [t[1].fKey]: 'Cancelado' } });
    assert.deepEqual([parte.total.unidades, parte.total.minutos, parte.total.recurso, parte.total.inva], [1, 90, 3000, 7500]);
    const toda = um(t, { fStatus: Object.fromEntries(t.map(o => [o.fKey, 'Cancelado'])) });
    assert.deepEqual([toda.total.unidades, toda.fora.cancelados], [0, { 'sem motivo': 1 }]);
  });

  it('o Noturno: a ida e a noite numa data, a volta na seguinte, em meses diferentes, sem duplicar', () => {
    const ida = voo({ r: 'PR-BBB', eqType: 'C172', mis: 'Noturno', h: 4 });
    const volta = { ...ida, h: 1, fKey: `${ida.stuId}_0_2`, classKey: `${ida.stuId}_0_2`, trecho: 'volta', livreAs: 610 };
    const dias = [dia('2026-11-30', [ida]), dia('2026-12-01', [volta])];
    const novembro = analiseDoValor(dias.filter(d => d.data < '2026-12-01'), TABELA, { hoje: HOJE });
    const dezembro = analiseDoValor(dias.filter(d => d.data >= '2026-12-01'), TABELA, { hoje: HOJE });
    assert.deepEqual([novembro.total.minutos, novembro.total.total], [240, 168000 + 32000]);
    assert.deepEqual([dezembro.total.minutos, dezembro.total.total], [60, 42000 + 8000]);
    assert.equal(analiseDoValor(dias, TABELA, { hoje: HOJE }).total.minutos, 300);
    // A volta cancelada (o mau tempo em BH): conta só a noite
    const semVolta = analiseDoValor([dias[0], dia('2026-12-01', [volta], { fStatus: { [volta.fKey]: 'Cancelado' } })], TABELA, { hoje: HOJE });
    assert.equal(semVolta.total.minutos, 240);
  });

  it('o recurso retirado e o INVA renomeado ou inativo: a linha fica, com o valor que vigia', () => {
    const tabela = [...TABELA, valor('recurso', 'PT-OLD', 25000)];
    const a = analiseDoValor([dia('2026-11-05', [voo({ r: 'PT-OLD', ins: 'Nome de antes', insId: 9 })]), dia('2026-11-06', [voo({ r: 'PT-OLD', ins: 'Nome novo', insId: 9 })])], tabela, { hoje: HOJE });
    assert.deepEqual(a.porInva.map(g => [g.insId, g.nome, g.minutos]), [[9, 'Nome novo', 120]]);
    assert.equal(a.porRecurso[0].recurso, 50000);
  });

  it('a data reaberta e nunca reaprovada fica fora, salvo os voos já em andamento', () => {
    const a = um([voo(), voo({ status: 'Em Voo' }), voo({ status: 'Pousou' }), voo({ status: 'Atrasado' })], { aprovacao: null });
    assert.deepEqual([a.total.unidades, a.fora.naoAprovadas, a.fora.datasNaoAprovadas], [3, { unidades: 1, minutos: 60 }, ['2026-11-05']]);
  });

  it('o dia simulado e a linha antiga sem horas, recurso ou INVA ficam fora, contados', () => {
    const simulado = analiseDoValor([dia('2026-11-05', [voo(), voo()], { simulado: true })], TABELA, { hoje: HOJE });
    assert.deepEqual([simulado.total.unidades, simulado.fora.simuladas], [0, { unidades: 2, minutos: 120 }]);
    const antigas = um([voo({ h: null }), voo({ r: null }), voo({ insId: null }), { fKey: '1999_0_1', status: 'Confirmado' }]);
    assert.deepEqual([antigas.total.unidades, antigas.fora.semDados], [0, 4]);
  });

  it('só o passado: hoje e o futuro não entram', () => {
    const dias = [dia('2026-12-09', [voo()]), dia(HOJE, [voo()]), dia('2026-12-11', [voo()])];
    assert.equal(analiseDoValor(dias, TABELA, { hoje: HOJE }).total.unidades, 1);
  });

  it('a mudança de preço no meio do mês vale voo a voo, pela vigência', () => {
    const tabela = [...TABELA, valor('recurso', 'PR-AAA', 36000, '2026-11-15')];
    const a = analiseDoValor([dia('2026-11-14', [voo()]), dia('2026-11-15', [voo()])], tabela, { hoje: HOJE });
    assert.equal(a.total.recurso, 30000 + 36000);
  });
});

describe('O valor: centavos inteiros, vigência e "sem valor"', () => {
  it('arredonda-se por unidade, e as linhas somam o total', () => {
    const tabela = [valor('recurso', 'PR-AAA', 333), valor('inva', '*', 1, '2026-11-01', 'voo')];
    const a = analiseDoValor([dia('2026-11-05', [voo({ h: 0.1 }), voo({ h: 0.1 }), voo({ h: 0.1, insId: 2 })])], tabela, { hoje: HOJE });
    // 6 min × R$ 3,33/h = 33,3 centavos → 33, três vezes
    assert.equal(a.total.recurso, 99);
    assert.equal(a.porInva.reduce((s, g) => s + g.recurso, 0), 99);
    assert.ok(Number.isInteger(a.total.inva));
  });

  it('homônimos pelo insId: dois INVAs com o mesmo nome são dois', () => {
    const a = analiseDoValor([dia('2026-11-05', [voo({ insId: 3, ins: 'Carlos' }), voo({ insId: 4, ins: 'Carlos' })])], TABELA, { hoje: HOJE });
    assert.deepEqual(a.porInva.map(g => [g.insId, g.nome]), [[3, 'Carlos'], [4, 'Carlos']]);
  });

  it('sem valor não é zero: o zero digitado conta; sem valor, a unidade sai de todos os totais em dinheiro', () => {
    const comZero = analiseDoValor([dia('2026-11-05', [voo({ r: 'PR-CCC' })])], [...TABELA, valor('recurso', 'PR-CCC', 0)], { hoje: HOJE });
    assert.deepEqual([comZero.total.minutos, comZero.total.recurso, comZero.total.minutosSemValor], [60, 0, 0]);
    const sem = analiseDoValor([dia('2026-11-05', [voo({ r: 'PR-CCC' })])], TABELA, { hoje: HOJE });
    assert.deepEqual([sem.total.minutos, sem.total.total, sem.total.minutosSemValor, sem.custoPorHora], [0, 0, 60, null]);
    // Sem nenhuma unidade, nem custo por hora (nunca zero)
    assert.equal(analiseDoValor([], TABELA, { hoje: HOJE }).custoPorHora, null);
    assert.equal(porcentagem(0, 0), null);
  });

  it('falta o valor do INVA: a unidade é sem valor, mesmo com o do recurso', () => {
    const a = analiseDoValor([dia('2026-11-05', [voo()])], TABELA.filter(v => v.tipo !== 'inva'), { hoje: HOJE });
    assert.deepEqual([a.total.unidades, a.total.unidadesSemValor], [0, 1]);
  });

  it('vigência: na véspera não vale, no dia vale; no empate, a de maior id (a correção)', () => {
    const tabela = [valor('recurso', 'PR-AAA', 30000, '2026-11-10'), valor('recurso', 'PR-AAA', 31000, '2026-11-10')];
    const alvo = { tipo: 'recurso', alvo: 'PR-AAA' };
    assert.equal(valorNaData(tabela, alvo, '2026-11-09'), null);
    assert.equal(valorNaData(tabela, alvo, '2026-11-10'), 31000);
    assert.equal(linhaVigente(tabela, alvo, '2026-11-10').id, tabela[1].id);
    // A ordem da lista não importa
    assert.equal(valorNaData([...tabela].reverse(), alvo, '2026-11-10'), 31000);
  });

  it('encerrar: daquela data em diante, sem valor; o valor próprio do INVA encerrado volta para o padrão', () => {
    const tabela = [...TABELA, valor('recurso', 'PR-AAA', null, '2026-11-20'), valor('inva', '1', 12000, '2026-11-01', 'voo'), valor('inva', '1', null, '2026-11-20', 'voo')];
    const a = analiseDoValor([dia('2026-11-19', [voo()]), dia('2026-11-20', [voo()])], tabela, { hoje: HOJE });
    assert.deepEqual([a.total.unidades, a.total.inva, a.total.unidadesSemValor], [1, 12000, 1]);
    const padrao = analiseDoValor([dia('2026-11-20', [voo()])], [...TABELA, valor('inva', '1', 12000, '2026-11-01', 'voo'), valor('inva', '1', null, '2026-11-20', 'voo')], { hoje: HOJE });
    assert.equal(padrao.total.inva, 8000);
  });

  it('o valor próprio de um INVA vence o padrão da escola, só na atividade dele', () => {
    const tabela = [...TABELA, valor('inva', '1', 10000, '2026-11-01', 'voo')];
    const a = analiseDoValor([dia('2026-11-05', [voo({ insId: 1 }), sim({ insId: 1, h: 1 }), voo({ insId: 2 })])], tabela, { hoje: HOJE });
    assert.deepEqual(a.porInva.map(g => [g.insId, g.inva]), [[1, 10000 + 6000], [2, 8000]]);
  });

  it('a receita (o tipo reservado, que ninguém grava ainda) tem vigência como os outros, e não muda o custo', () => {
    const tabela = [...TABELA, valor('receita', 'C152', 52000)];
    assert.equal(valorNaData(tabela, { tipo: 'receita', alvo: 'C152' }, '2026-11-05'), 52000);
    const a = analiseDoValor([dia('2026-11-05', [voo()])], tabela, { hoje: HOJE });
    assert.equal(a.total.total, 30000 + 8000);
    assert.throws(() => valorNaData(tabela, { tipo: 'margem', alvo: 'C152' }, '2026-11-05'), /tipo de valor desconhecido/);
  });
});

describe('O valor: a gravação (os casos do banco) e o texto', () => {
  for (const caso of CASOS_DOS_VALORES) {
    it(caso.nome, () => {
      const r = recusaDosValores(caso.valores);
      if (caso.erro) {
        assert.deepEqual(r && { code: r.code, campo: r.campo }, caso.erro);
        assert.equal(r.mensagem, RECUSAS_DOS_VALORES[caso.erro.campo]);
      } else {
        assert.equal(r, null);
      }
    });
  }

  it('o valor digitado em reais, com a vírgula; o que não é um valor, null', () => {
    const casos = { '300': 30000, '300,00': 30000, '300,5': 30050, '1.234,56': 123456, 'R$ 80': 8000, ' 0 ': 0, '0,01': 1, '100.000,00': 10000000 };
    for (const [texto, centavos] of Object.entries(casos)) assert.equal(centavosDoTexto(texto), centavos, texto);
    for (const texto of ['', 'abc', '-1', '1,234', '300.5', '1.23,00', '12.34', '100.000,01']) assert.equal(centavosDoTexto(texto), null, texto);
  });

  it('reais, horas e porcentagem na tela', () => {
    assert.deepEqual([reais(132500), reais(5571), reais(0), reais(123456789)], ['R$ 1.325', 'R$ 55,71', 'R$ 0', 'R$ 1.234.567,89']);
    assert.deepEqual([horasDoValor(600), horasDoValor(90), horasDoValor(0)], ['10,0 h', '1,5 h', '0,0 h']);
    assert.deepEqual([porcentagem(2, 6), porcentagem(1, 1)], ['33,3%', '100,0%']);
  });
});
