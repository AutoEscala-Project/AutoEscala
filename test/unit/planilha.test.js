// Planilha da escala no modelo do aeroclube (o Excel do lançamento no CAVOK): o modelo, as linhas de cada bloco (os
// horários do dia), onde cada voo cai e o arquivo montado. O arquivo é conferido por um leitor de fora
// (test/helpers/xlsx.js), que não usa o código da exportação, e as linhas esperadas também saem por fora
// (test/helpers/linhas-da-planilha.js)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLOCOS, GROUND, MODELO_DA_PLANILHA, horariosDoPa34, layoutDoDia, inserirLinhas, conferirModeloSuportado, linhasDoTexto, planilhaDaEscala,
  preencherModelo, montarPlanilha, rotuloDoRecurso, nomeDaPlanilha
} from '../../js/planilha.js';
import { lerZip } from '../../js/zip.js';
import { FROTA_INICIAL } from '../../js/frota.js';
import { runAllocationEngine } from '../../js/engine.js';
import { intervaloEfetivo } from '../../js/status.js';
import { HORARIOS_INICIAIS, HORARIOS_PADRAO, DE_30_EM_30 } from '../../js/horarios.js';
import { fechamentosDoEstado } from '../../js/fechamentos.js';
import { gerarCenario, mulberry32 } from '../helpers/cenarios.js';
import { comExemplo } from '../helpers/exemplo.js';
import { estadoSintetico } from '../helpers/estado.js';
import { abrirZip, lerPlanilha, problemaNoXml, conferirEstrutura, conferirConteudo, horarioDoRotulo, fundoDoEstilo, quebraLinhas, VERMELHO } from '../helpers/xlsx.js';
import { linhasEsperadas } from '../helpers/linhas-da-planilha.js';

const MODELO = new Uint8Array(readFileSync(new URL('../../modelos/escala-cavok.xlsx', import.meta.url)));
const ARQUIVOS_DO_MODELO = abrirZip(MODELO);
const DO_MODELO = lerPlanilha(ARQUIVOS_DO_MODELO);
const FOLHA_DO_MODELO = ARQUIVOS_DO_MODELO.get('xl/worksheets/sheet1.xml').toString('utf8');
const h = t => +t.slice(0, 2) * 60 + +t.slice(3);
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const voo = (r, eqType, inicio, fim, extra = {}) => ({
  fKey: `${r}_${inicio}_${extra.s || 'Ana'}`, r, eqType, a: h(inicio), b: h(fim), s: 'Ana', ins: 'Bruno', mis: 'Voo Local',
  isGround: false, status: 'Confirmado', ...extra
});
const ground = (s, inicio, fim, extra = {}) => voo('SALA-GROUND', 'Sala Ground', inicio, fim, { s, mis: 'Ground C152', isGround: true, classKey: 'g1', ...extra });
const escala = (out, revisao = {}) => ({ out, al: [], tot: out.length, revisao });
const estado = (extra = {}) => ({ frota: FROTA_INICIAL, av: {}, fStatus: {}, fObs: {}, ...extra });
const celulas = (out, est = estado(), revisao) => planilhaDaEscala(escala(out, revisao), est, '2026-11-13').celulas;
const atrasado = (o, novoInicio) => ({ fStatus: { [o.fKey]: 'Atrasado' }, fObs: { [o.fKey]: { novoInicio: h(novoInicio) } } });
const seguinte = c => (c === 'Z' ? 'AA' : String.fromCharCode(c.charCodeAt(0) + 1));
const textos = arquivos => Object.fromEntries([...arquivos].filter(([n]) => /\.(xml|rels)$/.test(n)).map(([n, b]) => [n, b.toString('utf8')]));
const mesclagensDe = folha => [...folha.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)].map(([, c1, l1, c2, l2]) => ({ c1, l1: +l1, c2, l2: +l2 }));
const mesclagens = mesclagensDe(FOLHA_DO_MODELO);
const numero = c => [...c].reduce((t, l) => t * 26 + l.charCodeAt(0) - 64, 0);
const dentroDeMesclagem = ref => {
  const [, c, l] = /^([A-Z]+)(\d+)$/.exec(ref);
  return mesclagens.find(m => numero(c) >= numero(m.c1) && numero(c) <= numero(m.c2) && +l >= m.l1 && +l <= m.l2);
};
// As linhas de horário de cada bloco no modelo (as do dia; o PA-34 tem 9) e os horários que o modelo traz nelas
const { faixas: FAIXAS, horarios: HORARIOS_DO_MODELO } = MODELO_DA_PLANILHA;
const linhasNoModelo = bloco => HORARIOS_DO_MODELO[bloco.id].map((_, i) => FAIXAS[bloco.faixa].primeira + i);
const linhasDoGround = HORARIOS_DO_MODELO.sim.map((_, i) => FAIXAS.simGround.primeira + i);
// Com os horários padrão (oito por categoria, o 13:40 a mais que o modelo), uma linha a mais em cada faixa
const PADRAO = [{ antesDe: 12, copiar: 11, n: 1 }, { antesDe: 25, copiar: 24, n: 1 }, { antesDe: 40, copiar: 39, n: 1 }];
const SETE = HORARIOS_PADRAO.filter(m => m !== h('13:40'));
const comSete = { ...HORARIOS_INICIAIS, C152: SETE, C172: SETE, sim: SETE, ground: SETE };

