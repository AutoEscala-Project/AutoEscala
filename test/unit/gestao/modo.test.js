// O modo da página da gestão pelo endereço (js/gestao/modo.js): o endereço da produção é sempre recusado, e o projeto da
// produção nunca é escolhido
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modoDaGestao } from '../../../js/gestao/modo.js';

const modo = endereco => modoDaGestao(new URL(endereco));

test('os endereços da produção são recusados, com qualquer parâmetro', () => {
  for (const host of ['autoescala.altiv.workers.dev', 'autoescala.autoescala-acpm.workers.dev', 'autoescala.autoescala.workers.dev', 'gdruumond.github.io']) {
    for (const busca of ['', '?local=1', '?supabase=previa', '?local=1&hoje=2026-12-16']) {
      assert.equal(modo(`https://${host}/gestao${busca}`).modo, 'recusado', host + busca);
    }
  }
});

test('no localhost, ?supabase=producao é recusado, e um projeto desconhecido também', () => {
  assert.equal(modo('http://localhost:4173/gestao?supabase=producao').modo, 'recusado');
  assert.equal(modo('http://localhost:4173/gestao?supabase=outro').modo, 'recusado');
});

test('um endereço desconhecido é recusado (a funcionalidade gestao é só da prévia)', () => {
  assert.equal(modo('https://exemplo.invalid/gestao?local=1').modo, 'recusado');
});

test('o endereço da prévia abre o banco da prévia, e ?local=1 a demonstração sem rede', () => {
  const previa = modo('https://autoescala-previa.altiv.workers.dev/gestao');
  assert.equal(previa.modo, 'supabase');
  assert.equal(previa.projeto.nome, 'previa');
  assert.match(previa.projeto.url, /llylkdgfuagzdaualvqa/);
  assert.deepEqual(modo('https://autoescala-previa.altiv.workers.dev/gestao?local=1'), { modo: 'local', hoje: null });
});

test('no localhost: ?local=1 (com a data, se válida), ?supabase=previa ou teste; sem nada, recusado com a dica', () => {
  assert.deepEqual(modo('http://localhost:4173/gestao?local=1&hoje=2026-12-16'), { modo: 'local', hoje: '2026-12-16' });
  assert.deepEqual(modo('http://localhost:4173/gestao?local=1&hoje=2026-13-40'), { modo: 'local', hoje: null });
  assert.equal(modo('http://localhost:4173/gestao?supabase=previa').projeto.nome, 'previa');
  assert.equal(modo('http://127.0.0.1:4173/gestao?supabase=teste').projeto.nome, 'teste');
  const nada = modo('http://localhost:4173/gestao');
  assert.equal(nada.modo, 'recusado');
  assert.match(nada.motivo, /\?local=1/);
});
