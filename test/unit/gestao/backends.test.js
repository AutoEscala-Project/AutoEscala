// Os dois backends da gestão (js/gestao/backends/): a mesma interface. O local guarda só as mudanças no navegador e as
// refaz sobre o gerador; "Reiniciar demonstração" as apaga. O do banco lê as tabelas da organização em páginas e grava a
// tripulação pelas funções do esquema
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarBackendLocal } from '../../../js/gestao/backends/local.js';
import { criarBackendSupabase } from '../../../js/gestao/backends/supabase.js';
import { ORDEM_DAS_TABELAS, gerarDemonstracao } from '../../../js/gestao/gerador/gerar.js';
import { ORGANIZACAO_DA_DEMONSTRACAO } from '../../../js/gestao/gerador/parametros.js';

const HOJE = '2026-12-16';
const ORG = ORGANIZACAO_DA_DEMONSTRACAO.id;

function armazenamento() {
  const itens = new Map();
  return { itens, getItem: k => (itens.has(k) ? itens.get(k) : null), setItem: (k, v) => itens.set(k, String(v)), removeItem: k => itens.delete(k) };
}

const gerado = gerarDemonstracao(HOJE);
const gerar = () => structuredClone(gerado);
const futura = gerado.viagens.find(v => v.situacao === 'confirmado');

test('local: o Administrador da organização da demonstração, as linhas do gerador e as referências', async () => {
  const backend = criarBackendLocal({ hoje: HOJE, armazenamento: armazenamento(), gerar });
  assert.deepEqual(await backend.organizacoes(), [{ id: ORG, nome: ORGANIZACAO_DA_DEMONSTRACAO.nome, demonstracao: true, papel: 'administrador' }]);
  const { tabelas, referencias } = await backend.lerOrganizacao(ORG);
  assert.deepEqual(tabelas, gerado);
  assert.ok(referencias.aerodromos.some(a => a.icao === 'SBVT'));
  await assert.rejects(backend.lerOrganizacao('outra'), { code: 'P0002' });
});

test('local: escalar e remover ficam no navegador (só as mudanças) e voltam ao abrir de novo; reiniciar apaga', async () => {
  const guardado = armazenamento();
  const backend = criarBackendLocal({ hoje: HOJE, armazenamento: guardado, gerar });
  const [antes] = (await backend.lerOrganizacao(ORG)).tabelas.tripulantes.filter(t => t.viagem_id === futura.id);
  await backend.removerTripulante({ viagem: futura.id, piloto: antes.piloto_id });
  const outro = gerado.pilotos.find(p => p.id !== antes.piloto_id).id;
  await backend.escalarTripulante({ viagem: futura.id, piloto: outro, funcao: antes.funcao, foraDaRegra: '  pedido do proprietário ' });

  const [chave] = guardado.itens.keys();
  assert.equal(chave, 'autoescala-gestao-demonstracao');
  const salvo = JSON.parse(guardado.itens.get(chave));
  assert.equal(salvo.hoje, HOJE);
  assert.equal(salvo.mudancas.length, 2);
  assert.ok(guardado.itens.get(chave).length < 2000, 'só as mudanças, não as tabelas');

  const reaberto = criarBackendLocal({ hoje: HOJE, armazenamento: guardado, gerar });
  const depois = (await reaberto.lerOrganizacao(ORG)).tabelas.tripulantes.filter(t => t.viagem_id === futura.id);
  assert.ok(!depois.some(t => t.piloto_id === antes.piloto_id));
  assert.equal(depois.find(t => t.piloto_id === outro).fora_da_regra, 'pedido do proprietário');

  await reaberto.reiniciar();
  assert.equal(guardado.itens.size, 0);
  assert.deepEqual((await reaberto.lerOrganizacao(ORG)).tabelas, gerado);
});

test('local: as recusas do banco (um segundo comandante, uma viagem que não existe); outra data começa de novo', async () => {
  const guardado = armazenamento();
  const backend = criarBackendLocal({ hoje: HOJE, armazenamento: guardado, gerar });
  const livre = gerado.pilotos.find(p => !gerado.tripulantes.some(t => t.viagem_id === futura.id && t.piloto_id === p.id)).id;
  await assert.rejects(backend.escalarTripulante({ viagem: futura.id, piloto: livre, funcao: 'comandante' }), { code: '23505' });
  await assert.rejects(backend.escalarTripulante({ viagem: 'nenhuma', piloto: livre, funcao: 'copiloto' }), { code: 'P0002' });
  assert.equal(guardado.itens.size, 0);
  await backend.escalarTripulante({ viagem: futura.id, piloto: livre, funcao: 'copiloto' });
  const outraData = criarBackendLocal({ hoje: '2026-12-17', armazenamento: guardado, gerar });
  assert.deepEqual((await outraData.lerOrganizacao(ORG)).tabelas, gerado);
  guardado.setItem('autoescala-gestao-demonstracao', '{não é json');
  assert.deepEqual((await criarBackendLocal({ hoje: HOJE, armazenamento: guardado, gerar }).lerOrganizacao(ORG)).tabelas, gerado);
});