describe('O modelo da planilha', () => {
  it('os blocos do código são os da planilha: matrículas, Aluno/Instrutor em cada par e os horários dos rótulos', () => {
    const c = DO_MODELO.celulas;
    for (const bloco of BLOCOS) {
      assert.equal(bloco.modelo.length, bloco.colunas.length);
      bloco.colunas.forEach((col, i) => {
        if (!bloco.tipos.includes('Sim. Mono')) assert.equal(c[`${col}${bloco.linhaDaMatricula}`].trim(), bloco.modelo[i], `${col}${bloco.linhaDaMatricula}`);
        assert.equal(c[`${col}${bloco.linhaDaMatricula + 1}`], 'Aluno', `${col}${bloco.linhaDaMatricula + 1}`);
        assert.equal(c[`${seguinte(col)}${bloco.linhaDaMatricula + 1}`], 'Instrutor', `${seguinte(col)}${bloco.linhaDaMatricula + 1}`);
      });
      const colunaDosRotulos = bloco.colunaDosHorarios || 'A';
      linhasNoModelo(bloco).forEach((l, i) => {
        assert.equal(horarioDoRotulo(c[`${colunaDosRotulos}${l}`]), HORARIOS_DO_MODELO[bloco.id][i], `${colunaDosRotulos}${l}: "${c[`${colunaDosRotulos}${l}`]}"`);
      });
    }
    assert.deepEqual(HORARIOS_DO_MODELO.c152.map(hm), ['06:30', '08:20', '10:10', '11:30', '12:40', '14:30', '16:20'], 'os sete horários do modelo');
    assert.equal(c.A9, 'ALMOÇO (11:30 - 12:30)', 'o rótulo do almoço continua no modelo (a planilha escreve "11:30 às 12:30")');
    assert.deepEqual(['B32', 'F32', 'J32'].map(r => c[r]), ['SIM A - MNTE', 'SIM C - MNTE', 'SIM E - MLTE']);
    const temas = { 'Ground C152': 'CESSNA 152', 'Ground C172': 'CESSNA 172', 'Ground PA-34': 'SENECA', 'Ground Navegação': 'NAVEGAÇÃO' };
    for (const [mis, col] of Object.entries(GROUND.colunas)) {
      assert.equal(c[`${col}32`], temas[mis]);
      assert.deepEqual([c[`${col}33`], c[`${seguinte(col)}33`]], ['Aluno', 'Instrutor']);
    }
    assert.equal(c.A26.trim(), 'NOTURNO');
    assert.equal(c.A27, 'DECOLAR ATÉ 17:00', 'o lembrete fica fora das linhas de horário');
    // As linhas copiadas para as inseridas são do meio da faixa (sem a borda grossa de baixo), e as inseridas entram antes
    // da última linha do dia (a da borda)
    for (const f of Object.values(FAIXAS)) {
      assert.equal(f.antesDe, f.primeira + 6);
      assert.equal(f.copiar, f.antesDe - 1);
      assert.doesNotMatch(new RegExp(`<row r="${f.copiar}"[^>]*>`).exec(FOLHA_DO_MODELO)[0], /thickBot/);
      assert.match(new RegExp(`<row r="${f.antesDe}"[^>]*>`).exec(FOLHA_DO_MODELO)[0], /thickBot="1"/);
    }
  });

  it('as células que a exportação escreve são a primeira célula da mesclagem (o resto não aparece no Excel)', () => {
    const escritas = ['V31', 'V34', 'V39', 'A41',
      ...BLOCOS.flatMap(b => b.colunas.flatMap(col => [`${col}${b.linhaDaMatricula}`, ...linhasNoModelo(b).map(l => `${col}${l}`)])),
      ...BLOCOS.flatMap(b => linhasNoModelo(b).map(l => `${b.colunaDosHorarios || 'A'}${l}`)),
      ...Object.values(GROUND.colunas).flatMap(col => linhasDoGround.map(l => `${col}${l}`))];
    for (const ref of escritas) {
      const m = dentroDeMesclagem(ref);
      assert.ok(!m || `${m.c1}${m.l1}` === ref, `${ref} está no meio da mesclagem ${m && `${m.c1}${m.l1}:${m.c2}${m.l2}`}`);
      assert.ok(ref in DO_MODELO.celulas, `${ref} não existe no XML do modelo`);
    }
  });

  it('o modelo está limpo: sem nomes, sem REVISÃO, sem matrícula em vermelho, com os horários do PA-34 de sempre', () => {
    const c = DO_MODELO.celulas;
    for (const b of BLOCOS) {
      for (const col of b.colunas) {
        for (const l of linhasNoModelo(b)) for (const ref of [`${col}${l}`, `${seguinte(col)}${l}`]) assert.ok(['', '-'].includes(c[ref]), `${ref}: "${c[ref]}"`);
        for (const ref of [`${col}${b.linhaDaMatricula}`, `${seguinte(col)}${b.linhaDaMatricula}`]) {
          assert.notEqual(fundoDoEstilo(ARQUIVOS_DO_MODELO, DO_MODELO.estilos[ref]), VERMELHO, `${ref} em vermelho`);
        }
      }
    }
    for (const col of Object.values(GROUND.colunas)) for (const l of linhasDoGround) assert.equal(c[`${col}${l}`], '');
    assert.ok(!Object.values(c).includes('REVISÃO'));
    assert.equal(c.A41, '');
    assert.deepEqual(conferirEstrutura(ARQUIVOS_DO_MODELO, ARQUIVOS_DO_MODELO), [], 'o próprio modelo é consistente');
  });

  it('o preenchimento acha todas as células que pode escrever (nenhuma falta no XML)', () => {
    const todas = { V31: 'X', V34: 'X', V39: 'X', A41: 'X' };
    for (const b of BLOCOS) {
      for (const col of b.colunas) [b.linhaDaMatricula, ...linhasNoModelo(b)].forEach(l => { todas[`${col}${l}`] = 'X'; todas[`${seguinte(col)}${l}`] = 'X'; });
      linhasNoModelo(b).forEach(l => { todas[`${b.colunaDosHorarios || 'A'}${l}`] = '07:00 ás 08:00'; });
    }
    Object.values(GROUND.colunas).forEach(col => linhasDoGround.forEach(l => { todas[`${col}${l}`] = 'X'; todas[`${seguinte(col)}${l}`] = 'X'; }));
    const vermelhas = BLOCOS.flatMap(b => b.colunas.flatMap(col => [`${col}${b.linhaDaMatricula}`, `${seguinte(col)}${b.linhaDaMatricula}`]));
    assert.doesNotThrow(() => preencherModelo(textos(ARQUIVOS_DO_MODELO), { aba: 'x', celulas: todas, vermelhas }));
  });

  it('o modelo que mudou de um jeito que a inserção de linhas não acompanha (fórmulas, nomes, formatação condicional…) para a montagem', () => {
    const arquivos = textos(ARQUIVOS_DO_MODELO);
    assert.doesNotThrow(() => conferirModeloSuportado(arquivos['xl/worksheets/sheet1.xml'], arquivos['xl/workbook.xml']));
    const naFolha = ['<f>SUM(A1)</f>', '<conditionalFormatting sqref="A1"/>', '<dataValidations count="0"/>', '<hyperlinks/>', '<drawing r:id="x"/>',
      '<legacyDrawing r:id="x"/>', '<tableParts count="0"/>', '<rowBreaks count="0"/>', '<autoFilter ref="A1"/>'];
    for (const marca of naFolha) {
      const folha = arquivos['xl/worksheets/sheet1.xml'].replace('</worksheet>', `${marca}</worksheet>`);
      assert.throws(() => conferirModeloSuportado(folha, arquivos['xl/workbook.xml']), /O modelo da planilha mudou/, marca);
      assert.throws(() => preencherModelo({ ...arquivos, 'xl/worksheets/sheet1.xml': folha }, planilhaDaEscala(escala([]), estado(), '2026-11-13')), /O modelo da planilha mudou/, marca);
    }
    const comNome = arquivos['xl/workbook.xml'].replace('</workbook>', '<definedNames><definedName name="_xlnm.Print_Area">x</definedName></definedNames></workbook>');
    assert.throws(() => conferirModeloSuportado(arquivos['xl/worksheets/sheet1.xml'], comNome), /O modelo da planilha mudou/);
  });
});

describe('A inserção de linhas na planilha', () => {
  // Uma folha pequena: a linha 2 é copiada para antes da 3 (a da borda grossa)
  const folha = '<worksheet><dimension ref="A1:C5"/><sheetData>' +
    '<row r="1" spans="1:3"><c r="A1" s="1" t="s"><v>0</v></c></row>' +
    '<row r="2" spans="1:3" ht="30" customHeight="1"><c r="A2" s="2" t="inlineStr"><is><t>x</t></is></c><c r="B2" s="3"/><c r="C2" s="3"><v>7</v></c></row>' +
    '<row r="3" spans="1:3" thickBot="1"><c r="A3" s="4"><v>5</v></c></row>' +
    '<row r="5" spans="1:3"><c r="C5" s="5"/></row>' +
    '</sheetData><mergeCells count="4"><mergeCell ref="A1:C1"/><mergeCell ref="B2:C2"/><mergeCell ref="A2:A3"/><mergeCell ref="A5:B5"/></mergeCells><pageMargins left="1"/></worksheet>';

  it('empurra as linhas e as células de baixo, copia a linha sem os valores, estica e copia as mesclagens, e acerta as contagens', () => {
    assert.equal(inserirLinhas(folha, { antesDe: 3, copiar: 2, n: 2 }),
      '<worksheet><dimension ref="A1:C7"/><sheetData>' +
      '<row r="1" spans="1:3"><c r="A1" s="1" t="s"><v>0</v></c></row>' +
      '<row r="2" spans="1:3" ht="30" customHeight="1"><c r="A2" s="2" t="inlineStr"><is><t>x</t></is></c><c r="B2" s="3"/><c r="C2" s="3"><v>7</v></c></row>' +
      '<row r="3" spans="1:3" ht="30" customHeight="1"><c r="A3" s="2"/><c r="B3" s="3"/><c r="C3" s="3"/></row>' +
      '<row r="4" spans="1:3" ht="30" customHeight="1"><c r="A4" s="2"/><c r="B4" s="3"/><c r="C4" s="3"/></row>' +
      '<row r="5" spans="1:3" thickBot="1"><c r="A5" s="4"><v>5</v></c></row>' +
      '<row r="7" spans="1:3"><c r="C7" s="5"/></row>' +
      '</sheetData><mergeCells count="6"><mergeCell ref="A1:C1"/><mergeCell ref="B2:C2"/><mergeCell ref="A2:A5"/><mergeCell ref="A7:B7"/>' +
      '<mergeCell ref="B3:C3"/><mergeCell ref="B4:C4"/></mergeCells><pageMargins left="1"/></worksheet>');
    assert.equal(inserirLinhas(folha, { antesDe: 3, copiar: 2, n: 0 }), folha, 'nenhuma linha: a folha como está');
    assert.throws(() => inserirLinhas(folha, { antesDe: 3, copiar: 4, n: 1 }), /A linha 4 não existe no modelo da planilha/);
  });

  it('no modelo, as três faixas de baixo para cima: o quadro OBSERVAÇÕES e o ano esticam, o T:U do PA-34 é copiado, a última linha desce', () => {
    let saida = FOLHA_DO_MODELO;
    for (const i of [...PADRAO].reverse()) saida = inserirLinhas(saida, { ...i, n: 2 });
    assert.equal(problemaNoXml(saida), null);
    const refs = mesclagensDe(saida).map(m => `${m.c1}${m.l1}:${m.c2}${m.l2}`);
    for (const ref of ['N19:S31', 'V43:AA46', 'V38:AA42', 'V35:AA37', 'A47:Y47', 'T26:U26', 'T27:U27', 'T28:U28', 'T31:U31', 'A1:AA2', 'A18:A20']) assert.ok(refs.includes(ref), ref);
    assert.ok(!refs.includes('N17:S27') && !refs.includes('V39:AA40') && !refs.includes('A41:Y41'));
    assert.equal(+/<mergeCells count="(\d+)"/.exec(saida)[1], refs.length);
    assert.equal(refs.length, mesclagens.length + 2, 'as duas linhas copiadas da 24 levam o T:U delas');
    assert.match(saida, /<dimension ref="A1:AC71"\/>/);
    // A linha copiada não leva o texto: na faixa dos simuladores, o "-" do modelo só fica nas linhas que já tinham
    const lida = lerPlanilha(new Map([...ARQUIVOS_DO_MODELO, ['xl/worksheets/sheet1.xml', Buffer.from(saida)]]));
    assert.deepEqual([lida.celulas.A12, lida.celulas.A13, lida.celulas.D43, lida.celulas.D44, lida.celulas.T27], ['', '', '-', '', '']);
    assert.deepEqual([lida.estilos.A12, lida.estilos.T27, lida.estilos.T28], [DO_MODELO.estilos.A11, DO_MODELO.estilos.T24, DO_MODELO.estilos.T24]);
    assert.equal(lida.celulas.A14.trim(), '16:20 às 17:20', 'a última linha do dia desce, com a borda');
    assert.match(/<row r="14"[^>]*>/.exec(saida)[0], /thickBot="1"/);
  });
});

