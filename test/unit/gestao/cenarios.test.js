// Os cenários plantados da demonstração (js/gestao/gerador/cenarios.js), conferidos pelas regras da escala
// (js/gestao/regras/): para a data da demonstração e para datas que caem em cada dia da semana e nas viradas de mês
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarDemonstracao } from '../../../js/gestao/gerador/gerar.js';
import { PILOTOS_DOS_CENARIOS, cenariosDaDemonstracao } from '../../../js/gestao/gerador/cenarios.js';
import { avaliarPiloto, contextoDaLei, horasDoPiloto } from '../../../js/gestao/regras/lei-do-aeronauta.js';
import { candidatos, escalarTripulacao } from '../../../js/gestao/regras/escala.js';
import { REFERENCIAS } from '../../../js/gestao/referencias.js';
import { diaDaSemana, somarDias } from '../../../js/gestao/datas.js';

const DATAS = ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-01', '2026-12-30', '2027-02-26'];

for (const hoje of DATAS) {
  describe(`os cenários para ${hoje}`, () => {
    const tabelas = gerarDemonstracao(hoje);
    const { datas } = cenariosDaDemonstracao(hoje);
    const ctx = contextoDaLei(tabelas, REFERENCIAS, hoje);
    const piloto = nome => tabelas.pilotos.find(p => p.nome === nome).id;
    const aeronave = matricula => tabelas.aeronaves.find(a => a.matricula === matricula).id;
    const viagem = (matricula, data) => tabelas.viagens.find(v => v.aeronave_id === aeronave(matricula) && ctx.jornadas.get(v.id).dia === data);
    const tripulacao = v => tabelas.tripulantes.filter(t => t.viagem_id === v.id);
    const sem = [viagem('PS-YAA', datas.amanha), viagem('PS-YAF', datas.segunda), viagem('PS-YAD', datas.sabado)];
    const longa = viagem('PS-YAE', datas.longa);

    test('1. três viagens desta semana sem tripulação; 2. a ida e volta longa também', () => {
      for (const v of [...sem, longa]) {
        assert.ok(v, 'a viagem existe');
        assert.equal(tripulacao(v).length, 0);
        assert.notEqual(v.situacao, 'cancelado');
      }
      for (const v of sem) assert.ok(ctx.jornadas.get(v.id).dia <= somarDias(hoje, 8));
      assert.equal(diaDaSemana(datas.sabado), 6);
    });

    test('2. a jornada da ida e volta passa das 11 h: ninguém pode ser escalado', () => {
      const lista = candidatos(ctx, longa.id);
      assert.equal(lista.filter(c => c.apto).length, 0);
      assert.ok(lista.some(c => c.regra === 'jornada' && /passa das 11 h \(art\. 37, I\)/.test(c.motivo)));
    });

    test('3. o pouso tarde na véspera tira o repouso da primeira viagem', () => {
      const r = avaliarPiloto(ctx, piloto(PILOTOS_DOS_CENARIOS.repouso), sem[0].id);
      assert.equal(r.regra, 'repouso');
      assert.match(r.motivo, /^Repouso de \dh\d\d desde a liberação às \d\d:\d\d de \d\d\/\d\d; a lei pede 12 h \(art\. 48\)\.$/);
    });

    test('4. o CMA vence hoje, antes das três viagens (habilitado nas duas primeiras)', () => {
      for (const v of sem.slice(0, 2)) {
        const r = avaliarPiloto(ctx, piloto(PILOTOS_DOS_CENARIOS.cma), v.id);
        assert.equal(r.regra, 'validade');
        assert.match(r.motivo, /^CMA vence em .*, antes da viagem de/);
      }
    });

    test('5. jato e turbo-hélice no mês: vale o limite menor, 80 h', () => {
      const horas = horasDoPiloto(ctx, piloto(PILOTOS_DOS_CENARIOS.jatoETurbo), datas.turbo).mes;
      assert.deepEqual([...horas.propulsoes].sort(), ['jato', 'turbo_helice']);
      assert.equal(horas.texto.regra, 'voou jato e turbo-hélice: vale o limite menor, art. 33, § 1º');
      assert.equal(horas.limite, 80);
      assert.match(horas.texto.regra, /vale o limite menor, art\. 33, § 1º/);
    });

    test('6. no sábado, o piloto perderia o último sábado e domingo de folga possível do mês', () => {
      const r = avaliarPiloto(ctx, piloto(PILOTOS_DOS_CENARIOS.fimDeSemana), sem[2].id);
      assert.equal(r.motivo, 'Perderia o último sábado e domingo de folga possível do mês (art. 52).');
    });

    test('"Escalar tripulação": as três viagens com tripulação válida, sem os pilotos dos cenários 3, 4 e 6; a longa fica aberta', () => {
      const { escalas, abertas } = escalarTripulacao(tabelas, REFERENCIAS, hoje);
      const fora = [PILOTOS_DOS_CENARIOS.repouso, PILOTOS_DOS_CENARIOS.cma, PILOTOS_DOS_CENARIOS.fimDeSemana].map(piloto);
      for (const v of sem) {
        const delas = escalas.filter(e => e.viagem === v.id);
        assert.equal(delas.length, tabelas.aeronaves.find(a => a.id === v.aeronave_id).tripulacao_minima, `a viagem de ${ctx.jornadas.get(v.id).dia}`);
        assert.deepEqual(delas.map(e => e.funcao), ['comandante', 'copiloto']);
        assert.ok(delas.every(e => !fora.includes(e.piloto)));
      }
      assert.deepEqual(abertas.map(a => a.viagem), [longa.id]);
      assert.match(abertas[0].motivo, /passa das 11 h \(art\. 37, I\)\. Sugestão: pernoite no destino, ou tripulação composta/);

      // As escolhas, aplicadas, ficam dentro das regras: cada uma avaliada sem ela mesma
      const depois = structuredClone(tabelas);
      for (const e of escalas) depois.tripulantes.push({ organizacao_id: tabelas.organizacoes[0].id, viagem_id: e.viagem, piloto_id: e.piloto, funcao: e.funcao });
      for (const e of escalas) {
        const semEla = structuredClone(depois);
        semEla.tripulantes = semEla.tripulantes.filter(t => !(t.viagem_id === e.viagem && t.piloto_id === e.piloto));
        assert.deepEqual(avaliarPiloto(contextoDaLei(semEla, REFERENCIAS, hoje), e.piloto, e.viagem), { apto: true, regra: null, motivo: null });
      }
      // De novo, nada a fazer além da longa; e sempre a mesma escolha
      const deNovo = escalarTripulacao(depois, REFERENCIAS, hoje);
      assert.deepEqual(deNovo.escalas, []);
      assert.deepEqual(escalarTripulacao(tabelas, REFERENCIAS, hoje), { escalas, abertas });
    });

    test('10. a aeronave dos cotistas C1 e C2, 60/40', () => {
      const cotas = tabelas.cotas.filter(c => c.aeronave_id === aeronave('PS-YAF'));
      const nome = id => tabelas.proprietarios.find(p => p.id === id).nome;
      assert.deepEqual(cotas.map(c => [nome(c.proprietario_id), c.percentual]), [['Cotista C1', 60], ['Cotista C2', 40]]);
    });
  });
}
