// "RAB · ANAC" em Recursos: a situação de cada avião da frota no Registro Aeronáutico Brasileiro (aeronavegável, CVA, CA,
// autorizações e alertas), pela função rab do servidor (supabase/functions/rab), que chama a rab-api. Uma consulta para a
// frota inteira quando Recursos é desenhado, guardada na memória desta página; "Consultar de novo" refaz. Só no modo
// compartilhado (no modo local não há servidor). Nada disso vai para o estado, o cadastro, o histórico ou o link, e a
// rab-api não devolve nomes de proprietários e operadores. O texto, sem DOM, vem de js/rab.js.
import { hora } from '../analise-anac.js';
import { esc } from '../format.js';
import { ApiClient } from '../storage.js';
import { alertaDoRab, camposDoRab, alertasDoRabHtml, textoDoErroDoRab, fonteDoRab } from '../rab.js';

const MAXIMO = 30; // o limite da rab-api por consulta
const RAB = { estado: 'ocioso', secoes: new Map(), erro: '', fonte: '', quando: null, chave: '', pedido: 0 };

// Quem a tela avisa quando a consulta muda (o desenho de Recursos)
let aoMudar = () => {};
export function aoMudarRab(fazer) {
  aoMudar = fazer;
}

const podeConsultar = () => ApiClient.temConsultaRab();

// A consulta da frota: uma vez por conjunto de matrículas (a frota que muda consulta de novo); deNovo: "Consultar de
// novo". A resposta de um pedido que ficou para trás não vale
export async function consultarRabDaFrota(matriculas, { deNovo = false } = {}) {
  const pedidas = matriculas.slice(0, MAXIMO);
  const chave = pedidas.join(' ');
  if (!podeConsultar() || !pedidas.length || RAB.estado === 'enviando' || (!deNovo && chave === RAB.chave)) return;
  const pedido = ++RAB.pedido;
  RAB.chave = chave;
  RAB.estado = 'enviando';
  RAB.erro = '';
  aoMudar();
  try {
    const resposta = await ApiClient.consultarRab(pedidas);
    if (pedido !== RAB.pedido) return;
    RAB.secoes = new Map((resposta.aeronaves || []).map(s => [s.matricula, s]));
    RAB.fonte = (resposta.fonte && resposta.fonte.dadosAbertosRab) || '';
    RAB.quando = new Date();
    RAB.estado = 'pronto';
  } catch (e) {
    if (pedido !== RAB.pedido) return;
    RAB.estado = 'erro';
    RAB.erro = textoDoErroDoRab(e);
  }
  aoMudar();
}

/** A etiqueta da linha de um avião (o que pede ação no RAB), ou null. */
export const alertaDoRabNaLinha = reg => (podeConsultar() ? alertaDoRab(RAB.secoes.get(reg)) : null);

/** A seção "RAB · ANAC" do detalhe de um avião, ou null no modo local. */
export function secaoDoRab(reg) {
  if (!podeConsultar()) return null;
  const s = RAB.secoes.get(reg);
  const enviando = RAB.estado === 'enviando';
  const estado = enviando ? 'Consultando o RAB da ANAC…' : RAB.estado === 'erro' ? RAB.erro : s && !s.ok ? s.erro : '';
  const campos = s && s.ok ? camposDoRab(s).map(([id, rotulo, texto]) => ({ id, rotulo, tipo: 'leitura', texto })) : [];
  const fonte = `${fonteDoRab(RAB.fonte)}${RAB.quando ? `, consultados às ${hora(RAB.quando)}` : ''}. Nomes de proprietários e operadores não são mostrados.`;
  const html = (s && s.ok ? alertasDoRabHtml(s) : '')
    + `<p class="rab-estado${RAB.estado === 'erro' ? ' erro' : ''}" role="status">${enviando ? '<span class="anac-girando" aria-hidden="true"></span>' : ''}${esc(estado)}</p>`
    + `<p class="h rab-fonte">${esc(fonte)} <button type="button" class="btn quiet" data-act="rab-consultar"${enviando ? ' disabled' : ''}>Consultar de novo</button></p>`;
  const resumo = s && s.ok ? (s.aeronavegavel ? '· aeronavegável' : '· não aeronavegável') : '';
  return { id: 'rab', titulo: 'RAB · ANAC', icone: 'i-aviao', escopo: 'Registro Aeronáutico Brasileiro', resumo, campos, html };
}
