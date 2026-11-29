// O leitor da planilha para a aba de conferência (planilha.html): o .xlsx vira a tabela que a aba desenha (os textos, as
// mesclagens, as larguras e as alturas, as cores, as fontes e as bordas do modelo). Puro, como js/planilha.js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paraVer } from '../../js/leitor-da-planilha.js';
import { lerZip } from '../../js/zip.js';
import { montarPlanilha } from '../../js/planilha.js';
import { FROTA_INICIAL } from '../../js/frota.js';

const MODELO = new Uint8Array(readFileSync(new URL('../../modelos/escala-cavok.xlsx', import.meta.url)));
const DO_MODELO = paraVer(await lerZip(MODELO));
const celula = (vista, linha, coluna) => vista.linhas[linha - 1].celulas[[...coluna].reduce((t, l) => t * 26 + l.charCodeAt(0) - 64, 0) - 1];
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const perto = (hex, esperado) => rgb(hex).every((c, i) => Math.abs(c - rgb(esperado)[i]) <= 1);

describe('O leitor da planilha (a aba de conferência)', () => {
  it('a planilha grande demais para a aba (um arquivo montado de propósito) é recusada antes de montar a grade', () => {
    const workbook = '<workbook><sheets><sheet name="x" sheetId="1"/></sheets></workbook>';
    const folha = corpo => `<worksheet>${corpo}<sheetData/></worksheet>`;
    const inicio = Date.now();
    assert.throws(() => paraVer({ 'xl/workbook.xml': workbook, 'xl/worksheets/sheet1.xml': folha('<dimension ref="A1:XFD1048576"/>') }), /grande demais/);
    assert.throws(() => paraVer({ 'xl/workbook.xml': workbook, 'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="900000"><c r="A900000"/></row></sheetData></worksheet>' }), /grande demais/);
    assert.throws(() => paraVer({ 'xl/workbook.xml': workbook, 'xl/worksheets/sheet1.xml': folha('<dimension ref="A1:ZZ10"/>') }), /grande demais/);
    assert.ok(Date.now() - inicio < 500, 'sem montar a grade');
    // A maior que o app monta (40 linhas por bloco nas três faixas) cabe
    assert.equal(paraVer({ 'xl/workbook.xml': workbook, 'xl/worksheets/sheet1.xml': folha('<dimension ref="A1:AC200"/>') }).linhas.length, 200);
  });

  it('o tamanho da planilha é o do dimension (A1:AC65): 29 colunas e 65 linhas, com a largura e a altura do Excel em pixels', () => {
    assert.equal(DO_MODELO.larguras.length, 29);
    assert.equal(DO_MODELO.linhas.length, 65);
    assert.equal(DO_MODELO.larguras[0], 93, 'a coluna A: 13,29 (com a margem, ECMA-376 18.3.1.13)');
    assert.equal(DO_MODELO.larguras[1], 78, 'B a AA: 11,14');
    assert.equal(DO_MODELO.linhas[0].altura, 62, 'a linha 1: 46,5 pt');
    assert.equal(DO_MODELO.linhas[5].altura, 41, 'as linhas de horário: 30,75 pt');
    assert.equal(DO_MODELO.linhas[43].altura, 20, 'a linha que não está no XML: a altura padrão (15 pt)');
    assert.equal(DO_MODELO.aba, '13-11-2026', 'o nome da aba do modelo');
  });

  it('as mesclagens viram colspan e rowspan, e as células cobertas ficam de fora (null)', () => {
    const a1 = celula(DO_MODELO, 1, 'A');
    assert.match(a1.texto, /AEROCLUBE DE PARÁ DE MINAS/);
    assert.deepEqual([a1.colspan, a1.rowspan], [27, 2]);
    assert.equal(celula(DO_MODELO, 1, 'B'), null);
    assert.equal(celula(DO_MODELO, 2, 'A'), null);
    assert.ok(celula(DO_MODELO, 1, 'AB'), 'AB1 fica fora da mesclagem A1:AA2');
    const b3 = celula(DO_MODELO, 3, 'B');
    assert.deepEqual([b3.texto, b3.colspan, b3.rowspan], ['CESSNA 152', 24, 1]);
    assert.deepEqual([celula(DO_MODELO, 17, 'N').colspan, celula(DO_MODELO, 17, 'N').rowspan], [6, 11], 'OBSERVAÇÕES: N17:S27');
    assert.equal(celula(DO_MODELO, 6, 'A').texto, '06:30 às 07:30', 'o texto compartilhado');
    assert.equal(celula(DO_MODELO, 6, 'B').texto, '', 'a célula sem valor');
  });

  it('o estilo: o fundo do tema com o tom (A6 é #8EA9DB), negrito, o tamanho da fonte, o alinhamento, a quebra e as bordas', () => {
    const a6 = celula(DO_MODELO, 6, 'A');
    assert.ok(perto(a6.estilo.fundo, '#8EA9DB'), a6.estilo.fundo);
    assert.equal(a6.estilo.negrito, true);
    assert.deepEqual([a6.estilo.alinhamento, a6.estilo.vertical], ['center', 'middle']);
    assert.equal(celula(DO_MODELO, 1, 'A').estilo.tamanho, 36);
    assert.equal(celula(DO_MODELO, 9, 'A').estilo.quebra, true, 'o rótulo do almoço quebra a linha');
    assert.equal(celula(DO_MODELO, 26, 'A').estilo.fundo, '#FFFF00', 'NOTURNO em amarelo (rgb)');
    const a3 = celula(DO_MODELO, 3, 'A');
    assert.ok(Object.values(a3.estilo.bordas).some(b => b && b.largura === 2), 'HORÁRIO com borda média');
    assert.ok(Object.values(DO_MODELO.linhas[11].celulas.filter(Boolean)).some(c => c.estilo.bordas.bottom && c.estilo.bordas.bottom.largura >= 2),
      'a última linha do C152 com a borda grossa embaixo');
    for (const c of DO_MODELO.linhas.flatMap(l => l.celulas).filter(Boolean)) {
      for (const cor of [c.estilo.fundo, c.estilo.cor, ...Object.values(c.estilo.bordas).map(b => b && b.cor)]) {
        if (cor) assert.match(cor, /^#[0-9A-F]{6}$/, 'toda cor em #RRGGBB');
      }
    }
  });

  it('a planilha montada: os textos na célula (inlineStr), o nome da aba, a matrícula em vermelho e texto com marcação continua texto', async () => {
    const out = [{ fKey: 'k1', r: 'PR-VOB', eqType: 'C152', a: 500, b: 560, s: '<img src=x onerror="alert(1)"> & Ana_x0041_', ins: 'Bruno', mis: 'Voo Local', status: 'Confirmado' }];
    const { bytes } = await montarPlanilha(MODELO, { out, al: [], tot: 1, revisao: {} }, { frota: FROTA_INICIAL, av: { 'PR-BTB': false }, fStatus: {}, fObs: {} }, '2026-11-30');
    const vista = paraVer(await lerZip(bytes));
    assert.equal(vista.aba, '30-11-2026');
    assert.equal(celula(vista, 7, 'H').texto, '<img src=x onerror="alert(1)"> & Ana_x0041_');
    assert.equal(celula(vista, 11, 'A').texto, '13:40 às 14:40', 'a linha inserida das 13:40');
    assert.equal(celula(vista, 4, 'D').estilo.fundo, '#FF0000');
    assert.equal(vista.linhas.length, 68, 'as três linhas inseridas');
    assert.equal(celula(vista, 18, 'N').rowspan, 12, 'OBSERVAÇÕES esticou: N18:S29');
    assert.equal(celula(vista, 20, 'N'), null);
  });

  it('o arquivo sem a folha ou sem o workbook não é uma planilha', () => {
    assert.throws(() => paraVer({}), /não é uma planilha/);
  });
});
