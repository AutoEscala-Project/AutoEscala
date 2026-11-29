// Aprovar (section#s-apr, js/views/aprovar.js): aprovar, reabrir e "Fixar os N voos novos", baixar os arquivos (cada
// exportação fica registrada na data) e copiar o link. Importado por js/eventos/escala.js (js/main.js é congelado)
import { gravarAlteracao, gravarEscalaCalculada, gravarSemOMotor, aindaNaoAbriu, fotoDaEscala, fotoDaEscalaTravada, gravarNaEscala, ultimaGravacao } from '../actions.js';
import { aprovar as aprovarEscala, reabrir as reabrirEscala, voosNovos, fixarVoosNovos } from '../aprovacao.js';
import { impressaoDaEscala, registrarExportacao } from '../exportacoes.js';
import { operaEscala } from '../perfis.js';
import { $, showToast, anunciar, focarNoTitulo } from '../dom.js';
import { exp, pdf, planilha } from '../export.js';
import { S, RES, DATA, isGestor, modoCompartilhado } from '../state.js';
import { ApiClient } from '../storage.js';
import { confirmado } from './confirmacao.js';
import { rAprovar, textoDaAprovacao } from '../views/aprovar.js';
import { registrarDesenho } from '../redesenho.js';
import { registrarTela } from '../views/telas.js';

// O desenho da tela (js/redesenho.js): a leitura dos pedidos refaz só as pendências (o botão armado continua armado)
registrarDesenho('aprovar', rAprovar, { em: ['dados', 'consulta', 'releitura', 'escala', 'perfil', 'pedidos'], ordem: 82, comMomento: true });

// Exportar é usar a escala: a escala só calculada fica gravada (quem só consulta não grava). A exportação do Operador e do
// Administrador fica registrada na data (quando, quem e a impressão da escala exportada; d32), gravada sem o motor: a
// escala da tela é a exportada. Antes da aprovação também. Só a que entregou o arquivo ao navegador fica registrada (o
// PDF sem a biblioteca, o Excel sem o modelo: nada), com a impressão da escala do clique (a planilha lê a escala copiada
// no clique, e o modelo chega depois)
async function exportar(tipo, baixar) {
  const registra = Boolean(!isGestor() && RES && !aindaNaoAbriu() && (ApiClient.perfil ? operaEscala(ApiClient.perfil) : true));
  const impressao = registra ? impressaoDaEscala(RES, S) : null, por = ApiClient.autorAtual || '', data = DATA;
  // O Excel chega depois (o modelo): a escala só calculada é gravada já, na data do clique
  // Exportar não refaz a escala da tela: nenhuma das gravações mostra "Atualizada às"
  let entregou = false;
  try {
    const entrega = baixar();
    if (entrega instanceof Promise) gravarEscalaCalculada({ marcar: false });
    entregou = await entrega;
  } catch (e) {
    console.warn(e);
    showToast('Não foi possível montar o arquivo. Recarregue a página e tente de novo.');
  }
  // Com outra data aberta, nada: abrir uma data não grava
  if (DATA !== data) return;
  // A mesma escala baixada de novo no mesmo tipo, pela mesma pessoa, não registra outra vez: o registro continua dizendo
  // quando ela foi exportada primeiro
  const antes = (S.exportacoes || {})[tipo];
  const novo = registra && entregou && !(antes && antes.impressao === impressao && antes.por === por);
  // No CSV e no PDF, uma gravação só: a do registro leva também a escala só calculada (no Excel, ela já foi gravada)
  if (!novo) { gravarEscalaCalculada({ marcar: false }); return; }
  S.exportacoes = registrarExportacao(S.exportacoes, tipo, { em: new Date().toISOString(), por, impressao });
  gravarSemOMotor();
}
$('#exp').onclick = () => exportar('csv', exp);
$('#pdf').onclick = () => exportar('pdf', pdf);
$('#xlsx').onclick = () => exportar('xlsx', planilha);

// No modo compartilhado o link leva só a data: quem abre entra com a própria conta e lê do servidor
function linkDaData(data) {
  const url = new URL(window.location.href);
  const projeto = url.searchParams.get('supabase');
  // Só a data: sem a tela (o fragmento) e sem os outros parâmetros
  url.search = '';
  url.hash = '';
  if (projeto) url.searchParams.set('supabase', projeto);
  url.searchParams.set('data', data);
  return url.toString();
}

// Sem o servidor, a escala fica só neste navegador: não há link que leve a escala inteira no endereço (exporia nomes,
// pesos e horas)
$('#btn-share-link').onclick = async () => {
  if (!modoCompartilhado()) {
    showToast('Sem o servidor, a escala fica só neste navegador: o link da escala é do app publicado, com login.');
    return;
  }
  const url = linkDaData(DATA);
  try {
    await navigator.clipboard.writeText(url);
    showToast('Link da escala copiado (quem abrir entra com a própria conta).', 'ok');
  } catch {
    prompt('Copie o link da escala:', url);
  }
};

