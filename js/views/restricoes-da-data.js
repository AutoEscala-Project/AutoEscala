// As entradas da Escala (H, #entradas): uma fileira sempre à vista com as restrições do operador (a conta), os pedidos
// processados (leva ao Processamento) e os critérios; e os dois painéis que ela abre, #restricoes-da-data (os horários
// fechados, details#fechamentos, e a lista do que o operador pôs à mão: js/restricoes-da-data.js) e #compactacao (os
// critérios: js/views/escala.js). Os painéis começam fechados e ficam como a pessoa deixou até recarregar; a data que abre
// com algum horário fechado abre o primeiro (o bloco deles continua à vista). Os botões: js/eventos/restricoes-da-data.js
import { S, RES, isGestor, estadoDaEscala } from '../state.js';
import { dadosLidos } from '../actions.js';
import { $, trocarConteudo } from '../dom.js';
import { esc, hm } from '../format.js';
import { nomeDoRecurso } from '../categorias.js';
import { OPCOES_DE_BURACOS, OPCOES_DE_HORARIOS, normalizarCriterios } from '../criterios.js';
import { fechamentosDoEstado } from '../fechamentos.js';
import { ligada } from '../funcionalidades.js';
import { restricoesDoOperador } from '../restricoes-da-data.js';
import { podeVer } from '../telas.js';
import { ApiClient } from '../storage.js';
import { mostrarFechamentos } from './fechamentos.js';
import { vooJaDecolou } from '../edicao-do-voo.js';
import { MOTIVO_DO_PEDIDO_QUE_DECOLOU } from '../processamento.js';

export const restricoesDaTela = () => restricoesDoOperador(estadoDaEscala(), RES, { prioridade: ligada('prioridade') });

// Um painel da fileira: aberto ou fechado, o botão diz
export function abrirPainel(botao, aberto) {
  const painel = document.getElementById(botao.getAttribute('aria-controls'));
  botao.setAttribute('aria-expanded', String(aberto));
  painel.hidden = !aberto;
}

const escrever = (el, texto) => { if (el.textContent !== texto) el.textContent = texto; };

