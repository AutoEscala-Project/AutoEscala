// O modo local da gestão de aeronaves (a demonstração sem rede, gestao.html?local=1): as linhas do gerador para a data
// (js/gestao/gerador/gerar.js) e, por cima, o que se mudou nesta demonstração. Só as mudanças ficam no navegador
// (localStorage, uma chave com a versão e a data): o gerador refaz o resto a cada abertura. "Reiniciar demonstração" apaga
// as mudanças. Quem entra é o Administrador da organização da demonstração; não há login nem rede.
// A interface é a de js/gestao/backends/supabase.js: as telas não sabem qual das duas têm.
import { REFERENCIAS } from '../referencias.js';
import { ORGANIZACAO_DA_DEMONSTRACAO } from '../gerador/parametros.js';
import { gerarDemonstracao } from '../gerador/gerar.js';

const CHAVE_DA_DEMONSTRACAO = 'autoescala-gestao-demonstracao';
const VERSAO = 1;

// Um erro com o código que o banco daria (a mesma recusa nos dois modos)
const recusa = (codigo, mensagem) => Object.assign(new Error(mensagem), { code: codigo });

function lerMudancas(armazenamento, hoje) {
  try {
    const guardado = JSON.parse(armazenamento.getItem(CHAVE_DA_DEMONSTRACAO) || 'null');
    if (guardado && guardado.versao === VERSAO && guardado.hoje === hoje && Array.isArray(guardado.mudancas)) return guardado.mudancas;
  } catch { /* guardado fora do formato: começa de novo */ }
  return [];
}

export function criarBackendLocal({ hoje, armazenamento = globalThis.localStorage, gerar = gerarDemonstracao }) {
  let tabelas = null;
  let mudancas = lerMudancas(armazenamento, hoje);

  function aplicar(mudanca) {
    const { viagem_id, piloto_id } = mudanca;
    const viagem = tabelas.viagens.find(v => v.id === viagem_id);
    if (!viagem) throw recusa('P0002', 'viagem não encontrada');
    const outros = tabelas.tripulantes.filter(t => !(t.viagem_id === viagem_id && t.piloto_id === piloto_id));
    if (mudanca.tipo === 'remover') {
      tabelas.tripulantes = outros;
      return;
    }
    if (!tabelas.pilotos.some(p => p.id === piloto_id)) throw recusa('23503', 'piloto não encontrado');
    if (mudanca.funcao === 'comandante' && outros.some(t => t.viagem_id === viagem_id && t.funcao === 'comandante')) {
      throw recusa('23505', 'a viagem já tem um comandante');
    }
    tabelas.tripulantes = [...outros, { organizacao_id: viagem.organizacao_id, viagem_id, piloto_id, funcao: mudanca.funcao,
      escalado_em: mudanca.em, fora_da_regra: mudanca.fora_da_regra }];
  }

  function carregar() {
    tabelas = gerar(hoje);
    // Uma mudança que não vale mais (a demonstração mudou de versão sem mudar a chave) é deixada de lado
    mudancas = mudancas.filter(m => { try { aplicar(m); return true; } catch { return false; } });
  }

  function guardar() {
    armazenamento.setItem(CHAVE_DA_DEMONSTRACAO, JSON.stringify({ versao: VERSAO, hoje, mudancas }));
  }

  function mudar(mudanca) {
    if (!tabelas) carregar();
    aplicar(mudanca);
    mudancas.push(mudanca);
    guardar();
  }

  return {
    modo: 'local',
    hoje,
    async organizacoes() {
      return [{ id: ORGANIZACAO_DA_DEMONSTRACAO.id, nome: ORGANIZACAO_DA_DEMONSTRACAO.nome, demonstracao: true, papel: 'administrador' }];
    },
    async lerOrganizacao(organizacao) {
      if (organizacao !== ORGANIZACAO_DA_DEMONSTRACAO.id) throw recusa('P0002', 'organização não encontrada');
      if (!tabelas) carregar();
      return { referencias: REFERENCIAS, tabelas: structuredClone(tabelas) };
    },
    async escalarTripulante({ viagem, piloto, funcao, foraDaRegra = null }) {
      const motivo = typeof foraDaRegra === 'string' && foraDaRegra.trim() ? foraDaRegra.trim() : null;
      mudar({ tipo: 'escalar', viagem_id: viagem, piloto_id: piloto, funcao, fora_da_regra: motivo, em: new Date().toISOString() });
    },
    async removerTripulante({ viagem, piloto }) {
      mudar({ tipo: 'remover', viagem_id: viagem, piloto_id: piloto });
    },
    // A demonstração como o gerador a fez: as mudanças saem do navegador
    async reiniciar() {
      armazenamento.removeItem(CHAVE_DA_DEMONSTRACAO);
      mudancas = [];
      tabelas = null;
    }
  };
}
