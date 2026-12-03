// As telas da gestão (js/gestao/telas.js): quem vê cada uma e o endereço
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TELAS, destinoDoEndereco, enderecoDoDestino, telasDo } from '../../../js/gestao/telas.js';
import { PAPEIS } from '../../../js/gestao/perfis.js';

test('as telas, na ordem da demonstração; Financeiro e Fornecedores são protótipos', () => {
  assert.deepEqual(Object.values(TELAS).map(t => t.rotulo), ['Voos', 'Pilotos', 'Aeronaves', 'Documentos', 'Financeiro', 'Fornecedores', 'Análise']);
  assert.deepEqual(Object.keys(TELAS).filter(t => TELAS[t].prototipo), ['fin', 'for']);
});

test('cada papel vê as dele: o operador não vê o Financeiro; o proprietário, nem Pilotos nem Fornecedores', () => {
  for (const papel of PAPEIS) assert.ok(telasDo(papel).includes('voo'), papel);
  assert.deepEqual(telasDo('operador'), ['voo', 'pil', 'aer', 'doc', 'for', 'ana']);
  assert.deepEqual(telasDo('proprietario'), ['voo', 'aer', 'doc', 'fin', 'ana']);
  assert.deepEqual(telasDo('administrador'), Object.keys(TELAS));
});

test('o endereço: a tela e o item; uma tela da escola, uma que o papel não vê ou lixo abrem Voos', () => {
  assert.deepEqual(destinoDoEndereco('#/pil/abc-1', 'operador'), { tela: 'pil', item: 'abc-1' });
  assert.deepEqual(destinoDoEndereco('#/fin', 'operador'), { tela: 'voo', item: null });
  for (const lixo of ['', '#/', '#/alu', '#/ins/3', '#/rec', '#/manual', '#/<x>']) {
    assert.deepEqual(destinoDoEndereco(lixo, 'administrador'), { tela: 'voo', item: null }, lixo);
  }
  assert.equal(enderecoDoDestino({ tela: 'aer', item: 'PS-YAA x' }), '#/aer/PS-YAA%20x');
  const ida = destinoDoEndereco(enderecoDoDestino({ tela: 'aer', item: 'PS-YAA x' }), 'gestor');
  assert.deepEqual(ida, { tela: 'aer', item: 'PS-YAA x' });
});
