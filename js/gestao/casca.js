// A casca da página da gestão de aeronaves (gestao.html): a navegação das telas que o papel vê, a tela aberta pelo
// endereço (#/<tela>, js/gestao/telas.js), a conta no topo e a faixa da demonstração. Liga-se ao mestre-detalhe por
// js/views/navegacao.js, sem carregar a casca da escola (js/views/telas.js).
import { $, focarNoTitulo } from '../dom.js';
import { esc } from '../format.js';
import { ligarCasca } from '../views/navegacao.js';
import { ROTULOS } from './perfis.js';
import { TELAS, destinoDoEndereco, enderecoDoDestino, telasDo } from './telas.js';

let papel = null;
let aberta = null;
const aoAbrir = new Set();

/** Mostra uma seção de main#conteudo (a tela, o login, a recusa) e esconde as outras. */
export function mostrarSecao(id) {
  for (const secao of document.querySelectorAll('main#conteudo > section')) secao.classList.toggle('on', secao.id === id);
}

function abrirPeloEndereco({ focar = false } = {}) {
  const destino = destinoDoEndereco(location.hash, papel);
  const endereco = enderecoDoDestino(destino);
  if (location.hash !== endereco) history.replaceState(null, '', endereco);
  aberta = destino.tela;
  mostrarSecao(`s-${aberta}`);
  for (const link of document.querySelectorAll('#navegacao-lista a')) {
    if (link.dataset.tela === aberta) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = `${TELAS[aberta].rotulo} · AutoEscala`;
  for (const fazer of aoAbrir) fazer(destino);
  if (focar) focarNoTitulo($(`#s-${aberta}`));
}

/** Uma função chamada a cada tela aberta, com { tela, item }. */
export const quandoAbrir = fazer => aoAbrir.add(fazer);

export function montarCasca({ organizacao, papel: doPapel, sair = null }) {
  papel = doPapel;
  $('#navegacao-lista').innerHTML = telasDo(papel).map(tela => `<li><a href="#/${tela}" data-tela="${tela}"><span class="nav-rotulo">${esc(TELAS[tela].rotulo)}</span>${
    TELAS[tela].prototipo ? '<span class="gestao-prototipo">Protótipo</span>' : ''}</a></li>`).join('');
  $('#navegacao').hidden = false;
  $('#gestao-organizacao').textContent = organizacao.nome;
  $('#gestao-papel').textContent = ROTULOS[papel];
  $('#gestao-conta').hidden = false;
  if (sair) {
    $('#btn-sair').hidden = false;
    $('#btn-sair').addEventListener('click', sair);
  }
  document.body.dataset.papel = papel;
  ligarCasca({
    telaAberta: () => aberta,
    itemNoEndereco(tela, item, { empilhar = false, detalhe = null } = {}) {
      if (tela !== aberta) return;
      const endereco = enderecoDoDestino({ tela, item: item === null || item === undefined ? null : String(item) });
      if (location.hash === endereco) return;
      // A entrada do detalhe leva { detalhe }: o mestre-detalhe a tira do histórico com Voltar
      if (empilhar) history.pushState(detalhe ? { detalhe } : null, '', endereco);
      else history.replaceState(null, '', endereco);
    }
  });
  addEventListener('hashchange', () => abrirPeloEndereco({ focar: true }));
  abrirPeloEndereco();
}

/** A faixa "Demonstração · dados fictícios", com o texto e, no modo local, "Reiniciar demonstração". */
export function mostrarFaixa({ texto, reiniciar = null }) {
  $('#faixa-demonstracao-texto').textContent = texto;
  $('#faixa-demonstracao').hidden = false;
  if (reiniciar) {
    $('#btn-reiniciar').hidden = false;
    $('#btn-reiniciar').addEventListener('click', reiniciar);
  }
}