describe('As linhas de cada bloco seguem os horários do dia', () => {
  it('com os horários padrão, a linha das 13:40 aparece nas três faixas, e o voo das 13:40 fica na linha dele', () => {
    const p = planilhaDaEscala(escala([voo('PP-LJV', 'C152', '13:40', '14:40'), voo('PP-ABP', 'C172', '13:40', '14:40', { s: 'Bia' }), voo('SIM-MONO-A', 'Sim. Mono', '13:40', '14:40', { s: 'Caio', mis: 'Simulador' })]), estado(), '2026-11-13');
    const c = p.celulas;
    assert.deepEqual(p.inserir, PADRAO);
    assert.deepEqual([6, 7, 8, 9, 10, 11, 12, 13].map(l => c[`A${l}`]),
      ['06:30 às 07:30', '08:20 às 09:20', '10:10 às 11:10', '11:30 às 12:30', '12:40 às 13:40', '13:40 às 14:40', '14:30 às 15:30', '16:20 às 17:20']);
    assert.deepEqual([c.B11, c.C11, c.B10], ['Ana', 'Bruno', ''], 'na linha dela, sem o horário ao lado');
    assert.equal(c.B12, '', 'pousa 10 min depois das 14:30: a linha das 14:30 não repete o voo das 13:40');
    assert.deepEqual([c.A20, c.A25, c.A27, c.B18, c.B25], ['06:30 às 07:30', '13:40 às 14:40', '16:20 às 17:20', 'PP-ABP', 'Bia']);
    assert.equal(c.A28, undefined, 'a linha NOTURNO fica como no modelo (só desce)');
    assert.deepEqual([c.T20, c.T28, c.T29], ['06:30 ás 07:30', '16:00 ás 17:00', ''], 'o PA-34 com os nove do modelo e uma linha vazia no fim');
    assert.deepEqual([c.A36, c.A41, c.A43, c.B34, c.B41], ['06:30 às 07:30', '13:40 às 14:40', '16:20 às 17:20', 'SIM A - MNTE', 'Caio']);
    assert.deepEqual([c.V33, c.V36, c.V41], ['NOVEMBRO', '13', '2026'], 'o quadro da data desce');
  });

  it('o estado sem os horários do cadastro usa os iniciais (oito por categoria), como o motor', () => {
    assert.deepEqual(planilhaDaEscala(escala([]), { av: {}, fStatus: {}, fObs: {} }, '2026-11-13').inserir, PADRAO);
    assert.deepEqual(layoutDoDia([], FROTA_INICIAL, {}).c152, HORARIOS_PADRAO);
  });

  it('as 12:40–17:30 fechadas para todos: 4 linhas e 3 vazias em cada bloco; a NOTURNO continua (o Noturno não é da lista)', () => {
    const fechamentos = [{ de: h('12:40'), ate: h('17:30') }];
    const p = planilhaDaEscala(escala([voo('PP-AJS', 'C172', '17:30', '18:30', { mis: 'Noturno' })]), estado({ fechamentos }), '2026-11-13');
    const c = p.celulas;
    assert.deepEqual(p.inserir, []);
    assert.deepEqual([6, 7, 8, 9, 10, 11, 12].map(l => c[`A${l}`]), ['06:30 às 07:30', '08:20 às 09:20', '10:10 às 11:10', '11:30 às 12:30', 'FECHADO 12:40–17:30', '', ''],
      'a primeira linha vazia diz o que fechou (não é uma linha para escrever à mão)');
    assert.deepEqual([c.B10, c.C12], ['', ''], 'as linhas vazias ficam limpas');
    assert.deepEqual([c.A22, c.A23, c.A24, c.A25, c.D26, c.E26], ['11:30 às 12:30', 'FECHADO 12:40–17:30', '', '', 'Ana', 'Bruno']);
    assert.deepEqual([19, 20, 21, 22, 23, 24, 25, 26, 27].map(l => c[`T${l}`]),
      ['06:30 ás 07:30', '07:30 ás 08:30', '08:30 ás 09:30', '10:00 ás 11:00', '11:00 ás 12:00', '12:00 ás 13:00', 'FECHADO 12:40–17:30', '', '']);
    assert.deepEqual([c.A37, c.A38, c.A39, c.A40, c.D38, c.E40, c.H40], ['11:30 às 12:30', 'FECHADO 12:40–17:30', '', '', '-', '-', ''], 'o simulador que não existe fica com "-" também nas vazias');
    assert.deepEqual(p.quebrar, ['A10', 'A23', 'T25', 'A38'], 'o aviso do fechamento quebra a linha na célula (cabe nas 2 linhas do modelo)');
    assert.deepEqual(p.alturas, {});
    assert.deepEqual([c.V31, c.V34, c.V39], ['NOVEMBRO', '13', '2026']);
  });

  it('o fechamento só do C152 muda só a primeira faixa', () => {
    const fechamentos = [{ de: h('06:30'), ate: h('10:00'), categorias: ['C152'] }];
    const p = planilhaDaEscala(escala([]), estado({ fechamentos }), '2026-11-13');
    assert.deepEqual(p.inserir, PADRAO.slice(1));
    assert.deepEqual([6, 7, 8, 9, 10, 11, 12].map(l => p.celulas[`A${l}`]),
      ['10:10 às 11:10', '11:30 às 12:30', '12:40 às 13:40', '13:40 às 14:40', '14:30 às 15:30', '16:20 às 17:20', 'FECHADO 06:30–10:00']);
    assert.deepEqual([p.celulas.A19, p.celulas.B17, p.celulas.A24, p.celulas.B33, p.celulas.A35], ['06:30 às 07:30', 'PP-ABP', '13:40 às 14:40', 'SIM A - MNTE', '06:30 às 07:30']);
  });

  it('tudo fechado num bloco e sem voo: a primeira linha diz FECHADO', () => {
    const fechamentos = [{ de: 0, ate: 1440, categorias: ['C152', 'PA-34', 'sim', 'ground'] }];
    const c = celulas([], estado({ fechamentos }));
    assert.deepEqual([c.A6, c.A7, c.T19, c.T20, c.A35, c.A36, c.A19], ['FECHADO', '', 'FECHADO', '', 'FECHADO', '', '06:30 às 07:30']);
  });

  it('a lista do C152 de 30 em 30 min (21 horários): 14 linhas a mais, e o voo de 1 h continua na linha seguinte, marcado', () => {
    const p = planilhaDaEscala(escala([voo('PP-LJV', 'C152', '07:00', '08:00')]), estado({ horarios: { ...HORARIOS_INICIAIS, C152: DE_30_EM_30 } }), '2026-11-13');
    assert.deepEqual(p.inserir, [{ antesDe: 12, copiar: 11, n: 14 }, ...PADRAO.slice(1)]);
    assert.deepEqual([p.celulas.A6, p.celulas.A7, p.celulas.A26, p.celulas.B7, p.celulas.B8, p.celulas.C8, p.celulas.B9], ['06:30 às 07:30', '07:00 às 08:00', '16:30 às 17:30', 'Ana', 'Ana (cont.)', 'Bruno', '']);
    assert.deepEqual([p.celulas.B31, p.celulas.B47, p.celulas.V46], ['PP-ABP', 'SIM A - MNTE', 'NOVEMBRO']);
  });

  it('o PA-34 com 12 decolagens diferentes: 3 linhas a mais na faixa, e o C172 fica com 3 linhas vazias antes da NOTURNO', () => {
    const doze = Array.from({ length: 12 }, (_, i) => h('06:30') + 50 * i);
    const out = doze.map((m, i) => voo(['PT-JOB', 'PT-KIW', 'PR-VOM'][i % 3], 'PA-34', hm(m), hm(m + 60), { s: `A${i}` }));
    const p = planilhaDaEscala(escala(out), estado({ horarios: comSete }), '2026-11-13');
    const c = p.celulas;
    assert.deepEqual(p.inserir, [{ antesDe: 25, copiar: 24, n: 3 }]);
    assert.deepEqual(Array.from({ length: 12 }, (_, i) => c[`T${19 + i}`]), doze.map(m => `${hm(m)} ás ${hm(m + 60)}`));
    assert.deepEqual([c.A25, c.A26, c.A27, c.A28, c.A29, c.A30], ['16:20 às 17:20', '', '', '', undefined, undefined], 'a NOTURNO (29) e o lembrete (30) descem');
    assert.deepEqual([c.V19, c.X20, c.Z30], ['A0', 'A1', 'A11']);
    assert.equal(c.B35, 'SIM A - MNTE');
  });

  it('o voo fixado fora da lista, ou num horário fechado depois, traz a linha dele de volta', () => {
    const fechamentos = [{ de: h('06:30'), ate: h('08:20'), categorias: ['C152'] }];
    const p = planilhaDaEscala(escala([voo('PR-VOB', 'C152', '09:00', '10:00'), voo('PR-VOC', 'C152', '06:30', '07:30', { s: 'Caio', mis: 'Voo Solo' })]), estado({ fechamentos }), '2026-11-13');
    assert.deepEqual([6, 7, 8, 9].map(l => p.celulas[`A${l}`]), ['06:30 às 07:30', '08:20 às 09:20', '09:00 às 10:00', '10:10 às 11:10']);
    assert.deepEqual([p.celulas.J6, p.celulas.H8, p.celulas.H7], ['Caio', 'Ana', '']);
  });

  it('o atraso não cria linha: das 08:20 para as 09:00, na linha das 08:20 com o horário novo; o C172 depois das 17:30, na NOTURNO', () => {
    const das0820 = voo('PR-VOB', 'C152', '08:20', '09:20'), tarde = voo('PP-ABP', 'C172', '16:20', '17:20', { s: 'Bia' });
    const p = planilhaDaEscala(escala([das0820, tarde]), estado({
      fStatus: { [das0820.fKey]: 'Atrasado', [tarde.fKey]: 'Atrasado' }, fObs: { [das0820.fKey]: { novoInicio: h('09:00') }, [tarde.fKey]: { novoInicio: h('17:40') } }
    }), '2026-11-13');
    assert.deepEqual(p.inserir, PADRAO);
    assert.deepEqual([p.celulas.A7, p.celulas.A8, p.celulas.H7, p.celulas.H8], ['08:20 às 09:20', '10:10 às 11:10', 'Ana (09:00–10:00)', '']);
    assert.deepEqual([p.celulas.B27, p.celulas.B28], ['', 'Bia (17:40–18:40)']);
  });

  it('a aula de Ground num horário que só o Ground tem: uma linha na faixa, vazia para os simuladores', () => {
    const p = planilhaDaEscala(escala([ground('Bia', '15:00', '16:30')]), estado({ horarios: { ...HORARIOS_INICIAIS, ground: [...HORARIOS_PADRAO, h('15:00')] } }), '2026-11-13');
    assert.deepEqual(p.inserir, [...PADRAO.slice(0, 2), { antesDe: 40, copiar: 39, n: 2 }]);
    assert.deepEqual([p.celulas.A43, p.celulas.L43, p.celulas.B43, p.celulas.D43, p.celulas.A44], ['15:00 às 16:00', 'Bia', '', '-', '16:20 às 17:20']);
  });

  it('o limite de 40 linhas por bloco: o horário que passa dele vai na última linha, com o horário real', () => {
    const cada10 = Array.from({ length: 64 }, (_, i) => h('06:30') + 10 * i);
    const p = planilhaDaEscala(escala([voo('PP-LJV', 'C152', '16:50', '17:50')]), estado({ horarios: { ...HORARIOS_INICIAIS, C152: cada10 } }), '2026-11-13');
    assert.deepEqual(p.inserir[0], { antesDe: 12, copiar: 11, n: 33 });
    assert.deepEqual([p.celulas.A45, p.celulas.B45, p.celulas.A46], ['13:00 às 14:00', 'Ana (16:50–17:50)', undefined]);
  });

  it('PA-34: a decolagem que a tabela não tem fica com a linha mais próxima livre; sem linha livre, ganha uma linha nova', () => {
    const modelo = HORARIOS_DO_MODELO.pa34;
    assert.deepEqual(modelo.map(hm), ['06:30', '07:30', '08:30', '10:00', '11:00', '12:00', '13:30', '14:30', '16:00']);
    assert.deepEqual(horariosDoPa34(modelo, [h('07:00'), h('09:30'), h('15:00')]).map(hm),
      ['07:00', '07:30', '08:30', '09:30', '11:00', '12:00', '13:30', '15:00', '16:00'], '07:00 empata entre 06:30 e 07:30: fica a mais cedo');
    assert.deepEqual(horariosDoPa34(modelo, []), modelo, 'sem voo, os horários do modelo');
    const dez = Array.from({ length: 10 }, (_, i) => h('06:30') + 30 * i);
    assert.deepEqual(horariosDoPa34(modelo, dez), dez, 'sem linha livre, a das 10:30 ganha uma linha (10 linhas)');
    assert.deepEqual(horariosDoPa34([], [h('09:00'), h('07:00')]).map(hm), ['07:00', '09:00'], 'sem horário do modelo aberto, só as decolagens');
    assert.deepEqual(horariosDoPa34(modelo, [h('07:00'), h('09:30'), h('15:00')], { vagas: 11 }).map(hm),
      ['06:30', '07:00', '07:30', '08:30', '09:30', '10:00', '11:00', '12:00', '13:30', '15:00', '16:00'], 'duas linhas vazias na faixa: as 07:00 e as 09:30 as usam; as 15:00 tomam as 14:30');
    assert.deepEqual(horariosDoPa34(modelo, [h('07:00'), h('09:30')], { vagas: 9, trocar: false }).map(hm),
      ['06:30', '07:00', '07:30', '08:30', '09:30', '10:00', '11:00', '12:00', '13:30', '14:30', '16:00'], 'sem trocar (a lista editada), a decolagem só soma uma linha');
    // A lista padrão (de 30 em 30 min) com as 10:00 fechadas: os nove do modelo, sem as 10:00
    const layout = layoutDoDia([], FROTA_INICIAL, { horarios: HORARIOS_INICIAIS, fechamentos: [{ de: h('10:00'), ate: h('10:30'), categorias: ['PA-34'] }] });
    assert.deepEqual(layout.pa34.map(hm), ['06:30', '07:30', '08:30', '11:00', '12:00', '13:30', '14:30', '16:00']);
    // A lista editada vale inteira (sem as 08:30, com as 10:00 fechadas): as linhas são os horários dela abertos
    const editada = layoutDoDia([], FROTA_INICIAL, { horarios: { ...HORARIOS_INICIAIS, 'PA-34': DE_30_EM_30.filter(m => m !== h('08:30') && m < h('12:00')) }, fechamentos: [{ de: h('10:00'), ate: h('10:30'), categorias: ['PA-34'] }] });
    assert.deepEqual(editada.pa34.map(hm), ['06:30', '07:00', '07:30', '08:00', '09:00', '09:30', '10:30', '11:00', '11:30']);
  });

  it('PA-34: a lista editada em Recursos › Horários desenha as linhas (sem horário do modelo, de hora em hora, com voo)', () => {
    const lista = ['07:15', '09:15', '11:15', '14:15'].map(h);
    const comLista = estado({ horarios: { ...HORARIOS_INICIAIS, 'PA-34': lista } });
    const semVoo = celulas([], comLista);
    assert.deepEqual([20, 21, 22, 23, 24].map(l => semVoo[`T${l}`]), ['07:15 ás 08:15', '09:15 ás 10:15', '11:15 ás 12:15', '14:15 ás 15:15', ''], 'nunca "FECHADO" com a lista aberta');
    const comVoo = celulas([voo('PT-JOB', 'PA-34', '09:15', '10:15')], comLista);
    assert.deepEqual([20, 21, 22, 23].map(l => comVoo[`T${l}`]), ['07:15 ás 08:15', '09:15 ás 10:15', '11:15 ás 12:15', '14:15 ás 15:15']);
    assert.deepEqual([comVoo.V21, comVoo.W21], ['Ana', 'Bruno']);
    const horaCheia = Array.from({ length: 10 }, (_, i) => h('07:00') + 60 * i);
    const p = planilhaDaEscala(escala([]), estado({ horarios: { ...HORARIOS_INICIAIS, 'PA-34': horaCheia } }), '2026-11-13');
    assert.deepEqual(p.inserir, PADRAO, 'dez horários: a linha a mais da faixa (a das 13:40 do C172) basta');
    assert.deepEqual(Array.from({ length: 10 }, (_, i) => p.celulas[`T${20 + i}`]), horaCheia.map(m => `${hm(m)} ás ${hm(m + 60)}`));
  });

  it('PA-34 na lista padrão: a decolagem fora do modelo usa a linha vazia da faixa antes de tomar a de um horário do modelo', () => {
    const c = celulas([voo('PT-JOB', 'PA-34', '07:00', '08:00')]);
    assert.deepEqual(Array.from({ length: 10 }, (_, i) => c[`T${20 + i}`]),
      ['06:30', '07:00', '07:30', '08:30', '10:00', '11:00', '12:00', '13:30', '14:30', '16:00'].map(t => `${t} ás ${hm(h(t) + 60)}`), 'as 06:30 continuam');
    assert.equal(c.V21, 'Ana');
    // Sem linha vazia (a segunda decolagem fora do modelo), toma a mais próxima sem decolagem, como a operadora faz à mão
    const d = celulas([voo('PT-JOB', 'PA-34', '07:00', '08:00'), voo('PT-KIW', 'PA-34', '16:30', '17:30', { s: 'Bia' })]);
    assert.deepEqual([d.T20, d.T21, d.T28, d.T29, d.X29], ['06:30 ás 07:30', '07:00 ás 08:00', '14:30 ás 15:30', '16:30 ás 17:30', 'Bia']);
  });
});