// O aviso de que deu certo espera a gravação: a recusada pelo servidor já tem a faixa do alto, que diz que não foi salva (sem
// conexão, ele vem quando a gravação sair)
const avisarSeGravou = texto => ultimaGravacao().then(gravou => { if (gravou) showToast(texto, 'ok'); });

// Aprovar a escala: todos os voos ficam fixos e o selo diz quando e quem aprovou. Reabrir solta os voos: a
// escala volta a ser refeita inteira a cada alteração. Os dois pedem confirmação
document.addEventListener('click', e => {
  const aprovar = e.target.closest('#btn-aprovar'), reabrir = e.target.closest('#btn-reabrir');
  if ((!aprovar && !reabrir) || isGestor() || !RES || aindaNaoAbriu()) return;
  if (aprovar) {
    if (!confirmado(aprovar, 'Confirmar aprovação')) return;
    // O voo fixo pelo operador na Escala (o instrutor escolhido e o voo agendado) continua com a marca: reabrir a escala
    // não o solta. O agendado fora da escala (o pedido foi tirado dela) continua fixo, para o voo voltar ao lugar dele
    // A aprovação fixa o que a escala da tela deixa entrar, sem o motor (o caminho do F1g, gravarNaEscala): rodado de
    // novo, ele poderia pôr um pedido que não estava na tela, e esse voo ficaria sem pino. A foto é a de antes
    const foto = fotoDaEscala();
    const aprovada = aprovarEscala(S, RES.out, { em: new Date().toISOString(), por: ApiClient.autorAtual || '' });
    if (!aprovada) return;
    [S.fixos, S.aprovacao] = [aprovada.fixos, aprovada.aprovacao];
    if (!gravarNaEscala(foto, 'mod', `Escala aprovada: ${RES.out.length} ${RES.out.length === 1 ? 'voo fixado' : 'voos fixados'}`)) return;
    avisarSeGravou('Escala aprovada: os voos ficam fixos.');
    // O botão virou "Reabrir": o foco vai para ele
    $('#btn-reabrir')?.focus();
  } else {
    if (!confirmado(reabrir, 'Confirmar reabertura')) return;
    // Os voos em andamento (Em Voo, Atrasado, Pousou, Cancelado) e os fixados pelo operador na Escala continuam fixos
    // A reabertura fica registrada: quando e quem (d33)
    const reaberta = reabrirEscala(S, { em: new Date().toISOString(), por: ApiClient.autorAtual || '' });
    if (!reaberta) return;
    [S.fixos, S.aprovacao, S.reabertura] = [reaberta.fixos, reaberta.aprovacao, reaberta.reabertura];
    if (!gravarAlteracao('mod', 'Escala reaberta: volta a ser refeita a cada alteração')) return;
    avisarSeGravou('Escala reaberta.');
    $('#btn-aprovar')?.focus();
  }
});

// "Fixar os N voos novos" (escala aprovada): o voo que entrou depois da aprovação, sem pino (o da lista de espera que a
// conciliação pôs no lugar do cancelado, E), fica fixo onde está; os outros pinos não mudam
document.addEventListener('click', e => {
  const b = e.target.closest('#btn-fixar-novos');
  if (!b || isGestor() || !RES || !S.aprovacao || aindaNaoAbriu()) return;
  const novos = voosNovos(S.fixos, RES.out);
  if (!novos.length) return;
  // Sem o motor, como a aprovação: rodado de novo, ele poderia pôr um pedido que esperava, e o botão voltaria
  const foto = fotoDaEscalaTravada();
  S.fixos = fixarVoosNovos(S.fixos, RES.out);
  const texto = novos.length === 1 ? `Voo novo fixado: ${novos[0].s}` : `${novos.length} voos novos fixados: ${novos.map(o => o.s).join(', ')}`;
  if (!gravarNaEscala(foto, 'mod', texto)) return;
  avisarSeGravou(`${texto}.`);
  $('#btn-reabrir')?.focus();
});

// As tarefas da linha levam a um bloco (#/apr/<bloco>): o foco vai para o título dele. Na Aprovação, para o botão (Aprovar
// escala ou Reabrir), com o estado dito ao leitor de tela; sem botão (quem só consulta, a escala sem voo ou sem as horas
// dos instrutores), o foco vai para o título, e o estado diz o porquê
function mostrarBloco(item) {
  const bloco = ['pendencias', 'aprovacao', 'exportacoes'].includes(item) ? $(`#apr-${item}`) : null;
  if (!bloco || item !== 'aprovacao') return bloco;
  // O de aprovar ou o de reabrir (o último: "Fixar os N voos novos" vem antes)
  const botao = [...document.querySelectorAll('#aprovacao button')].filter(b => !b.disabled && b.getClientRects().length).at(-1);
  if (botao) botao.focus({ preventScroll: true });
  else focarNoTitulo(bloco);
  anunciar(textoDaAprovacao());
  return { lugar: bloco, focou: true };
}
registrarTela('apr', { aoMostrar: mostrarBloco });
