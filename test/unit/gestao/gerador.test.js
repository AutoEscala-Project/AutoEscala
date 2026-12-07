// O gerador da demonstração (js/gestao/gerador/): determinístico, no formato das tabelas do esquema gestao, inventado, e
// com o passado dentro das regras (a tripulação habilitada, com o CMA em dia, fora das folgas, descansada, sem passar
// dos limites da Lei 13.475/2017). Conferido para várias datas de hoje
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORDEM_DAS_TABELAS, gerarDemonstracao } from '../../../js/gestao/gerador/gerar.js';
import { sorteador, uuidDe } from '../../../js/gestao/gerador/aleatorio.js';
import { FORNECEDORES, FROTA, PILOTOS, PROPRIETARIOS } from '../../../js/gestao/gerador/parametros.js';
import { REFERENCIAS } from '../../../js/gestao/referencias.js';
import { diaDaSemana, minutosEntre, somarDias } from '../../../js/gestao/datas.js';
import { colunasDasTabelas } from './esquema.js';
import { cenariosDaDemonstracao } from '../../../js/gestao/gerador/cenarios.js';
import { primeiroDoMes } from '../../../js/gestao/datas.js';

const DATAS = ['2026-11-10', '2026-12-16', '2027-02-28', '2027-03-01'];
const geradas = new Map(DATAS.map(d => [d, gerarDemonstracao(d)]));
const COLUNAS = colunasDasTabelas();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('o sorteador e o uuid: a mesma semente dá o mesmo resultado; os uuids têm o formato v4 e não se repetem', () => {
  const a = sorteador('x'), b = sorteador('x'), c = sorteador('y');
  const deA = Array.from({ length: 20 }, () => a.numero());
  assert.deepEqual(deA, Array.from({ length: 20 }, () => b.numero()));
  assert.notDeepEqual(deA, Array.from({ length: 20 }, () => c.numero()));
  assert.ok(deA.every(n => n >= 0 && n < 1));
  const ids = Array.from({ length: 20000 }, (_, i) => uuidDe(`n${i}`));
  assert.ok(ids.every(id => UUID.test(id)));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(uuidDe('n1'), ids[1]);
});

test('a mesma data dá as mesmas linhas', () => {
  assert.deepEqual(gerarDemonstracao('2026-12-16'), geradas.get('2026-12-16'));
});