// Um cliente do supabase-js de mentira: guarda os pedidos e devolve as linhas de cada tabela, de mil em mil
function clienteFalso(linhas, { usuario = { id: 'u1' } } = {}) {
  const pedidos = [];
  const chamadas = [];
  return {
    pedidos, chamadas,
    auth: { getUser: async () => ({ data: { user: usuario } }) },
    from(tabela) {
      const pedido = { tabela, filtros: [], ordem: [] };
      pedidos.push(pedido);
      const cadeia = {
        select(colunas) { pedido.colunas = colunas; return cadeia; },
        eq(coluna, valor) { pedido.filtros.push([coluna, valor]); return cadeia; },
        order(coluna) { pedido.ordem.push(coluna); return cadeia; },
        range(de, ate) {
          pedido.faixa = [de, ate];
          return Promise.resolve({ data: (linhas[tabela] || []).slice(de, ate + 1), error: null });
        },
        then(resolver) { return Promise.resolve({ data: linhas[tabela] || [], error: null }).then(resolver); }
      };
      return cadeia;
    },
    async rpc(funcao, argumentos) { chamadas.push([funcao, argumentos]); return { error: funcao === 'remover_tripulante' && argumentos.p_viagem === 'recusada' ? { message: 'sem permissão', code: '42501' } : null }; }
  };
}

test('banco: lê cada tabela da organização, filtrada e em ordem fixa, em páginas de mil', async () => {
  const pernas = Array.from({ length: 2345 }, (_, i) => ({ id: `p${i}` }));
  const cliente = clienteFalso({ pernas, organizacoes: [{ id: ORG }] });
  const { tabelas } = await criarBackendSupabase(cliente).lerOrganizacao(ORG);
  assert.deepEqual(Object.keys(tabelas), [...ORDEM_DAS_TABELAS]);
  assert.equal(tabelas.pernas.length, 2345);
  assert.deepEqual(cliente.pedidos.filter(p => p.tabela === 'pernas').map(p => p.faixa), [[0, 999], [1000, 1999], [2000, 2999]]);
  for (const p of cliente.pedidos) {
    assert.deepEqual(p.filtros, [[p.tabela === 'organizacoes' ? 'id' : 'organizacao_id', ORG]]);
    assert.ok(p.ordem.length > 0, p.tabela);
  }
});

test('banco: as organizações da conta, com o papel; a tripulação pelas funções escalar_tripulante e remover_tripulante', async () => {
  const cliente = clienteFalso({ membros: [
    { papel: 'gestor', organizacoes: { id: 'b', nome: 'Beta', demonstracao: false } },
    { papel: 'administrador', organizacoes: { id: 'a', nome: 'Alfa', demonstracao: true } },
    { papel: 'operador', organizacoes: null }
  ] });
  const backend = criarBackendSupabase(cliente);
  assert.deepEqual(await backend.organizacoes(), [
    { id: 'a', nome: 'Alfa', demonstracao: true, papel: 'administrador' },
    { id: 'b', nome: 'Beta', demonstracao: false, papel: 'gestor' }
  ]);
  assert.deepEqual(cliente.pedidos[0].filtros, [['usuario', 'u1']]);
  await backend.escalarTripulante({ viagem: 'v', piloto: 'p', funcao: 'copiloto', foraDaRegra: 'motivo' });
  await backend.removerTripulante({ viagem: 'v', piloto: 'p' });
  assert.deepEqual(cliente.chamadas, [
    ['escalar_tripulante', { p_viagem: 'v', p_piloto: 'p', p_funcao: 'copiloto', p_fora_da_regra: 'motivo' }],
    ['remover_tripulante', { p_viagem: 'v', p_piloto: 'p' }]
  ]);
  await assert.rejects(backend.removerTripulante({ viagem: 'recusada', piloto: 'p' }), { code: '42501', message: 'sem permissão' });
  assert.deepEqual(await criarBackendSupabase(clienteFalso({}, { usuario: null })).organizacoes(), []);
});
