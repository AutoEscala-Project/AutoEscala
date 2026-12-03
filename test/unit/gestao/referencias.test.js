// js/gestao/referencias.js (o modo local) e a primeira migração do esquema gestao (o banco) têm as mesmas linhas
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REFERENCIAS } from '../../../js/gestao/referencias.js';
import { linhasDoInsert } from './esquema.js';

const ordenar = linhas => linhas.map(l => JSON.stringify(Object.entries(l).sort())).sort();

for (const [tabela, linhas] of Object.entries(REFERENCIAS)) {
  test(`${tabela}: as linhas do modo local são as da migração`, () => {
    const doBanco = linhasDoInsert(tabela);
    assert.ok(doBanco, `a migração não grava gestao.${tabela}`);
    assert.ok(doBanco.length > 0);
    assert.deepEqual(ordenar(linhas), ordenar(doBanco));
  });
}
