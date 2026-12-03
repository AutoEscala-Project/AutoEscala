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

const plural = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

// O resumo de cada tela, enquanto as telas não chegam: o que a organização tem
function resumir(dados) {
  const t = nome => dados.tabela(nome).length;
  return {
    voo: `${plural(t('viagens'), 'viagem', 'viagens')}, ${plural(t('pernas'), 'perna', 'pernas')}.`,
    pil: `${plural(t('pilotos'), 'piloto', 'pilotos')}.`,
    aer: `${plural(t('aeronaves'), 'aeronave', 'aeronaves')}.`,
    doc: `${plural(t('documentos_da_aeronave') + t('documentos_do_piloto'), 'documento', 'documentos')}.`,
    fin: `${plural(t('lancamentos'), 'lançamento', 'lançamentos')}.`,
    for: `${plural(t('fornecedores'), 'fornecedor', 'fornecedores')}.`,
    ana: `${plural(t('proprietarios'), 'proprietário', 'proprietários')}.`
  };
}

function recusar(texto) {
  $('#recusado-texto').textContent = texto;
  mostrarSecao('s-recusado');
}

async function abrir(backend, organizacao, { faixa, reiniciar = null, aoSair = null }) {
  const dados = await criarDados(backend, organizacao).carregar();
  if (faixa) mostrarFaixa({ texto: faixa, reiniciar });
  const resumos = resumir(dados);
  quandoAbrir(({ tela }) => { $(`[data-resumo="${tela}"]`).textContent = resumos[tela]; });
  montarCasca({ organizacao, papel: organizacao.papel, sair: aoSair });
}

async function iniciar() {
  const modo = modoDaGestao(location);
  if (modo.modo === 'recusado') return recusar(modo.motivo);
  if (modo.modo === 'local') {
    const backend = criarBackendLocal({ hoje: modo.hoje || hojeEmSaoPaulo() });
    const [organizacao] = await backend.organizacoes();
    return abrir(backend, organizacao, {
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
    faixa: organizacao.demonstracao ? 'Organização de demonstração no banco da prévia.' : null,
    aoSair: () => sair(cliente)
  });
}

iniciar().catch(erro => {
  recusar(`Não foi possível abrir a gestão de aeronaves: ${erro.message}`);
  showToast('Não foi possível abrir.', 'erro');
});
