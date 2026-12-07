// A situação de um documento pela validade e a fonte como a tela diz (js/gestao/regras/documentos.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvDosDocumentos, passaNoFiltro, siglaDoTipo, situacaoDoDocumento, textoDaFonte, vencendo } from '../../../js/gestao/regras/documentos.js';

const HOJE = '2026-12-16';

test('a situação pela validade: vencido, até 30, 60 e 90 dias, em dia, sem validade', () => {
  const casos = { '2026-12-15': ['vencido', 'venceu há 1 dia'], '2026-12-16': ['ate-30', 'vence hoje'], '2027-01-15': ['ate-30', 'vence em 30 dias'],
    '2027-01-16': ['ate-60', 'vence em 31 dias'], '2027-02-14': ['ate-60', 'vence em 60 dias'], '2027-03-16': ['ate-90', 'vence em 90 dias'],
    '2027-03-17': ['em-dia', 'vence em 91 dias'] };
  for (const [validade, [codigo, prazo]] of Object.entries(casos)) {
    const s = situacaoDoDocumento(validade, HOJE);
    assert.deepEqual([s.codigo, s.prazo], [codigo, prazo], validade);
  }
  assert.equal(situacaoDoDocumento(null, HOJE).texto, 'Sem validade');
  assert.equal(situacaoDoDocumento('2026-12-01', HOJE).texto, 'Vencido');
});

test('a fonte: a integração só para o que veio dela; nos dados de demonstração, resposta simulada', () => {
  assert.equal(textoDaFonte('rab'), 'RAB/ANAC (rab-api)');
  assert.equal(textoDaFonte('civ'), 'CIV/ANAC (CIV-api)');
  assert.equal(textoDaFonte('rab', { demonstracao: true }), 'RAB/ANAC (rab-api) · resposta simulada');
  assert.equal(textoDaFonte('operador', { demonstracao: true }), 'informado pelo operador');
});

test('os que vencem no prazo, e os vencidos, em ordem', () => {
  const docs = [{ validade: '2027-03-01' }, { validade: '2026-12-20' }, { validade: null }, { validade: '2026-11-01' }];
  assert.deepEqual(vencendo(docs, HOJE).map(d => d.validade), ['2026-11-01', '2026-12-20']);
});

test('o filtro de situação: "≤ 60 dias" inclui os de até 30 e não os vencidos; "Vencido" e "Em dia" são só eles', () => {
  const s = validade => situacaoDoDocumento(validade, HOJE);
  assert.equal(passaNoFiltro(s('2026-12-20'), 'ate-60'), true);
  assert.equal(passaNoFiltro(s('2027-02-14'), 'ate-60'), true);
  assert.equal(passaNoFiltro(s('2027-02-15'), 'ate-60'), false);
  assert.equal(passaNoFiltro(s('2026-12-15'), 'ate-60'), false);
  assert.equal(passaNoFiltro(s('2026-12-15'), 'vencido'), true);
  assert.equal(passaNoFiltro(s(null), 'ate-90'), false);
  assert.equal(passaNoFiltro(s(null), 'todas'), true);
  assert.equal(passaNoFiltro(s('2028-01-01'), 'em-dia'), true);
});

test('a sigla do tipo: o que está entre parênteses no fim, ou o nome', () => {
  assert.equal(siglaDoTipo('Certificado de Verificação de Aeronavegabilidade (CVA)'), 'CVA');
  assert.equal(siglaDoTipo('Seguro RETA'), 'Seguro RETA');
});

test('o CSV: BOM, ponto e vírgula, a data em DD/MM/AAAA e as aspas só quando precisa', () => {
  const csv = csvDosDocumentos([
    { grupo: 'Aeronave', nome: 'PS-YAG', documento: 'CVA', validade: '2026-12-28', situacao: 'Vence em até 30 dias', prazo: 'vence em 12 dias', fonte: 'RAB/ANAC (rab-api) · resposta simulada' },
    { grupo: 'Piloto', nome: 'Nome; com "aspas"', documento: 'Licença de piloto', validade: null, situacao: 'Sem validade', prazo: 'não vence', fonte: 'informado pelo operador' }
  ]);
  assert.ok(csv.startsWith('\uFEFFGrupo;Nome;Documento;Validade;Situação;Prazo;Fonte\r\n'));
  assert.ok(csv.includes('\r\nAeronave;PS-YAG;CVA;28/12/2026;Vence em até 30 dias;vence em 12 dias;RAB/ANAC (rab-api) · resposta simulada\r\n'));
  assert.ok(csv.endsWith('\r\nPiloto;"Nome; com ""aspas""";Licença de piloto;;Sem validade;não vence;informado pelo operador\r\n'));
});