describe('Onde cada voo cai na planilha', () => {
  it('o voo no horário da linha: aluno e instrutor na coluna do avião', () => {
    const c = celulas([voo('PR-VOB', 'C152', '08:20', '09:20')]);
    assert.deepEqual([c.H4, c.H7, c.I7], ['PR-VOB', 'Ana', 'Bruno']);
  });

  it('o das 11:30 fica na linha "11:30 às 12:30" (a do almoço no modelo); o atrasado antes da primeira linha, na primeira', () => {
    const cedo = voo('PR-VOC', 'C152', '08:20', '09:20', { s: 'Caio' });
    const c = celulas([voo('PR-VOB', 'C152', '11:30', '12:30'), cedo], estado({ ...atrasado(cedo, '06:00') }));
    assert.deepEqual([c.A9, c.H9], ['11:30 às 12:30', 'Ana']);
    assert.equal(c.J6, 'Caio (06:00–07:00)');
  });

  it('a duração diferente da linha também mostra o horário (1 h no voo, 1h30 no Ground)', () => {
    const c = celulas([voo('PR-VOB', 'C152', '08:20', '09:50'), ground('Bia', '06:30', '08:00'), ground('Caio', '10:10', '11:10', { classKey: 'g2' })]);
    assert.equal(c.H7, 'Ana (08:20–09:50)');
    assert.equal(c.L36, 'Bia', 'o Ground de 1h30 na linha dele não leva horário');
    assert.equal(c.L38, 'Caio (10:10–11:10)');
  });

  it('PA-34 sem linha vazia na faixa: o horário da linha vira o do voo que a tabela não tem (a mais próxima sem decolagem), no formato do modelo', () => {
    const c = celulas([voo('PR-VOM', 'PA-34', '08:00', '09:00'), voo('PT-KIW', 'PA-34', '08:30', '09:30'), voo('PT-JOB', 'PA-34', '06:30', '07:30')], estado({ horarios: comSete }));
    assert.deepEqual([c.T19, c.T20, c.T21], ['06:30 ás 07:30', '08:00 ás 09:00', '08:30 ás 09:30'], 'a das 07:30 (livre) é a mais próxima das 08:00; a das 08:30 tem voo');
    assert.deepEqual([c.Z20, c.AA20, c.X21, c.V19], ['Ana', 'Bruno', 'Ana', 'Ana']);
  });

  it('PA-34: só a decolagem da escala desenha as linhas; o atrasado vai na linha anterior, com o horário novo', () => {
    const atrasa = voo('PR-VOM', 'PA-34', '08:30', '09:30');
    const p = planilhaDaEscala(escala([atrasa]), estado(atrasado(atrasa, '09:00')), '2026-11-13');
    assert.deepEqual([p.celulas.T22, p.celulas.T23, p.celulas.Z22], ['08:30 ás 09:30', '10:00 ás 11:00', 'Ana (09:00–10:00)']);
  });

  it('PA-34 com decolagens de 30 em 30 min: cada uma na linha dela', () => {
    const dez = Array.from({ length: 10 }, (_, i) => h('06:30') + 30 * i);
    const c = celulas(dez.map((m, i) => voo('PR-VOM', 'PA-34', hm(m), hm(m + 30), { s: `A${i}` })));
    assert.deepEqual([c.T27, c.Z27, c.Z28, c.Z29], ['10:00 ás 11:00', 'A7 (10:00–10:30)', 'A8 (10:30–11:00)', 'A9 (11:00–11:30)']);
  });

  it('o voo longo continua nas linhas até o pouso, com "(cont.)" no aluno', () => {
    const c = celulas([voo('PR-VOC', 'C152', '10:10', '16:10', { s: 'Yuri', ins: 'Tulio', mis: 'Navegação' })]);
    assert.equal(c.J8, 'Yuri (10:10–16:10)');
    assert.deepEqual([c.J9, c.J10, c.J11, c.J12, c.K9, c.K12], ['Yuri (cont.)', 'Yuri (cont.)', 'Yuri (cont.)', 'Yuri (cont.)', 'Tulio', 'Tulio']);
    assert.equal(c.J13, '', '16:20 já está livre');
  });

  it('a linha seguinte só repete o voo que fica nela pelo menos 30 min (ou metade dela, se for mais curta)', () => {
    // 06:30–08:30 pousa 10 min depois das 08:20; 10:10–12:00 fica 30 min na das 11:30; 12:40–14:00 fica 20 min na das 13:40
    const c = celulas([voo('PR-VOB', 'C152', '06:30', '08:30', { s: 'Ana' }), voo('PR-VOC', 'C152', '10:10', '12:00', { s: 'Bia' }), voo('PR-VOI', 'C152', '12:40', '14:00', { s: 'Caio' })]);
    assert.deepEqual([c.H6, c.H7], ['Ana (06:30–08:30)', '']);
    assert.deepEqual([c.J8, c.J9], ['Bia (10:10–12:00)', 'Bia (cont.)']);
    assert.deepEqual([c.L10, c.L11], ['Caio (12:40–14:00)', '']);
    // Linhas de 10 em 10 min: a metade de cada uma basta
    const cada10 = Array.from({ length: 7 }, (_, i) => h('06:30') + 10 * i);
    const d = celulas([voo('PP-LJV', 'C152', '06:30', '07:00')], estado({ horarios: { ...HORARIOS_INICIAIS, C152: cada10 } }));
    assert.deepEqual([6, 7, 8, 9].map(l => d[`B${l}`]), ['Ana (06:30–07:00)', 'Ana (cont.)', 'Ana (cont.)', '']);
  });

  it('a linha NOTURNO é a das 17:30 do C172: o Noturno vai nela, e o voo do dia ainda no ar às 17:30 também', () => {
    const c = celulas([
      voo('PP-AJS', 'C172', '17:30', '18:30', { mis: 'Noturno' }),
      voo('PR-BUL', 'C172', '17:30', '19:00', { mis: 'Noturno', s: 'Bia' }),
      voo('PR-CPL', 'C172', '16:20', '17:50', { mis: 'Navegação', s: 'Caio' })
    ]);
    assert.deepEqual([c.D28, c.E28], ['Ana', 'Bruno']);
    assert.equal(c.F28, 'Bia (17:30–19:00)');
    assert.deepEqual([c.H27, c.H28], ['Caio (16:20–17:50)', 'Caio (cont.)'], 'ainda no ar às 17:30: na NOTURNO, por pouco que seja');
    assert.equal(c.B29, undefined, 'a linha "DECOLAR ATÉ 17:00" fica como no modelo');
  });

  it('o cancelado não entra (nem nas linhas seguintes); o atrasado entra no horário novo; os outros status entram', () => {
    const atrasa = voo('PR-VOB', 'C152', '06:30', '07:30', { s: 'Caio' });
    const cancelado = voo('PR-VOB', 'C152', '10:10', '14:10', { s: 'Duda' });
    const semNovoHorario = voo('PR-VOC', 'C152', '06:30', '07:30', { s: 'Eva' });
    const outros = ['Pendente', 'Em Voo', 'Pousou'].map((s, i) => voo('PR-VOP', 'C152', ['06:30', '08:20', '10:10'][i], ['07:30', '09:20', '11:10'][i], { s }));
    const c = celulas([atrasa, cancelado, semNovoHorario, ...outros], estado({
      fStatus: { [atrasa.fKey]: 'Atrasado', [cancelado.fKey]: 'Cancelado', [semNovoHorario.fKey]: 'Atrasado', ...Object.fromEntries(outros.map(o => [o.fKey, o.s])) },
      fObs: { [atrasa.fKey]: { novoInicio: h('08:20') }, [cancelado.fKey]: { motivo: 'Meteorologia' } }
    }));
    assert.deepEqual([c.H6, c.H7, c.H8, c.H9, c.H10, c.H11], ['', 'Caio', '', '', '', '']);
    assert.equal(c.J6, 'Eva', 'atrasado sem a nova decolagem: no horário da escala');
    assert.deepEqual([c.N6, c.N7, c.N8], ['Pendente', 'Em Voo', 'Pousou']);
  });

  it('o Ground: a turma numa célula, na coluna do tema; o aluno atrasado sai da turma; o tema sem coluna vai para a última linha', () => {
    const turma = ['Ana', 'Caio', 'Duda'].map(n => ground(n, '08:20', '09:50', { mis: 'Ground Navegação' }));
    const c = celulas([...turma, ground('Eva', '06:30', '08:00', { mis: 'Ground XYZ', classKey: 'g9' })], estado({
      fStatus: { [turma[2].fKey]: 'Atrasado' }, fObs: { [turma[2].fKey]: { novoInicio: h('10:10') } }
    }));
    assert.deepEqual([c.R37, c.S37], ['Ana, Caio', 'Bruno']);
    assert.equal(c.R38, 'Duda', 'o atrasado no horário novo, sozinho (10:10–11:40 cabe na 1h30)');
    assert.match(c.A44, /Ground XYZ 06:30–08:00 Eva \(Bruno\)/);
  });

  it('dois voos na mesma célula (o atrasado na linha de outro) ficam separados por "/"; o instrutor repetido aparece uma vez', () => {
    const atrasa = voo('PP-LJV', 'C152', '08:20', '09:20', { s: 'Caio' });
    const c = celulas([voo('PP-LJV', 'C152', '12:40', '13:40'), atrasa], estado(atrasado(atrasa, '13:00')));
    assert.equal(c.B10, 'Ana / Caio (13:00–14:00)');
    assert.equal(c.C10, 'Bruno');
    assert.deepEqual([c.B11, c.B7], ['', ''], '13:00–14:00 fica só 20 min na das 13:40: não repete');
  });

  it('indisponível em vermelho (avião e simulador); REVISÃO nas linhas de horário livres depois da parada, inclusive a NOTURNO', () => {
    const p = planilhaDaEscala(escala([voo('PR-VOB', 'C152', '06:30', '07:30'), voo('PP-ABP', 'C172', '06:30', '07:30')],
      { 'PR-VOB': { paraAs: h('07:30') }, 'PP-ABP': { paraAs: h('07:30') }, 'PR-VOC': { paraAs: null } }),
    estado({ av: { 'PR-BTB': false, 'SIM-MONO-C': false } }), '2026-11-13');
    assert.deepEqual(p.vermelhas, ['D4', 'E4', 'F34', 'G34']);
    assert.equal(p.celulas.H6, 'Ana');
    assert.deepEqual([p.celulas.H7, p.celulas.I7, p.celulas.H13], ['REVISÃO', 'REVISÃO', 'REVISÃO']);
    assert.deepEqual([p.celulas.B20, p.celulas.B21, p.celulas.B28], ['Ana', 'REVISÃO', 'REVISÃO']);
    assert.equal(p.celulas.J6, '', 'sem parada, sem REVISÃO');
  });

  it('REVISÃO só nas linhas com horário (as vazias do fim do bloco ficam vazias)', () => {
    const p = planilhaDaEscala(escala([voo('PR-VOB', 'C152', '06:30', '07:30')], { 'PR-VOB': { paraAs: h('07:30') } }),
      estado({ fechamentos: [{ de: h('12:40'), ate: h('17:30') }] }), '2026-11-13');
    assert.deepEqual([7, 8, 9, 10, 11, 12].map(l => p.celulas[`H${l}`]), ['REVISÃO', 'REVISÃO', 'REVISÃO', '', '', '']);
  });

  it('a frota do cadastro: o avião novo ocupa a coluna de um que saiu; a coluna sem avião fica com "-"; sem coluna, a última linha', () => {
    const frota = FROTA_INICIAL.filter(f => !['PR-IGU', 'PT-JOB'].includes(f.reg)).concat({ reg: 'PR-NEW', tipo: 'C152' }, { reg: 'PR-ZZZ', tipo: 'C152' });
    const p = planilhaDaEscala(escala([voo('PR-NEW', 'C152', '06:30', '07:30'), voo('PR-ZZZ', 'C152', '06:30', '07:30', { s: 'Caio' })]),
      estado({ frota }), '2026-11-13');
    assert.deepEqual([p.celulas.F4, p.celulas.F6, p.celulas.V18], ['PR-NEW', 'Ana', '-']);
    assert.deepEqual(p.foraDoModelo, ['PR-ZZZ 06:30–07:30 Caio (Bruno)']);
    assert.equal(p.celulas.A44, 'Fora do modelo (sem coluna na planilha): PR-ZZZ 06:30–07:30 Caio (Bruno)');
    assert.deepEqual(p.quebrar, ['A44']);
  });

  it('os simuladores com o nome do modelo, cada um na coluna da letra dele; o que não existe, "-" em todas as linhas', () => {
    assert.equal(rotuloDoRecurso('SIM-MONO-A'), 'SIM A - MNTE');
    assert.equal(rotuloDoRecurso('SIM-MLTE-E'), 'SIM E - MLTE');
    assert.equal(rotuloDoRecurso('PR-VOB'), 'PR-VOB');
    const c = celulas([voo('SIM-MLTE-D', 'Sim. Multi', '10:10', '11:10', { mis: 'Simulador' })]);
    assert.deepEqual([c.B34, c.D34, c.F34, c.H34, c.J34], ['SIM A - MNTE', '-', 'SIM C - MNTE', 'SIM D - MLTE', 'SIM E - MLTE']);
    assert.equal(c.H38, 'Ana');
    assert.equal(c.H36, '', 'o "-" do modelo sai da coluna do simulador que existe');
    assert.deepEqual([36, 39, 41, 43].flatMap(l => [c[`D${l}`], c[`E${l}`]]), Array(8).fill('-'), 'também na linha inserida (a 41)');
  });

  it('o bloco é o do tipo do avião no cadastro, não o do pedido; a sala de Ground vai sempre para o Ground', () => {
    const p = planilhaDaEscala(escala([
      // O pedido mudou para C172 depois que o voo no PP-LJV (um C152) foi fixado
      voo('PP-LJV', 'C172', '08:20', '09:20'),
      // O Ground fixado cujo pedido virou um voo local
      voo('SALA-GROUND', 'C152', '08:20', '09:50', { s: 'Bia', mis: 'Voo Local', classKey: 'g1' })
    ]), estado({ frota: FROTA_INICIAL.filter(f => f.reg !== 'PR-IGU') }), '2026-11-13');
    assert.deepEqual([p.celulas.B4, p.celulas.B7], ['PP-LJV', 'Ana']);
    assert.equal(p.celulas.F4, '-', 'a sala não ocupa a coluna livre de um avião');
    assert.deepEqual(p.foraDoModelo, ['Voo Local 08:20–09:50 Bia (Bruno)']);
  });

  it('a coluna livre vai primeiro para o avião novo que voa no dia', () => {
    const frota = FROTA_INICIAL.filter(f => f.reg !== 'PR-HAR').concat({ reg: 'PR-AAA', tipo: 'C172' }, { reg: 'PR-BBB', tipo: 'C172' });
    const p = planilhaDaEscala(escala([voo('PR-BBB', 'C172', '08:20', '09:20')]), estado({ frota, av: { 'PR-AAA': false } }), '2026-11-13');
    assert.deepEqual([p.celulas.J18, p.celulas.J21], ['PR-BBB', 'Ana']);
    assert.deepEqual([p.foraDoModelo, p.vermelhas], [[], []]);
  });

  it('com três ou mais entradas na célula, os instrutores acompanham os alunos', () => {
    const caio = voo('PP-LJV', 'C152', '06:30', '07:30', { s: 'Caio', ins: 'Carla' }), duda = voo('PP-LJV', 'C152', '08:20', '09:20', { s: 'Duda', ins: 'Bruno' });
    const c = celulas([voo('PP-LJV', 'C152', '12:40', '13:40', { s: 'Ana', ins: 'Bruno' }), caio, duda], estado({
      fStatus: { [caio.fKey]: 'Atrasado', [duda.fKey]: 'Atrasado' }, fObs: { [caio.fKey]: { novoInicio: h('13:00') }, [duda.fKey]: { novoInicio: h('13:20') } }
    }));
    assert.equal(c.B10, 'Ana / Caio (13:00–14:00) / Duda (13:20–14:20)');
    assert.equal(c.C10, 'Bruno / Carla / Bruno');
  });

  it('sem a frota no estado, a frota inicial (como no motor)', () => {
    const p = planilhaDaEscala(escala([voo('PR-VOB', 'C152', '08:20', '09:20')]), { av: {}, fStatus: {}, fObs: {} }, '2026-11-13');
    assert.deepEqual([p.celulas.B4, p.celulas.H4, p.celulas.H7, p.celulas.B34], ['PP-LJV', 'PR-VOB', 'Ana', 'SIM A - MNTE']);
  });

  it('a linha com mais texto do que as 2 linhas do modelo fica mais alta (na linha final, depois das inseridas); as outras ficam como no modelo', async () => {
    assert.deepEqual(['Ana', 'Maria Fernanda Souza (13:40–14:40)', 'Aluno 02, Aluno 03, Aluno 04', 'Ana\nBeatriz', 'Abcdefghijklmnopqrstuvwxyz0']
      .map(t => linhasDoTexto(t, 13)), [1, 4, 3, 2, 3]);
    const turma = ['Ana Clara Dias', 'Bruno Henrique Reis', 'Larissa Gomes'].map(n => ground(n, '08:20', '09:50'));
    const maria = voo('PP-LJV', 'C152', '08:20', '09:20', { s: 'Maria Fernanda Souza' });
    const out = [maria, voo('PR-VOB', 'C152', '06:30', '07:30'), ...turma];
    const est = estado(atrasado(maria, '13:10'));
    const p = planilhaDaEscala(escala(out), est, '2026-11-13');
    assert.equal(p.alturas[10], 12.75 * 4 + 5.25, 'Maria Fernanda Souza (13:10–14:10): 4 linhas');
    assert.equal(p.alturas[11], 12.75 * 3 + 5.25, 'Maria Fernanda Souza (cont.), na linha das 13:40: 3 linhas');
    assert.equal(p.alturas[37], 12.75 * 5 + 5.25, 'a turma: 5 linhas (a linha das 08:20 dos simuladores e do Ground é a 37)');
    assert.equal(p.alturas[6], undefined, 'Ana cabe nas 2 linhas do modelo');
    const { alturas } = lerPlanilha(abrirZip((await montarPlanilha(MODELO, escala(out), est, '2026-11-13')).bytes));
    assert.deepEqual([alturas[10], alturas[11], alturas[37], alturas[6], alturas[7], alturas[12]], [56.25, 43.5, 69, 30.75, 30.75, 30.75]);
  });

  it('a data: aba DD-MM-AAAA e o mês, o dia e o ano no quadro (que desce com as linhas inseridas)', () => {
    const p = planilhaDaEscala(escala([]), estado(), '2026-03-05');
    assert.equal(p.aba, '05-03-2026');
    assert.deepEqual([p.celulas.V33, p.celulas.V36, p.celulas.V41], ['MARÇO', '05', '2026']);
    assert.deepEqual([p.celulas.V31, p.celulas.V34, p.celulas.V39], [undefined, undefined, undefined]);
    assert.equal(nomeDaPlanilha('2026-03-05'), 'escala-acpm-2026-03-05.xlsx');
  });
});

