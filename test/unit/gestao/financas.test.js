// As contas da gestão de aeronaves (js/gestao/regras/financas.js) e o cenário 9 nos dados gerados
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { centavosDe, dividirPelasCotas, gastoComOFornecedor, reais, resumoDoMes, situacaoDoLancamento } from '../../../js/gestao/regras/financas.js';
import { gerarDemonstracao } from '../../../js/gestao/gerador/gerar.js';
import { AERONAVES_DOS_CENARIOS } from '../../../js/gestao/gerador/cenarios.js';
import { REFERENCIAS } from '../../../js/gestao/referencias.js';
import { primeiroDoMes, somarMeses } from '../../../js/gestao/datas.js';

const HOJE = '2026-12-16';

test('a situação de um lançamento: pago, a reembolsar, a pagar, vencido', () => {
  const l = extra => ({ vencimento: '2026-12-10', pago_em: null, pago_pelo_proprietario: false, reembolsado_em: null, ...extra });
  assert.equal(situacaoDoLancamento(l(), HOJE), 'vencido');
  assert.equal(situacaoDoLancamento(l({ vencimento: '2026-12-16' }), HOJE), 'a-pagar');
  assert.equal(situacaoDoLancamento(l({ pago_em: '2026-12-09' }), HOJE), 'a-reembolsar');
  assert.equal(situacaoDoLancamento(l({ pago_em: '2026-12-09', reembolsado_em: '2026-12-15' }), HOJE), 'pago');
  assert.equal(situacaoDoLancamento(l({ pago_em: '2026-12-09', pago_pelo_proprietario: true }), HOJE), 'pago');
});

test('os centavos e o real', () => {
  assert.equal(centavosDe(0.1) + centavosDe(0.2), 30);
  assert.equal(centavosDe('48500.00'), 4850000);
  assert.equal(reais(4850000), 'R$ 48.500,00');
});

test('a divisão entre os cotistas fecha com o total, centavo a centavo', () => {
  assert.deepEqual(dividirPelasCotas(100001, [{ nome: 'C1', percentual: 60 }, { nome: 'C2', percentual: 40 }]),
    [{ nome: 'C1', percentual: 60, centavos: 60001 }, { nome: 'C2', percentual: 40, centavos: 40000 }]);
  const tres = dividirPelasCotas(100, [{ nome: 'a', percentual: 33.33 }, { nome: 'b', percentual: 33.33 }, { nome: 'c', percentual: 33.34 }]);
  assert.equal(tres.reduce((s, p) => s + p.centavos, 0), 100);
});

test('o gasto com o fornecedor: 12 meses, o de hoje incluído, pela competência', () => {
  const g = gastoComOFornecedor([{ fornecedor_id: 'f', competencia: '2026-12-01', valor: 10 }, { fornecedor_id: 'f', competencia: '2025-12-01', valor: 99 },
    { fornecedor_id: 'f', competencia: '2026-01-01', valor: 5.5 }, { fornecedor_id: 'g', competencia: '2026-12-01', valor: 7 }], 'f', HOJE);
  assert.equal(g.length, 12);
  assert.deepEqual([g[0], g[11]], [{ mes: '2026-01-01', centavos: 550 }, { mes: '2026-12-01', centavos: 1000 }]);
});

for (const hoje of ['2026-12-16', '2026-12-01', '2027-03-01', '2027-06-15']) {
  describe(`o cenário 9 para ${hoje}`, () => {
    const t = gerarDemonstracao(hoje);
    const mesPassado = somarMeses(primeiroDoMes(hoje), -1);
    const id = m => t.aeronaves.find(a => a.matricula === m).id;

    test('9. só a aeronave do cenário passa do orçamento no mês passado, pelas viagens extras (o combustível acima do orçado)', () => {
      for (const a of t.aeronaves) {
        const r = resumoDoMes(t, REFERENCIAS.categorias_de_custo, a.id, mesPassado);
        if (a.matricula === AERONAVES_DOS_CENARIOS.orcamento) {
          assert.ok(r.realizado > r.orcado * 1.05, `${a.matricula}: ${r.realizado} de ${r.orcado}`);
          assert.ok(r.extras >= 2);
          const combustivel = r.porCategoria.find(c => c.categoria === 'combustivel');
          assert.ok(combustivel.realizado > combustivel.orcado);
          assert.ok(r.custoPorHora > 0);
        } else {
          assert.ok(r.realizado <= r.orcado, `${a.matricula}: ${r.realizado} de ${r.orcado}`);
          assert.equal(r.extras, 0);
        }
      }
    });

    test('9. uma conta vencida: o hangar do mês passado da aeronave do cenário', () => {
      const vencidas = t.lancamentos.filter(l => situacaoDoLancamento(l, hoje) === 'vencido');
      assert.equal(vencidas.length, 1);
      assert.equal(vencidas[0].aeronave_id, id(AERONAVES_DOS_CENARIOS.contaVencida));
      assert.equal(vencidas[0].categoria, 'hangaragem');
      assert.equal(vencidas[0].competencia, mesPassado);
    });

    test('a cotação da ordem de serviço aberta: três propostas, a escolhida é a da ordem, e a mais barata não é de uma oficina RBAC 145', () => {
      const os = t.ordens_de_servico.find(o => o.situacao === 'aberta');
      const propostas = t.propostas.filter(p => p.cotacao_id === t.propostas.find(x => x.id === os.proposta_id).cotacao_id);
      assert.equal(propostas.length, 3);
      assert.equal(propostas.filter(p => p.escolhida).length, 1);
      assert.equal(propostas.find(p => p.escolhida).fornecedor_id, os.fornecedor_id);
      const barata = [...propostas].sort((a, b) => a.valor - b.valor)[0];
      assert.ok(!t.certificacoes_do_fornecedor.some(c => c.fornecedor_id === barata.fornecedor_id && c.tipo === 'rbac_145'));
      assert.ok(t.lancamentos.some(l => l.ordem_de_servico_id === os.id && situacaoDoLancamento(l, hoje) === 'a-pagar'));
    });
  });
}
