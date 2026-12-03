// A Análise da gestão de aeronaves (js/gestao/regras/analise.js) nos dados gerados: o relatório do proprietário e os
// indicadores da frota
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { indicadoresDaFrota, relatorioDoProprietario, rotasMaisVoadas } from '../../../js/gestao/regras/analise.js';
import { resumoDoMes } from '../../../js/gestao/regras/financas.js';
import { gerarDemonstracao } from '../../../js/gestao/gerador/gerar.js';
import { REFERENCIAS } from '../../../js/gestao/referencias.js';
import { primeiroDoMes, somarDias, somarMeses } from '../../../js/gestao/datas.js';

test('as rotas mais voadas: da mais voada, o empate pela ordem alfabética', () => {
  const v = rota => ({ rota });
  assert.deepEqual(rotasMaisVoadas([v('B'), v('A'), v('C'), v('A'), v('C'), v('D')], 2), [{ rota: 'A', vezes: 2 }, { rota: 'C', vezes: 2 }]);
});

for (const hoje of ['2026-12-16', '2027-03-01']) {
  describe(`a Análise para ${hoje}`, () => {
    const t = gerarDemonstracao(hoje);
    const competencia = somarMeses(primeiroDoMes(hoje), -1);
    const dono = nome => t.proprietarios.find(p => p.nome === nome).id;
    const relatorio = nome => relatorioDoProprietario(t, REFERENCIAS, { proprietario: dono(nome), competencia, hoje });

    test('o relatório do Proprietário A: as aeronaves dele, as viagens realizadas do mês, os custos 100% dele', () => {
      const r = relatorio('Proprietário A (holding)');
      assert.deepEqual(r.aeronaves.map(a => a.matricula), ['PS-YAA', 'PS-YAC', 'PS-YAE', 'PS-YAH', 'PS-YAJ']);
      for (const a of r.aeronaves) {
        const custos = resumoDoMes(t, REFERENCIAS.categorias_de_custo, a.id, competencia);
        assert.deepEqual(a.parte, { realizado: custos.realizado, orcado: custos.orcado });
        for (const v of a.viagens) {
          assert.equal(v.data.slice(0, 7), competencia.slice(0, 7));
          assert.ok(v.minutos > 0 && /^SBVT-.+-SBVT$/.test(v.rota), v.rota);
        }
      }
      assert.equal(r.totais.viagens, r.aeronaves.reduce((s, a) => s + a.viagens.length, 0));
      // O PS-YAA do cenário 9: acima do orçado
      const yaa = r.aeronaves.find(a => a.matricula === 'PS-YAA');
      assert.ok(yaa.parte.realizado > yaa.parte.orcado);
      // A OS aberta do cenário 8, do PS-YAC
      assert.deepEqual(r.ordens.filter(o => o.situacao === 'aberta').map(o => [o.matricula, o.oficina]), [['PS-YAC', 'Oficina Alfa']]);
      // Só documentos dele, de hoje a 90 dias (e os vencidos), em ordem
      const limite = somarDias(hoje, 90);
      assert.ok(r.documentos.every(d => d.validade <= limite && r.aeronaves.some(a => a.id === d.aeronave)));
      assert.deepEqual(r.documentos.map(d => d.validade), [...r.documentos.map(d => d.validade)].sort());
      assert.equal(r.inspecoes.length, t.proximas_inspecoes.filter(i => r.aeronaves.some(a => a.id === i.aeronave_id)).length);
    });

    test('os cotistas C1 e C2: a mesma aeronave, 60/40, e as duas partes fecham com o total', () => {
      const c1 = relatorio('Cotista C1'), c2 = relatorio('Cotista C2');
      assert.deepEqual([c1.aeronaves.map(a => [a.matricula, a.percentual]), c2.aeronaves.map(a => [a.matricula, a.percentual])], [[['PS-YAF', 60]], [['PS-YAF', 40]]]);
      const total = c1.aeronaves[0].custos.realizado;
      assert.equal(c1.totais.realizado + c2.totais.realizado, total);
      assert.equal(c1.totais.realizado, Math.round(total * 0.6));
    });

    test('o CVA do PS-YAG (cenário 7) está no relatório do Proprietário B', () => {
      const r = relatorio('Proprietário B');
      assert.ok(r.documentos.some(d => d.matricula === 'PS-YAG' && d.tipo.endsWith('(CVA)') && d.fonte === 'rab'));
    });

    test('os indicadores da frota: as dez aeronaves, a disponibilidade em dias e os cancelamentos pelo motivo', () => {
      const f = indicadoresDaFrota(t, REFERENCIAS, { competencia, hoje });
      assert.equal(f.aeronaves.length, 10);
      for (const a of f.aeronaves) {
        assert.ok(a.diasDisponiveis <= a.dias && a.dias >= 28);
        assert.equal(a.disponibilidade, Math.round((a.diasDisponiveis / a.dias) * 100));
      }
      const canceladas = f.aeronaves.reduce((s, a) => s + a.canceladas, 0);
      assert.equal(f.cancelamentos.reduce((s, c) => s + c.vezes, 0), canceladas);
      // No mês de hoje, os dias contam até hoje; o PS-YAC fica fora nos dias da oficina (cenário 8)
      const agora = indicadoresDaFrota(t, REFERENCIAS, { competencia: primeiroDoMes(hoje), hoje });
      const yac = agora.aeronaves.find(a => a.matricula === 'PS-YAC');
      assert.equal(yac.dias, Number(hoje.slice(8, 10)));
      assert.equal(yac.dias - yac.diasDisponiveis, hoje.slice(8, 10) === '01' ? 1 : 2);
    });
  });
}