describe('Texto vindo do cadastro no arquivo', () => {
  it('nomes com caracteres do XML, "$", emoji, fórmula e caracteres de controle: o arquivo continua válido e o texto aparece como texto', async () => {
    const nomes = {
      'Ana & <Bia> "Cia" \'x\'': 'Ana & <Bia> "Cia" \'x\'',
      'Caio $& $1 $` $\'': 'Caio $& $1 $` $\'',
      '=HYPERLINK("http://x","y")': '=HYPERLINK("http://x","y")',
      'Duda ✈ 𝄞': 'Duda ✈ 𝄞',
      'Eva\u0000\u0001\u0008\u000B\u001F￾￿\uD800 Lima': 'Eva Lima',
      'Fá\tbio\nSouza': 'Fá\tbio\nSouza',
      'Maria_x0041_Silva _x005f_ _x0041_x0042_': 'Maria_x0041_Silva _x005f_ _x0041_x0042_'
    };
    const out = Object.keys(nomes).map((s, i) => voo(['PP-LJV', 'PR-BTB', 'PR-IGU', 'PR-VOB', 'PR-VOC', 'PR-VOI', 'PR-VOP'][i], 'C152', '08:20', '09:20', { s, ins: `${s} (instrutor)` }));
    const { bytes } = await montarPlanilha(MODELO, escala(out), estado(), '2026-11-13');
    const saida = abrirZip(bytes);
    assert.deepEqual(conferirEstrutura(ARQUIVOS_DO_MODELO, saida, { inseridas: PADRAO }), []);
    const { celulas: c } = lerPlanilha(saida);
    ['B', 'D', 'F', 'H', 'J', 'L', 'N'].forEach((col, i) => {
      const esperado = Object.values(nomes)[i];
      assert.equal(c[`${col}7`], esperado);
      assert.equal(c[`${seguinte(col)}7`], `${esperado} (instrutor)`);
    });
    assert.match(saida.get('xl/worksheets/sheet1.xml').toString('utf8'), /Maria_x005F_x0041_Silva _x005F_x005f_ _x005F_x0041_x005F_x0042_/,
      'todo "_" que abre "_xHHHH_" vai escapado, também na sequência sobreposta');
  });
});