// As linhas de cada tipo: o texto e os botões (quem só consulta lê, só com "Abrir", que mostra)
const doVoo = x => [x.nome, x.mis];
const botao = (act, x, texto, rotulo, dados = '') => `<button type="button" class="btn quiet${act === 'restricoes' ? '' : ' edit-only'}" data-act="${act}" data-id="${esc(x.stuId)}" data-mid="${esc(x.mid)}"${dados} aria-label="${esc(rotulo)}">${texto}</button>`;
const abrir = x => botao('restricoes', x, 'Abrir', `Abrir as restrições de ${x.nome}`);
// nota: o porquê do botão desligado, embaixo do texto da linha (o botão o tem como descrição)
function linha(tipo, x, partes, acoes, nota = '') {
  return `<li data-restricao="${tipo}" data-fkey="${esc(x.fKey)}"><span>${partes.filter(Boolean).map(esc).join(' · ')}${nota}</span><span class="restricao-acoes">${acoes.filter(Boolean).join('')}</span></li>`;
}
const quem = x => (x.turma ? `a turma de ${x.mis}` : x.nome);
// "Soltar" desligado fica na linha e diz por quê, como o das Sugestões (js/views/reparo.js); quem só consulta não o vê
const idDoTravado = x => `soltar-travado-${x.fKey}`;
const soltar = x => !isGestor() && botao('soltar-voo', x, 'Soltar', `Soltar ${quem(x)}`, ` data-fkey="${esc(x.fKey)}"${x.solta ? '' : ` disabled aria-describedby="${esc(idDoTravado(x))}"`}`);
const travado = x => (x.travado && !isGestor() ? ` <small class="restricao-travada edit-only" id="${esc(idDoTravado(x))}">${esc(x.travado.replace(/^./, c => c.toUpperCase()))}.</small>` : '');
// "Automático" no pedido cujo voo já decolou (B1: Em Voo, Pousou; na turma, um aluno dela) fica desligado e diz por quê,
// como o "Soltar" travado
export const vooDoEscolhidoDecolou = x => vooJaDecolou(RES && RES.out, ((RES && RES.out) || []).find(o => o.fKey === x.fKey && !o.trecho), S.fStatus);
const idDoDecolou = x => `automatico-decolou-${x.fKey}`;
const automatico = x => !isGestor() && botao('instrutor-automatico', x, 'Automático', `Instrutor automático para ${x.nome}`, vooDoEscolhidoDecolou(x) ? ` disabled aria-describedby="${esc(idDoDecolou(x))}"` : '');
const decolou = x => (vooDoEscolhidoDecolou(x) && !isGestor() ? ` <small class="restricao-travada edit-only" id="${esc(idDoDecolou(x))}">${esc(MOTIVO_DO_PEDIDO_QUE_DECOLOU)}</small>` : '');
const TIPOS = [
  ['agendados', 'agendado', 'Voos agendados', x => [x.turma ? `Turma de ${x.mis}` : x.nome, x.turma ? '' : x.mis, hm(x.a), nomeDoRecurso(x.r), x.ins || 'fora da escala', x.conflito ? 'em conflito' : ''],
    x => [soltar(x), abrir(x)], travado],
  ['escolhidos', 'escolhido', 'Instrutor escolhido', x => [...doVoo(x), x.ins || 'saiu do cadastro'],
    x => [automatico(x), abrir(x)], decolou],
  ['prioridades', 'prioridade', 'Prioridade', x => [...doVoo(x), `prioridade ${x.naTela}`], x => [abrir(x)]],
  ['tirados', 'tirado', 'Tirados da escala', doVoo, x => [abrir(x)]]
];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export function rEntradas(momento) {
  if (!dadosLidos) return;
  if (momento === 'dados' && fechamentosDoEstado(S).length) abrirPainel($('#btn-restricoes-da-data'), true);
  const r = restricoesDaTela();
  escrever($('#btn-restricoes-da-data'), `Restrições do operador · ${r.doOperador}`);
  const pedidos = `Pedidos processados · ${(RES && RES.tot) || 0}`;
  const lugar = $('#entrada-pedidos');
  const html = podeVer('proc', ApiClient.perfil || null) ? `<a href="#/proc">${pedidos}</a>` : `<span>${pedidos}</span>`;
  if (lugar.innerHTML !== html) trocarConteudo(lugar, html);
  const c = normalizarCriterios(S.criterios);
  const nome = (opcoes, id) => opcoes.find(([v]) => v === id)[1];
  escrever($('#btn-criterios'), `Critérios · ${nome(OPCOES_DE_BURACOS, c.buracos)} · ${nome(OPCOES_DE_HORARIOS, c.horarios)}`);
  const grupos = TIPOS.filter(([campo]) => r[campo].length)
    .map(([campo, tipo, titulo, partes, acoes, nota = () => '']) => `<h3>${titulo}</h3><ul class="restricoes-lista">${r[campo].map(x => linha(tipo, x, partes(x), acoes(x), nota(x))).join('')}</ul>`);
  const fixos = [r.peloStatus && plural(r.peloStatus, 'voo fixo pelo status', 'voos fixos pelo status'), r.pelaAprovacao && plural(r.pelaAprovacao, 'voo fixo pela aprovação', 'voos fixos pela aprovação')].filter(Boolean);
  trocarConteudo($('#restricoes-corpo'), `${grupos.join('')}${r.doOperador ? '' : '<p class="h">Nada posto à mão nesta data.</p>'}${fixos.length ? `<p class="h">${fixos.join(' · ')}.</p>` : ''}`);
}

// O painel aberto (#/esc/restricoes-da-data, o aviso do trilho): o foco no bloco dos horários fechados, o primeiro dele
export function mostrarRestricoesDaData() {
  abrirPainel($('#btn-restricoes-da-data'), true);
  return mostrarFechamentos();
}
