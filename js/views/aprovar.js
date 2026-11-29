// Aprovar (section#s-apr): as pendências da data (js/linha-do-dia.js, pendenciasDaData), a Aprovação e as exportações
// registradas. Os botões e o que eles fazem: js/eventos/aprovar.js
import { $, trocarConteudo, anunciar } from '../dom.js';
import { dadosLidos } from '../actions.js';
import { esc, hm } from '../format.js';
import { pendenciasDaData } from '../linha-do-dia.js';
import { voosNovos } from '../aprovacao.js';
import { impressaoDaEscala, situacaoDasExportacoes } from '../exportacoes.js';
import { S, RES, DATA, isGestor, dadoIndisponivel } from '../state.js';
import { enderecoDoDestino } from '../telas.js';
import { contextoDoDia } from './linha.js';

// "em 10/11 às 18:05 por Operador 01", no relógio deste computador (sem o nome, no modo local)
const dois = n => String(n).padStart(2, '0');
function quandoEQuem({ em, por }) {
  const d = new Date(em);
  return `em ${dois(d.getDate())}/${dois(d.getMonth() + 1)} às ${dois(d.getHours())}:${dois(d.getMinutes())}${por ? ` por ${por}` : ''}`;
}

// O texto só é trocado quando muda
const escrever = (el, texto) => { if (el.textContent !== texto) el.textContent = texto; };

// As pendências, com a gravidade escrita; a que tem destino é um link para onde se resolve (a que o perfil não abre, ou
// que se resolve no alto da página, é só o texto)
const GRAVIDADE = { erro: ['er', 'Erro'], aviso: ['fb', 'Aviso'] };
function pendenciaHTML(p) {
  const [classe, dito] = GRAVIDADE[p.gravidade];
  const conteudo = `<span class="tag ${classe}">${dito}</span> <span class="pendencia-corpo"><b>${esc(p.titulo)}</b>${p.minuto === null ? '' : ` <time>${hm(p.minuto)}</time>`}${p.texto ? ` <small>${esc(p.texto)}</small>` : ''}</span>`;
  const item = `class="pendencia" data-pendencia="${esc(p.id)}"`;
  return `<li data-gravidade="${p.gravidade}">${p.destino ? `<a ${item} href="${enderecoDoDestino(p.destino)}" data-focar>${conteudo}</a>` : `<div ${item}>${conteudo}</div>`}</li>`;
}
let pendenciasNaTela = null;
function rPendencias() {
  const { itens, frase } = pendenciasDaData(contextoDoDia());
  // Iguais, as linhas ficam: trocadas entre apertar e soltar o mouse, um clique se perderia
  const html = itens.map(pendenciaHTML).join('');
  if (html !== pendenciasNaTela) trocarConteudo($('#pendencias'), html);
  pendenciasNaTela = html;
  $('#pendencias').hidden = !itens.length;
  $('#pendencias-vazio').hidden = itens.length > 0;
  if (!itens.length) escrever($('#pendencias-vazio'), frase);
  escrever($('#aprovacao-pendencias'), frase);
}

const temVoos = () => Boolean(RES && RES.out.length);

// O estado da aprovação, por extenso, e, sem o botão de aprovar, o porquê
export function textoDaAprovacao() {
  if (S.aprovacao) return `Escala aprovada ${quandoEQuem(S.aprovacao)}.`;
  if (!temVoos()) return 'Nenhum voo nesta data: não há escala para aprovar.';
  return ['Escala ainda não aprovada.', S.reabertura && `Reaberta ${quandoEQuem(S.reabertura)}.`, isGestor() && 'Quem só consulta não aprova.'].filter(Boolean).join(' ');
}

// Aprovar ou, na escala aprovada, reabrir e "Fixar os N voos novos" (o voo que entrou depois da aprovação, sem pino: o da
// lista de espera, E). As contagens das pendências ficam ao lado, e o texto do botão armado não muda com elas
function rAprovacao() {
  escrever($('#estado-da-aprovacao'), textoDaAprovacao());
  // Sem as horas dos instrutores, os limites do mês e do ano não foram conferidos: não aprova
  const semHoras = !S.aprovacao && temVoos() && dadoIndisponivel('horas');
  $('#aprovacao-sem-horas').hidden = !semHoras;
  if (S.aprovacao) {
    const novos = voosNovos(S.fixos, RES ? RES.out : []).length;
    const fixar = novos ? `<button type="button" class="btn sec edit-only" id="btn-fixar-novos">Fixar ${novos === 1 ? 'o voo novo' : `os ${novos} voos novos`}</button>` : '';
    trocarConteudo($('#aprovacao'), `${fixar}<button type="button" class="btn sec edit-only" id="btn-reabrir" data-dica="reabrir">Reabrir</button>`);
    return;
  }
  // Desligado (sem as horas), o porquê à vista descreve o botão; ligado, a dica do glossário
  const estado = semHoras ? 'aria-describedby="aprovacao-pendencias aprovacao-sem-horas" disabled' : 'aria-describedby="aprovacao-pendencias" data-dica="aprovar-escala"';
  trocarConteudo($('#aprovacao'), temVoos() ? `<button type="button" class="btn edit-only" id="btn-aprovar" ${estado}>Aprovar escala</button>` : '');
}

// As exportações registradas da data (d31): "Exportada" enquanto nenhuma está desatualizada; a desatualizada diz qual (a
// escala mudou depois dela). Sem nenhuma, nada. O texto não é uma região viva (é redesenhado a cada vez): quando uma
// exportação da data aberta fica desatualizada, ele é anunciado uma vez, em qualquer tela. Cada botão é descrito pelo
// registro dele
const NOME_DA_EXPORTACAO = { csv: 'CSV', pdf: 'PDF', xlsx: 'Excel' };
let desatualizadasDe = { data: null, tipos: '' };
function rExportacoes() {
  const { porTipo, desatualizadas, exportada } = situacaoDasExportacoes(S.exportacoes, impressaoDaEscala(RES, S));
  for (const t of porTipo) {
    escrever($(`#exportacao-${t.tipo}`), t.estado === 'nenhuma' ? 'Ainda não exportado.' : `Exportado ${quandoEQuem(t)}.${t.estado === 'desatualizada' ? ' A escala mudou depois.' : ''}`);
  }
  const resumo = $('#exportacoes-resumo');
  const nenhuma = porTipo.every(t => t.estado === 'nenhuma');
  const texto = exportada ? 'Exportada' : `A escala mudou depois da exportação: ${desatualizadas.map(t => NOME_DA_EXPORTACAO[t]).join(', ')}`;
  resumo.hidden = nenhuma;
  trocarConteudo(resumo, nenhuma ? '' : `<span id="exportacoes-situacao" data-exportada="${exportada}">${esc(texto)}</span>`);
  const tipos = desatualizadas.join(',');
  if (desatualizadasDe.data === DATA && tipos && tipos !== desatualizadasDe.tipos) anunciar(texto);
  desatualizadasDe = { data: DATA, tipos };
}

// A tela inteira; a leitura dos pedidos muda só as pendências. Antes dos dados da data, fica como estava
export function rAprovar(momento) {
  if (!dadosLidos) return;
  rPendencias();
  if (momento === 'pedidos') return;
  rAprovacao();
  rExportacoes();
}
