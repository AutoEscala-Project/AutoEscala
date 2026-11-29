// Os valores por hora da Análise (#116) nos backends: o modo local (js/backends/local.js) com a regra do servidor (os casos
// de test/helpers/casos-dos-valores.js), o do servidor (js/backends/supabase.js: as duas funções, o código e o campo da
// recusa) e o ApiClient, que com a funcionalidade 'valores' desligada não chama nada, e com ela ligada não grava quando só
// consulta. Os valores são inventados.
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { backendLocal } from '../../js/backends/local.js';
import { criarBackendSupabase } from '../../js/backends/supabase.js';
import { ApiClient } from '../../js/storage.js';
import { simularNavegador } from '../helpers/navegador.js';
import { ligarFuncionalidades } from '../helpers/funcionalidades.js';
import { CASOS_DOS_VALORES } from '../helpers/casos-dos-valores.js';

const AGORA = new Date('2026-11-10T15:00:00.000Z');
const valor = (outros = {}) => ({ tipo: 'recurso', alvo: 'PR-ABC', atividade: null, centavos: 30000, vale_de: '2026-11-01', ...outros });

beforeEach(() => simularNavegador());
afterEach(() => ligarFuncionalidades());

describe('Os valores no modo local', () => {
  it('começa sem valores (nada semeado)', async () => {
    assert.deepEqual(await backendLocal.lerValores(), []);
  });

  it('grava a lista inteira, com ids crescentes, quem gravou e quando; a lista só cresce', async () => {
    assert.equal(await backendLocal.salvarValores([valor(), valor({ tipo: 'inva', alvo: '*', atividade: 'voo', centavos: 8000 })], { autor: 'Admin', agora: AGORA }), 2);
    assert.equal(await backendLocal.salvarValores([valor({ centavos: null, vale_de: '2026-12-01' })], { autor: 'Admin', agora: AGORA }), 1);
    const lista = await backendLocal.lerValores();
    assert.deepEqual(lista.map(v => [v.id, v.tipo, v.alvo, v.atividade, v.centavos, v.vale_de]), [
      [1, 'recurso', 'PR-ABC', null, 30000, '2026-11-01'], [2, 'inva', '*', 'voo', 8000, '2026-11-01'], [3, 'recurso', 'PR-ABC', null, null, '2026-12-01']
    ]);
    assert.deepEqual([lista[0].registrado_em, lista[0].registrado_por], [AGORA.toISOString(), 'Admin']);
  });

  for (const caso of CASOS_DOS_VALORES) {
    it(`caso dos valores: ${caso.nome}`, async () => {
      const antes = await backendLocal.lerValores();
      if (caso.erro) {
        await assert.rejects(backendLocal.salvarValores(caso.valores, { agora: AGORA }), e => e.code === caso.erro.code && e.campo === caso.erro.campo);
        assert.deepEqual(await backendLocal.lerValores(), antes, 'nada é gravado');
      } else {
        assert.equal(await backendLocal.salvarValores(caso.valores, { agora: AGORA }), caso.valores.length);
        assert.equal((await backendLocal.lerValores()).length, antes.length + caso.valores.length);
      }
    });
  }
});

describe('Os valores no servidor (o backend do Supabase)', () => {
  // O cliente falso: as chamadas, e a resposta de cada função
  const cliente = respostas => {
    const chamadas = [];
    return { chamadas, rpc: async (nome, args) => { chamadas.push([nome, args]); return respostas[nome]; } };
  };

  it('lê por le_valores e grava por salvar_valores, com a lista', async () => {
    const linhas = [{ id: 1, ...valor(), registrado_em: AGORA.toISOString(), registrado_por: 'Admin' }];
    const c = cliente({ le_valores: { data: linhas, error: null }, salvar_valores: { data: 1, error: null } });
    const backend = criarBackendSupabase(c);
    assert.deepEqual(await backend.lerValores(), linhas);
    assert.equal(await backend.salvarValores([valor()]), 1);
    assert.deepEqual(c.chamadas, [['le_valores', undefined], ['salvar_valores', { p_valores: [valor()] }]]);
  });

  it('a recusa chega com o código e o campo (a dica); a leitura recusada, com o código', async () => {
    const c = cliente({
      le_valores: { data: null, error: { code: '42501', message: 'somente o Administrador e o Gestor leem os valores por hora' } },
      salvar_valores: { data: null, error: { code: '22023', message: 'recurso ou INVA inválido', hint: 'alvo' } }
    });
    const backend = criarBackendSupabase(c);
    await assert.rejects(backend.lerValores(), e => e.code === '42501');
    await assert.rejects(backend.salvarValores([valor({ alvo: 'x' })]), e => e.code === '22023' && e.campo === 'alvo' && e.message === 'recurso ou INVA inválido');
  });
});

describe('Os valores no ApiClient: a funcionalidade e quem só consulta', () => {
  const backend = () => {
    const chamadas = [];
    return { chamadas, lerValores: async () => { chamadas.push('ler'); return []; }, salvarValores: async (v, o) => { chamadas.push(['salvar', o]); return v.length; } };
  };
  const trocar = b => { const antes = { backend: ApiClient.backend, readOnly: ApiClient.readOnly, autorAtual: ApiClient.autorAtual }; Object.assign(ApiClient, { backend: b, readOnly: false, autorAtual: 'Admin' }); return () => Object.assign(ApiClient, antes); };

  it('desligada (o padrão do modo local e dos testes): nenhuma chamada', async () => {
    const b = backend(), voltar = trocar(b);
    try {
      await assert.rejects(ApiClient.lerValores(), e => e.code === 'desligada');
      await assert.rejects(ApiClient.salvarValores([valor()]), e => e.code === 'desligada');
      assert.deepEqual(b.chamadas, []);
    } finally { voltar(); }
  });

  it('ligada: lê e grava, com quem gravou; quem só consulta não grava (42501)', async () => {
    ligarFuncionalidades('valores');
    const b = backend(), voltar = trocar(b);
    try {
      assert.deepEqual(await ApiClient.lerValores(), []);
      assert.equal(await ApiClient.salvarValores([valor()]), 1);
      ApiClient.readOnly = true;
      await assert.rejects(ApiClient.salvarValores([valor()]), e => e.code === '42501');
      assert.deepEqual(await ApiClient.lerValores(), []);
      assert.deepEqual(b.chamadas, ['ler', ['salvar', { autor: 'Admin' }], 'ler']);
    } finally { voltar(); }
  });
});