for (const [hoje, tabelas] of geradas) {
  describe(`gerado para ${hoje}`, () => {
    const porId = nome => new Map(tabelas[nome].map(l => [l.id, l]));
    const viagens = porId('viagens');
    const pernasDa = new Map();
    for (const p of tabelas.pernas) pernasDa.set(p.viagem_id, [...(pernasDa.get(p.viagem_id) || []), p].sort((a, b) => a.ordem - b.ordem));

    test('as tabelas, na ordem; cada linha só com colunas da tabela (nenhuma gerada), e os ids uuid sem repetição', () => {
      assert.deepEqual(Object.keys(tabelas), [...ORDEM_DAS_TABELAS]);
      for (const nome of ORDEM_DAS_TABELAS) {
        assert.ok(COLUNAS[nome], `gestao.${nome} não está nas migrações`);
        for (const linha of tabelas[nome]) {
          for (const coluna of Object.keys(linha)) assert.ok(COLUNAS[nome].colunas.includes(coluna), `${nome}.${coluna}`);
        }
        if (tabelas[nome][0] && 'id' in tabelas[nome][0]) {
          const ids = tabelas[nome].map(l => l.id);
          assert.ok(ids.every(id => UUID.test(id)), nome);
          assert.equal(new Set(ids).size, ids.length, nome);
        }
      }
    });

    test('uma organização, de demonstração; tudo dela', () => {
      assert.equal(tabelas.organizacoes.length, 1);
      assert.equal(tabelas.organizacoes[0].demonstracao, true);
      const org = tabelas.organizacoes[0].id;
      for (const nome of ORDEM_DAS_TABELAS.slice(1)) for (const l of tabelas[nome]) assert.equal(l.organizacao_id, org, nome);
    });

    test('os nomes inventados: os proprietários, os fornecedores, a frota em SBVT; nada de CPF, CNPJ, telefone ou e-mail', () => {
      assert.deepEqual(tabelas.proprietarios.map(p => p.nome), ['Proprietário A (holding)', 'Proprietário B', 'Cotista C1', 'Cotista C2']);
      assert.deepEqual(tabelas.fornecedores.map(f => f.nome), ['Oficina Alfa', 'FBO Bravo', 'Hangar Charlie', 'Seguradora Delta', 'Comissaria Echo']);
      assert.ok(tabelas.aeronaves.every(a => /^P[PRSTU]-[A-Z]{3}$/.test(a.matricula) && a.base === 'SBVT'));
      const texto = JSON.stringify(tabelas);
      assert.doesNotMatch(texto, /[\w.+-]+@[\w-]+\.[\w.]+/, 'e-mail');
      assert.doesNotMatch(texto, /\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/, 'CPF ou CNPJ');
      assert.doesNotMatch(texto, /\(\d{2}\)\s?9?\d{4}-?\d{4}/, 'telefone');
    });

    test('as cotas de cada aeronave somam 100; as referências usadas existem', () => {
      for (const a of tabelas.aeronaves) {
        assert.equal(tabelas.cotas.filter(c => c.aeronave_id === a.id).reduce((s, c) => s + c.percentual, 0), 100, a.matricula);
      }
      const modelos = new Set(REFERENCIAS.modelos_de_aeronave.map(m => m.codigo));
      assert.ok(tabelas.aeronaves.every(a => modelos.has(a.modelo)));
      const aerodromos = new Set(REFERENCIAS.aerodromos.map(a => a.icao));
      assert.ok(tabelas.pernas.every(p => aerodromos.has(p.origem) && aerodromos.has(p.destino)));
      const tipos = new Map(REFERENCIAS.tipos_de_documento.map(t => [t.codigo, t.aplica_a]));
      assert.ok(tabelas.documentos_da_aeronave.every(d => tipos.get(d.tipo) === 'aeronave'));
      assert.ok(tabelas.documentos_do_piloto.every(d => tipos.get(d.tipo) === 'piloto'));
      const categorias = new Set(REFERENCIAS.categorias_de_custo.map(c => c.codigo));
      assert.ok(tabelas.lancamentos.every(l => categorias.has(l.categoria)) && tabelas.orcamentos.every(o => categorias.has(o.categoria)));
    });

    test('as viagens: as pernas em ordem, de SBVT a SBVT; uma aeronave numa viagem por vez; o passado com os calços', () => {
      const porAeronave = new Map();
      for (const v of viagens.values()) {
        const pernas = pernasDa.get(v.id);
        assert.ok(pernas?.length >= 2, v.id);
        assert.equal(pernas[0].origem, 'SBVT');
        assert.equal(pernas.at(-1).destino, 'SBVT');
        pernas.forEach((p, i) => {
          assert.ok(p.chegada_prevista > p.partida_prevista);
          if (i) assert.ok(p.partida_prevista >= pernas[i - 1].chegada_prevista);
          assert.equal(p.origem, i ? pernas[i - 1].destino : 'SBVT');
        });
        const dia = pernas[0].partida_prevista.slice(0, 10);
        assert.equal(v.situacao === 'realizado' || v.situacao === 'cancelado', dia < hoje, `${v.situacao} em ${dia}`);
        assert.equal(Boolean(v.motivo_do_cancelamento), v.situacao === 'cancelado');
        for (const p of pernas) assert.equal(Boolean(p.calco_saida && p.calco_chegada), v.situacao === 'realizado');
        if (v.situacao === 'cancelado') continue;
        const chave = `${v.aeronave_id}:${dia}`;
        assert.ok(!porAeronave.has(chave), chave);
        porAeronave.set(chave, v);
      }
    });

    test('a tripulação: a mínima de cada aeronave (as viagens abertas são só as dos cenários), um comandante, habilitada, com o CMA em dia e fora das folgas', () => {
      const abertas = new Set(cenariosDaDemonstracao(hoje).viagens.filter(v => v.aberta).map(v => `${v.matricula}:${v.data}`));
      const aeronaves = porId('aeronaves');
      const exigidas = REFERENCIAS.habilitacoes_exigidas_por_modelo;
      const habilitado = new Set(tabelas.habilitacoes_do_piloto.map(h => `${h.piloto_id}:${h.habilitacao}`));
      const validade = new Map(tabelas.habilitacoes_do_piloto.map(h => [`${h.piloto_id}:${h.habilitacao}`, h.validade]));
      const cma = new Map(tabelas.documentos_do_piloto.filter(d => d.tipo === 'cma').map(d => [d.piloto_id, d.validade]));
      for (const v of viagens.values()) {
        const crew = tabelas.tripulantes.filter(t => t.viagem_id === v.id);
        if (v.situacao === 'cancelado') { assert.equal(crew.length, 0); continue; }
        const aeronave = aeronaves.get(v.aeronave_id);
        if (abertas.has(`${aeronave.matricula}:${pernasDa.get(v.id)[0].partida_prevista.slice(0, 10)}`)) { assert.equal(crew.length, 0); continue; }
        assert.equal(crew.length, aeronave.tripulacao_minima, v.id);
        assert.equal(crew.filter(t => t.funcao === 'comandante').length, 1);
        const dia = pernasDa.get(v.id)[0].partida_prevista.slice(0, 10);
        for (const t of crew) {
          assert.ok(t.escalado_em.slice(0, 10) < hoje && t.escalado_em.slice(0, 10) < dia, 'escalado antes');
          for (const { habilitacao } of exigidas.filter(e => e.modelo === aeronave.modelo)) {
            assert.ok(habilitado.has(`${t.piloto_id}:${habilitacao}`) && validade.get(`${t.piloto_id}:${habilitacao}`) >= dia, `${habilitacao} em ${dia}`);
          }
          assert.ok(cma.get(t.piloto_id) >= dia);
          assert.ok(!tabelas.ausencias_do_piloto.some(a => a.piloto_id === t.piloto_id && a.de <= dia && dia <= a.ate), `ausente em ${dia}`);
        }
      }
    });

    test('a Lei 13.475: jornada até 11 h e voo até 9h30 por jornada, repouso de 12 h, até 80 h no mês, 8 folgas no mês e nunca 7 dias sem folga', () => {
      const jornadas = new Map();
      for (const t of tabelas.tripulantes) {
        const pernas = pernasDa.get(t.viagem_id);
        const inicio = Date.parse(pernas[0].partida_prevista) - 30 * 6e4;
        const fim = Date.parse(pernas.at(-1).chegada_prevista) + 30 * 6e4;
        const voo = pernas.reduce((s, p) => s + minutosEntre(p.partida_prevista, p.chegada_prevista), 0);
        assert.ok((fim - inicio) / 6e4 <= 11 * 60);
        assert.ok(voo <= 9 * 60 + 30);
        jornadas.set(t.piloto_id, [...(jornadas.get(t.piloto_id) || []), { inicio, fim, voo, dia: pernas[0].partida_prevista.slice(0, 10) }]);
      }
      for (const [piloto, lista] of jornadas) {
        lista.sort((a, b) => a.inicio - b.inicio);
        const porMes = {};
        lista.forEach((j, i) => {
          if (i) assert.ok(j.inicio - lista[i - 1].fim >= 12 * 3600e3, `repouso de ${piloto} em ${j.dia}`);
          porMes[j.dia.slice(0, 7)] = (porMes[j.dia.slice(0, 7)] || 0) + j.voo;
        });
        for (const [mes, minutos] of Object.entries(porMes)) assert.ok(minutos <= 80 * 60, `${mes}: ${minutos / 60} h`);
      }
      const inicio = tabelas.ausencias_do_piloto.reduce((m, a) => (a.de < m ? a.de : m), '9999');
      const fim = tabelas.ausencias_do_piloto.reduce((m, a) => (a.ate > m ? a.ate : m), '0000');
      for (const piloto of tabelas.pilotos) {
        const livres = new Set();
        for (const a of tabelas.ausencias_do_piloto.filter(x => x.piloto_id === piloto.id)) {
          for (let d = a.de; d <= a.ate; d = somarDias(d, 1)) livres.add(d);
        }
        // Os meses antes do de hoje: os cenários tiram folgas do mês de hoje em diante (o que a escala confere lá é a regra)
        let seguidos = 0;
        const porMes = {};
        for (let d = inicio; d < primeiroDoMes(hoje) && d <= fim; d = somarDias(d, 1)) {
          seguidos = livres.has(d) ? 0 : seguidos + 1;
          assert.ok(seguidos <= 6, `${piloto.nome}: 7 dias sem folga até ${d}`);
          if (livres.has(d)) {
            const m = (porMes[d.slice(0, 7)] ||= { folgas: 0, fimDeSemana: 0 });
            m.folgas++;
            if (diaDaSemana(d) === 6 && livres.has(somarDias(d, 1))) m.fimDeSemana++;
          }
        }
        // Os meses inteiros (o primeiro do período pode estar cortado)
        const meses = Object.keys(porMes).sort().slice(1);
        for (const mes of meses) {
          assert.ok(porMes[mes].folgas >= 8, `${piloto.nome} em ${mes}: ${porMes[mes].folgas} folgas`);
          assert.ok(porMes[mes].fimDeSemana >= 1, `${piloto.nome} em ${mes}: sem sábado e domingo seguidos`);
        }
      }
    });

    test('os custos: competência no dia 1º; o que venceu antes de hoje está pago (fora a conta vencida do cenário 9); o reembolso só do que o operador pagou', () => {
      const vencidas = [];
      for (const l of tabelas.lancamentos) {
        assert.match(l.competencia, /^\d{4}-\d{2}-01$/);
        assert.ok(l.valor > 0);
        if (l.vencimento < hoje && !l.pago_em) vencidas.push(l);
        else if (l.vencimento < hoje) assert.ok(l.pago_em < hoje, l.descricao);
        else assert.equal(l.pago_em, null);
        if (l.reembolsado_em) assert.ok(!l.pago_pelo_proprietario && l.reembolsado_em > l.pago_em && l.reembolsado_em < hoje);
      }
      assert.equal(vencidas.length, 1);
    });
  });
}

