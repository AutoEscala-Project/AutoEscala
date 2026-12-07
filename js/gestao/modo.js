// Como a página da gestão de aeronaves (gestao.html) abre, pelo endereço, antes de qualquer outra coisa:
//   local     ?local=1: a demonstração sem rede, com os dados do gerador (js/gestao/gerador/), sem login; &hoje=AAAA-MM-DD
//             fixa a data (sem ela, hoje em São Paulo)
//   supabase  o banco da prévia, com login: no endereço da prévia, ou no localhost com ?supabase=previa (ou teste, o
//             servidor falso dos testes E2E)
//   recusado  qualquer outro caso: o endereço da produção sempre, e um endereço onde a funcionalidade gestao está desligada
//             (js/funcionalidades.js). Nada é criado: nem cliente do Supabase, nem sessão
// O projeto da produção nunca é escolhido, nem no localhost (?supabase=producao é recusado).
import { LOCAIS, PROJETOS, projetoSupabase } from '../config-supabase.js';
import { ligada } from '../funcionalidades.js';
import { dataValida } from './datas.js';

const PERMITIDOS = ['previa', 'teste'];
const RECUSA = 'A gestão de aeronaves não está disponível neste endereço.';

export function modoDaGestao(endereco) {
  const parametros = new URLSearchParams(endereco.search);
  const projeto = projetoSupabase(endereco);
  const noLocalhost = LOCAIS.includes(endereco.hostname);
  if ((projeto && projeto.nome === 'producao') || (!noLocalhost && !ligada('gestao', { location: endereco }))) {
    return { modo: 'recusado', motivo: RECUSA };
  }
  if (parametros.get('local') === '1') {
    const hoje = parametros.get('hoje');
    return { modo: 'local', hoje: dataValida(hoje) ? hoje : null };
  }
  if (projeto && PERMITIDOS.includes(projeto.nome)) return { modo: 'supabase', projeto: { nome: projeto.nome, ...PROJETOS[projeto.nome] } };
  return { modo: 'recusado', motivo: noLocalhost ? 'No localhost, abra com ?local=1 (a demonstração sem rede) ou ?supabase=previa.' : RECUSA };
}
