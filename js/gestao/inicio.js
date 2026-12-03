// A entrada da página da gestão de aeronaves (gestao.html). O modo vem do endereço (js/gestao/modo.js) antes de tudo: no
// endereço recusado (o da produção, sempre), a página só diz que não abre, sem criar cliente, sessão ou dados.
//   local     o backend local (o gerador e as mudanças no navegador), o Administrador da demonstração, sem rede
//   supabase  o cliente do banco da prévia, o login e a organização; a faixa só nas organizações de demonstração
import { $, showToast } from '../dom.js';
import { criarBackendLocal } from './backends/local.js';
import { criarBackendSupabase } from './backends/supabase.js';
import { montarCasca, mostrarFaixa, mostrarSecao, quandoAbrir } from './casca.js';
import { criarCliente } from './cliente.js';
import { criarDados } from './dados.js';
import { hojeEmSaoPaulo } from './datas.js';
import { modoDaGestao } from './modo.js';
import { entrarNoBanco, sair } from './sessao.js';
import { criarTelaDeAeronaves } from './views/aeronaves.js';
import { criarTelaDeDocumentos } from './views/documentos.js';
import { criarTelaDeFinanceiro } from './views/financeiro.js';
import { criarTelaDeFornecedores } from './views/fornecedores.js';
import { criarTelaDePilotos } from './views/pilotos.js';
import { criarTelaDeVoos } from './views/voos.js';

const plural = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

// O resumo das telas que ainda não chegaram: o que a organização tem
function resumir(dados) {
  const t = nome => dados.tabela(nome).length;
  return {
    ana: `${plural(t('proprietarios'), 'proprietário', 'proprietários')}.`
  };
}

function recusar(texto) {
  $('#recusado-texto').textContent = texto;
  mostrarSecao('s-recusado');
}

async function abrir(backend, organizacao, { hoje, faixa, reiniciar = null, aoSair = null }) {
  const dados = await criarDados(backend, organizacao).carregar();
  if (faixa) mostrarFaixa({ texto: faixa, reiniciar });
  const resumos = resumir(dados);
  const telas = {
    voo: criarTelaDeVoos({ dados, hoje }), pil: criarTelaDePilotos({ dados, hoje }),
    aer: criarTelaDeAeronaves({ dados, hoje }), doc: criarTelaDeDocumentos({ dados, hoje }),
    fin: criarTelaDeFinanceiro({ dados, hoje }), for: criarTelaDeFornecedores({ dados, hoje })
  };
  quandoAbrir(({ tela, item }) => {
    if (telas[tela]) telas[tela].mostrar({ item });
    else $(`[data-resumo="${tela}"]`).textContent = resumos[tela];
  });
  montarCasca({ organizacao, papel: organizacao.papel, sair: aoSair });
}

async function iniciar() {
  const modo = modoDaGestao(location);
  if (modo.modo === 'recusado') return recusar(modo.motivo);
  if (modo.modo === 'local') {
    const hoje = modo.hoje || hojeEmSaoPaulo();
    const backend = criarBackendLocal({ hoje });
    const [organizacao] = await backend.organizacoes();
    return abrir(backend, organizacao, {
      hoje,
      faixa: 'As mudanças ficam só neste navegador.',
      async reiniciar() {
        await backend.reiniciar();
        location.reload();
      }
    });
  }
  const cliente = await criarCliente(modo.projeto);
  const backend = criarBackendSupabase(cliente);
  const organizacao = await entrarNoBanco(cliente, backend);
  if (!organizacao) return undefined;
  return abrir(backend, organizacao, {
    hoje: hojeEmSaoPaulo(),
    faixa: organizacao.demonstracao ? 'Organização de demonstração no banco da prévia.' : null,
    aoSair: () => sair(cliente)
  });
}

iniciar().catch(erro => {
  recusar(`Não foi possível abrir a gestão de aeronaves: ${erro.message}`);
  showToast('Não foi possível abrir.', 'erro');
});