test('nada da escola: nenhuma matrícula ou nome da demonstração está nos dados de teste do ACPM', () => {
  const doAcpm = readFileSync(new URL('../../helpers/estado.js', import.meta.url), 'utf8');
  for (const { matricula } of FROTA) assert.ok(!doAcpm.includes(matricula) && !doAcpm.includes(matricula.replace('-', '')), matricula);
  for (const { nome } of PILOTOS) assert.ok(!doAcpm.includes(nome), nome);
  for (const { nome } of [...PROPRIETARIOS, ...FORNECEDORES]) assert.ok(!doAcpm.includes(nome), nome);
});

test('os pilotos voam de 20 a 50 horas num mês inteiro, e o volume de dados fica em menos de 2 MB', () => {
  const tabelas = geradas.get('2026-12-16');
  const horas = {};
  for (const t of tabelas.tripulantes) {
    const pernas = tabelas.pernas.filter(p => p.viagem_id === t.viagem_id);
    const mes = pernas[0].partida_prevista.slice(0, 7);
    if (mes !== '2026-10') continue;
    horas[t.piloto_id] = (horas[t.piloto_id] || 0) + pernas.reduce((s, p) => s + minutosEntre(p.partida_prevista, p.chegada_prevista), 0) / 60;
  }
  assert.equal(Object.keys(horas).length, PILOTOS.length);
  for (const h of Object.values(horas)) assert.ok(h >= 20 && h <= 50, `${h} h`);
  assert.ok(JSON.stringify(tabelas).length < 2e6);
});