// Os voos que voam (com o horário efetivo e a decolagem da escala), para a conferência independente
const voosDoDia = (res, est) => res.out
  .map(o => ({ o, status: (est.fStatus || {})[o.fKey] || o.status || 'Confirmado' }))
  .filter(({ status }) => status !== 'Cancelado')
  .map(({ o, status }) => ({ ...intervaloEfetivo(o, status, (est.fObs || {})[o.fKey]), planejado: o.a, r: o.r, eqType: o.eqType, aluno: o.s, instrutor: o.ins, mis: o.mis,
    ground: Boolean(o.isGround) || o.r === 'SALA-GROUND' }));

// Um dia aleatório como o da operação: a frota do cadastro, os horários de cada categoria (às vezes de 30 em 30 min, às
// vezes com menos horários), horários fechados (antes da escala, e às vezes um depois, com voos já nele), aviões parados,
// voos cancelados, atrasados (alguns já em voo ou pousados) e aviões perto da revisão de 50 horas
const CATEGORIAS_DA_LISTA = ['C152', 'C172', 'sim', 'ground', 'PA-34'];
function diaAleatorio(seed) {
  const r = mulberry32(seed * 7919);
  const est = { ...gerarCenario(seed), frota: FROTA_INICIAL.map(f => ({ ...f })) };
  if (r() < 0.5) {
    est.horarios = { ...HORARIOS_INICIAIS };
    for (const cat of CATEGORIAS_DA_LISTA) {
      const x = r();
      if (x < 0.25) est.horarios[cat] = [...DE_30_EM_30];
      else if (x < 0.5) est.horarios[cat] = HORARIOS_PADRAO.filter(() => r() < 0.6);
    }
  }
  if (r() < 0.3) {
    const de = h('06:30') + 30 * Math.floor(r() * 18);
    est.fechamentos = [{ de, ate: de + 60 * (1 + Math.floor(r() * 4)), ...(r() < 0.5 ? { categorias: CATEGORIAS_DA_LISTA.filter(() => r() < 0.5) } : {}) }];
  }
  const avioes = FROTA_INICIAL.filter(f => ['C152', 'C172', 'PA-34'].includes(f.tipo)).map(f => f.reg);
  est.horas = Object.fromEntries(avioes.filter(() => r() < 0.25).map(reg => [reg, 46 + Math.round(r() * 39) / 10]));
  const primeira = runAllocationEngine(est);
  est.fStatus = { ...est.fStatus };
  est.fObs = {};
  for (const o of primeira.out) {
    const x = r();
    if (x < 0.08) { est.fStatus[o.fKey] = 'Cancelado'; est.fObs[o.fKey] = { motivo: 'Meteorologia' }; }
    else if (x < 0.2) {
      est.fStatus[o.fKey] = ['Atrasado', 'Em Voo', 'Pousou'][Math.floor(r() * 3)];
      est.fObs[o.fKey] = { novoInicio: o.a + 10 * (1 + Math.floor(r() * 9)) };
    }
  }
  const res = runAllocationEngine(est);
  // O fechamento posto depois da escala (os voos fixados nele continuam)
  if (r() < 0.3) {
    const de = h('08:00') + 30 * Math.floor(r() * 12);
    est.fechamentos = [...fechamentosDoEstado(est), { de, ate: de + 120 }];
  }
  return { est, res };
}

