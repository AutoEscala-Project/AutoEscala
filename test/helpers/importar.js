// A importação dos testes: a conciliação dos pedidos dados com o dia (js/processamento.js), aplicada inteira, e o resumo
// dela, como o app faz em js/conciliacao.js. Todo pedido que não foi cancelado vai para a escala (a aprovação saiu: Pedro,
// 30/11)
import { conciliarPedidos, aplicarConciliacao, resumoDaConciliacao } from '../../js/processamento.js';

export function importar(estado, solicitacoes, { situacao = [], programa = [], cursos = [], semInativos = false } = {}) {
  if (!Array.isArray(estado.importadas)) estado.importadas = [];
  const plano = conciliarPedidos(estado, solicitacoes, { cursos, semInativos });
  return resumoDaConciliacao(plano, aplicarConciliacao(estado, plano, { programa, situacao, cursos }));
}
