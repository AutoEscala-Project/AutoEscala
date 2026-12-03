// O banco da gestão de aeronaves (o esquema gestao da prévia), pelo cliente de js/gestao/cliente.js. As linhas vêm das
// mesmas tabelas que o gerador preenche, no mesmo formato, e as regras de acesso (RLS) decidem o que cada papel lê: um
// proprietário recebe só o que é das aeronaves dele. A tripulação se grava pelas funções escalar_tripulante e
// remover_tripulante. A interface é a de js/gestao/backends/local.js.
import { ORDEM_DAS_TABELAS } from '../gerador/gerar.js';
import { REFERENCIAS } from '../referencias.js';

// O PostgREST devolve no máximo mil linhas por pedido: as tabelas grandes vêm em páginas, numa ordem fixa
const PAGINA = 1000;
const ORDEM = {
  organizacoes: 'id', consultas_rab: 'aeronave_id', habilitacoes_do_piloto: 'piloto_id,habilitacao',
  habilitacoes_exigidas_da_aeronave: 'aeronave_id,habilitacao', servicos_do_fornecedor: 'fornecedor_id,servico',
  tripulantes: 'viagem_id,piloto_id'
};

function falhou(error) {
  return Object.assign(new Error(error.message || 'o banco recusou o pedido'), { code: error.code, hint: error.hint });
}

async function lerTabela(cliente, tabela, filtro) {
  const linhas = [];
  for (let de = 0; ; de += PAGINA) {
    let pedido = cliente.from(tabela).select('*');
    if (filtro) pedido = pedido.eq(filtro[0], filtro[1]);
    for (const coluna of (ORDEM[tabela] || 'id').split(',')) pedido = pedido.order(coluna);
    const { data, error } = await pedido.range(de, de + PAGINA - 1);
    if (error) throw falhou(error);
    linhas.push(...data);
    if (data.length < PAGINA) return linhas;
  }
}

export function criarBackendSupabase(cliente) {
  return {
    modo: 'supabase',
    hoje: null,
    // As organizações em que a conta entra, com o papel em cada uma
    async organizacoes() {
      const { data: { user } } = await cliente.auth.getUser();
      if (!user) return [];
      const { data, error } = await cliente.from('membros').select('papel, organizacoes(id, nome, demonstracao)').eq('usuario', user.id);
      if (error) throw falhou(error);
      return data.filter(m => m.organizacoes).map(m => ({ ...m.organizacoes, papel: m.papel }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    },
    async lerOrganizacao(organizacao) {
      const tabelas = {};
      for (const tabela of ORDEM_DAS_TABELAS) {
        tabelas[tabela] = await lerTabela(cliente, tabela, tabela === 'organizacoes' ? ['id', organizacao] : ['organizacao_id', organizacao]);
      }
      return { referencias: REFERENCIAS, tabelas };
    },
    async escalarTripulante({ viagem, piloto, funcao, foraDaRegra = null }) {
      const { error } = await cliente.rpc('escalar_tripulante', { p_viagem: viagem, p_piloto: piloto, p_funcao: funcao, p_fora_da_regra: foraDaRegra });
      if (error) throw falhou(error);
    },
    async removerTripulante({ viagem, piloto }) {
      const { error } = await cliente.rpc('remover_tripulante', { p_viagem: viagem, p_piloto: piloto });
      if (error) throw falhou(error);
    }
  };
}