async function conferirDia(res, est, data) {
  const { bytes, foraDoModelo } = await montarPlanilha(MODELO, res, est, data);
  const saida = abrirZip(bytes);
  const voos = voosDoDia(res, est);
  const linhas = linhasEsperadas(voos, { horarios: est.horarios, fechamentos: fechamentosDoEstado(est), frota: est.frota || FROTA_INICIAL });
  const problemas = [...conferirEstrutura(ARQUIVOS_DO_MODELO, saida, { inseridas: linhas.inseridas }),
    ...conferirConteudo(lerPlanilha(saida), voos, { data, frota: est.frota, av: est.av, revisao: res.revisao, arquivos: saida, linhas })];
  // Com a frota de sempre, cada recurso tem a coluna dele
  if (est.frota === FROTA_INICIAL || est.frota.every((f, i) => f.reg === FROTA_INICIAL[i]?.reg)) {
    const nomes = new Set(Object.values(lerPlanilha(saida).celulas).map(t => t.trim()));
    for (const f of FROTA_INICIAL) if (!nomes.has(rotuloDoRecurso(f.reg))) problemas.push(`${f.reg} sem coluna`);
  }
  return { problemas, foraDoModelo, saida, linhas };
}

describe('O arquivo montado, conferido por fora', () => {
  it('o dia de exemplo: a estrutura do modelo (com as linhas das 13:40) e cada voo no lugar, conferidos pelos rótulos da planilha', async () => {
    const est = { ...comExemplo(estadoSintetico()), frota: FROTA_INICIAL };
    const res = runAllocationEngine(est);
    assert.ok(res.out.length > 20);
    const { problemas, foraDoModelo, saida, linhas } = await conferirDia(res, est, '2026-11-13');
    assert.deepEqual(problemas, []);
    assert.deepEqual(foraDoModelo, []);
    assert.ok(linhas.inseridas.length >= 3, 'os horários padrão têm mais linhas que o modelo');
    assert.equal(lerPlanilha(saida).aba, '13-11-2026');
  });

  it('60 dias aleatórios (horários e fechamentos, cancelados, atrasados, aviões parados e revisão de 50 horas): estrutura e conteúdo certos', async () => {
    const falhas = [];
    const exercitado = { cancelados: 0, atrasados: 0, revisao: 0, vermelhos: 0, ground: 0, pa34ForaDaTabela: 0, continuacoes: 0, comLinhasVazias: 0, muitasLinhas: 0, foraDaLista: 0 };
    for (let seed = 1; seed <= 60; seed++) {
      const { est, res } = diaAleatorio(seed);
      const data = `2026-${String(1 + (seed % 12)).padStart(2, '0')}-${String(1 + (seed % 28)).padStart(2, '0')}`;
      const { problemas, linhas } = await conferirDia(res, est, data);
      if (problemas.length) falhas.push(`seed ${seed}: ${problemas.slice(0, 3).join(' | ')}`);
      const voos = voosDoDia(res, est);
      exercitado.cancelados += res.out.length - voos.length;
      exercitado.atrasados += Object.values(est.fObs).filter(d => Number.isInteger(d.novoInicio)).length;
      exercitado.revisao += Object.values(res.revisao || {}).filter(x => Number.isInteger(x.paraAs)).length;
      exercitado.vermelhos += Object.values(est.av).filter(d => d === false).length;
      exercitado.ground += voos.filter(v => v.ground).length;
      exercitado.pa34ForaDaTabela += voos.filter(v => v.r && /^(PR-VOM|PT-JOB|PT-KIW)$/.test(v.r) && !HORARIOS_DO_MODELO.pa34.includes(v.planejado)).length;
      exercitado.continuacoes += voos.filter(v => !v.ground && v.b - v.a > 110).length;
      exercitado.comLinhasVazias += [linhas.c152, linhas.c172, linhas.simGround].some(l => l.length < 7) ? 1 : 0;
      exercitado.muitasLinhas += linhas.inseridas.some(i => i.n >= 3) ? 1 : 0;
      const fechamentos = fechamentosDoEstado(est);
      exercitado.foraDaLista += voos.filter(v => !v.ground && fechamentos.some(f => v.planejado >= f.de && v.planejado < f.ate)).length;
    }
    assert.deepEqual(falhas, []);
    // Os cenários exercitam de fato cada regra (senão o teste passaria sem conferir nada)
    for (const [regra, n] of Object.entries(exercitado)) assert.ok(n >= 5, `${regra}: só ${n} nos 60 dias`);
  });

  it('mais aviões que colunas: os que sobram vão para a última linha e o arquivo continua válido', async () => {
    const extras = Array.from({ length: 3 }, (_, i) => ({ reg: `PR-XT${i}`, tipo: 'C152' }));
    const est = estado({ frota: [...FROTA_INICIAL, ...extras] });
    const res = escala(extras.map((f, i) => voo(f.reg, 'C152', '08:20', '09:20', { s: `Aluno ${i}` })));
    const { problemas, foraDoModelo } = await conferirDia(res, est, '2026-11-13');
    assert.deepEqual(problemas, []);
    assert.equal(foraDoModelo.length, 3);
  });

  it('a última linha com muito texto quebra em linhas e fica mais alta (na linha dela depois das inseridas)', async () => {
    const extras = Array.from({ length: 8 }, (_, i) => ({ reg: `PR-XT${i}`, tipo: 'C152' }));
    const est = estado({ frota: [...FROTA_INICIAL, ...extras] });
    const res = escala(extras.map((f, i) => voo(f.reg, 'C152', '08:20', '09:20', { s: `Aluno Com Nome Comprido ${i}` })));
    const { problemas, foraDoModelo, saida } = await conferirDia(res, est, '2026-11-13');
    assert.deepEqual(problemas, []);
    assert.equal(foraDoModelo.length, 8);
    const lida = lerPlanilha(saida);
    assert.ok(lida.celulas.A44.length > 360, 'o texto passa de duas linhas');
    assert.ok(quebraLinhas(saida, lida.estilos.A44));
    assert.equal(lida.alturas[44], 18.75 * linhasDoTexto(lida.celulas.A44, 180));
  });

  it('as três faixas com linhas a mais (C152 de 30 em 30 min, PA-34 com 12 decolagens, Ground num horário só dele) e um fechamento', async () => {
    const doze = Array.from({ length: 12 }, (_, i) => h('06:30') + 50 * i);
    const out = [...doze.map((m, i) => voo(['PT-JOB', 'PT-KIW', 'PR-VOM'][i % 3], 'PA-34', hm(m), hm(m + 60), { s: `A${i}` })),
      voo('PP-LJV', 'C152', '07:00', '08:00'), ground('Bia', '15:00', '16:30'), voo('SIM-MONO-A', 'Sim. Mono', '15:00', '16:00', { s: 'Caio' })];
    const est = estado({ horarios: { ...HORARIOS_INICIAIS, C152: DE_30_EM_30, ground: [...HORARIOS_PADRAO, h('15:00')] }, fechamentos: [{ de: h('12:40'), ate: h('14:00'), categorias: ['sim'] }] });
    const { problemas, linhas } = await conferirDia(escala(out), est, '2026-11-13');
    assert.deepEqual(problemas, []);
    assert.deepEqual(linhas.inseridas.map(i => i.n), [14, 3, 2]);
  });

  it('as células de texto compartilhado que viram texto na célula saem da contagem do sharedStrings', async () => {
    const { bytes } = await montarPlanilha(MODELO, escala([voo('PR-VOB', 'C152', '08:20', '09:20')]), estado(), '2026-11-13');
    const saida = abrirZip(bytes);
    const contagem = arquivos => +/<sst [^>]*\bcount="(\d+)"/.exec(arquivos.get('xl/sharedStrings.xml').toString('utf8'))[1];
    const usos = arquivos => (arquivos.get('xl/worksheets/sheet1.xml').toString('utf8').match(/<c [^>]*?\bt="s"/g) || []).length;
    assert.equal(contagem(ARQUIVOS_DO_MODELO), usos(ARQUIVOS_DO_MODELO));
    assert.ok(usos(saida) < usos(ARQUIVOS_DO_MODELO), 'os cabeçalhos e a data viraram texto na célula');
    assert.equal(contagem(saida), usos(saida));
  });

  it('lerZip e o leitor de fora leem o mesmo arquivo montado; todo XML dele é bem formado', async () => {
    const { est, res } = diaAleatorio(7);
    const { bytes } = await montarPlanilha(MODELO, res, est, '2026-11-13');
    const nosso = await lerZip(bytes), deFora = abrirZip(bytes);
    assert.deepEqual(Object.keys(nosso), [...deFora.keys()]);
    for (const [nome, conteudo] of deFora) {
      assert.deepEqual(nosso[nome], new Uint8Array(conteudo), nome);
      if (/\.(xml|rels)$/.test(nome)) assert.equal(problemaNoXml(conteudo.toString('utf8')), null, nome);
    }
  });
});
