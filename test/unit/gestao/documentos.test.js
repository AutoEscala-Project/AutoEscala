// A situação de um documento pela validade e a fonte como a tela diz (js/gestao/regras/documentos.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { situacaoDoDocumento, textoDaFonte, vencendo } from '../../../js/gestao/regras/documentos.js';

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
