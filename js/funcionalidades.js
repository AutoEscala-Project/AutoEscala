// As funcionalidades que podem ficar desligadas, e o único lugar onde se ligam. Desligada é só não aparecer: nada é apagado
// nem deixa de ser gravado (S.hangar, a etapa dos pedidos, os resultados e os programas continuam como estão), e ligar de
// novo traz tudo de volta. Os módulos puros (o motor, a compactação, os candidatos, o progresso, o agendamento) não
// conhecem as funcionalidades: quem decide são as telas, os eventos e o estado que o motor recebe (estadoDaEscala, em
// js/state.js).
//   hangar:    a ordem dos aviões no hangar (Recursos), que o motor passa a não ler (vale a ordem da frota), e as saídas do
//              hangar no tempo parado
//   progresso: a próxima missão e as outras missões do curso, o progresso, a fase de cada aluno e os resultados. A tela
//              Cursos, o curso do aluno e o código da missão que o pedido já tem continuam
//   prioridade: a prioridade do pedido, na Demanda (a coluna), nas dicas, no glossário e no Manual; o motor (e a
//              compactação, os candidatos, as Sugestões e a simulação do agendamento) recebe todos os pedidos na prioridade
//              padrão, e valem a ordem dos agendamentos e a do cadastro; o motivo do avião ocupado deixa de falar dela
//              (js/state.js, comOsMotivosDaTela). A prioridade guardada (pr) continua em S
//   valores:   o dinheiro da Análise (o issue #116): o painel "Valores por hora" e o custo por recurso, categoria e INVA
//              (js/views/valores.js). Desligada, a Análise é a de antes e o app nunca chama le_valores nem salvar_valores;
//              os valores gravados continuam na tabela do servidor. Ligada só na prévia, para os testes
//   gestao:    a gestão de aeronaves (gestao.html, js/gestao/): só no endereço da prévia (e no localhost, onde a própria
//              página decide: js/gestao/modo.js). Na produção, nunca: a página nem vai para a pasta publicada dela
//              (scripts/marcas.mjs), e a página recusa o endereço da produção antes de criar qualquer cliente
import { LOCAIS, projetoSupabase } from './config-supabase.js';

// true liga a funcionalidade em todos os endereços; false desliga em todos; um mapa { projeto: true } liga só nos endereços
// daqueles projetos do Supabase (os nomes de js/config-supabase.js: 'producao', 'previa'), e o que falta no mapa fica
// desligado (também um endereço que não é de nenhum projeto)
const LIGADAS = Object.freeze({ hangar: false, progresso: false, prioridade: false, valores: Object.freeze({ previa: true }),
  gestao: Object.freeze({ previa: true }) });

// Só no localhost (o desenvolvimento e os testes): a lista das ligadas, separadas por vírgula, no lugar das de cima, em
// ?funcionalidades=hangar,progresso,prioridade ou em FUNCIONALIDADES_LIGADAS, na janela (os testes,
// test/e2e/fixtures.js); vazia, nenhuma. Nos outros endereços, e sem endereço (o Node), null: valem as de cima
export function escolhidasNoLocalhost(janela = globalThis) {
  try {
    if (!LOCAIS.includes(janela.location.hostname)) return null;
    const lista = janela.FUNCIONALIDADES_LIGADAS ?? new URLSearchParams(janela.location.search).get('funcionalidades');
    return typeof lista === 'string' ? lista.split(',').map(nome => nome.trim()) : null;
  } catch {
    return null;
  }
}

// O valor de LIGADAS no endereço da janela: o booleano, ou o do projeto do endereço no mapa
function noEndereco(valor, janela) {
  if (typeof valor === 'boolean') return valor;
  if (!valor) return false;
  try {
    const projeto = projetoSupabase(janela.location);
    return Boolean(projeto && valor[projeto.nome] === true);
  } catch {
    return false;
  }
}

export function ligada(nome, janela = globalThis) {
  const escolhidas = escolhidasNoLocalhost(janela);
  return escolhidas ? escolhidas.includes(nome) : noEndereco(LIGADAS[nome], janela);
}

// O texto da página (o Manual e o painel do hangar, em index.html): sai da página, também para o leitor de tela, o bloco
// de uma funcionalidade desligada (data-funcionalidade) e o que só vale sem ela, quando está ligada
// (data-sem-funcionalidade)
export function aplicarFuncionalidades(raiz) {
  for (const el of raiz.querySelectorAll('[data-funcionalidade]')) if (!ligada(el.dataset.funcionalidade)) el.remove();
  for (const el of raiz.querySelectorAll('[data-sem-funcionalidade]')) if (ligada(el.dataset.semFuncionalidade)) el.remove();
}
