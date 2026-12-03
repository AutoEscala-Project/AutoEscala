// O RAB (Registro Aeronáutico Brasileiro, da ANAC) de um avião da frota, sem DOM: a etiqueta da linha em Recursos e o
// que o detalhe mostra, a partir da seção que a rab-api devolve para a matrícula no POST /frota ({ ok: true, ...ficha } ou
// { ok: false, erro, status }; README da rab-api, "API"). A consulta e o estado ficam em js/views/rab.js.
import { esc } from './format.js';

const dataBr = iso => iso.split('-').reverse().join('/');
const dias = n => `${n} ${n === 1 ? 'dia' : 'dias'}`;

// A etiqueta curta de cada alerta que pede ação. Os informativos (o táxi-aéreo, a data que o RAB não controla) e a
// divergência do táxi-aéreo, que não pesa para a escola, não vão para a linha
const ETIQUETA = {
  MATRICULA_CANCELADA: () => 'Matrícula cancelada',
  SITUACAO_IRREGULAR: () => 'Situação na ANAC',
  CVA_VENCIDO: () => 'CVA vencido',
  CA_VENCIDO: () => 'CA vencido',
  CVA_VENCENDO: s => (s.cva.diasRestantes === 0 ? 'CVA vence hoje' : `CVA em ${dias(s.cva.diasRestantes)}`),
  CVA_SEM_DATA: () => 'Sem CVA no RAB'
};

/** A etiqueta da linha (texto curto e o rótulo, a frase da rab-api), ou null: nada que peça ação, ou sem consulta. */
export function alertaDoRab(secao) {
  if (!secao) return null;
  if (!secao.ok) return secao.status === 404 ? { texto: 'Fora do RAB', rotulo: 'A matrícula não está no RAB da ANAC.' } : null;
  const alerta = (secao.alertas || []).find(a => a.nivel !== 'info' && ETIQUETA[a.codigo]);
  return alerta ? { texto: ETIQUETA[alerta.codigo](secao), rotulo: alerta.mensagem } : null;
}

// Uma validade (CVA ou CA) em frase: a data, se venceu ou quanto falta; sem data, o que o RAB anota no lugar ("ABORDO" nos
// experimentais)
function validade(v) {
  if (!v.validade) return v.anotacao ? `sem data no RAB (anota “${v.anotacao}”)` : 'sem data no RAB';
  if (v.vencido) return `vencido em ${dataBr(v.validade)} (há ${dias(-v.diasRestantes)})`;
  return `válido até ${dataBr(v.validade)} (${v.diasRestantes === 0 ? 'vence hoje' : `faltam ${dias(v.diasRestantes)}`})`;
}

/** As linhas do detalhe de uma ficha: [id, rótulo, texto]. */
export function camposDoRab(s) {
  const situacao = s.situacaoAeronavegabilidade;
  const descricao = situacao.descricao || `sem situação publicada (código “${situacao.codigo}”)`;
  return [
    ['rab-aeronavegavel', 'Aeronavegável', s.aeronavegavel ? 'Sim' : 'Não'],
    ['rab-situacao', 'Situação', situacao.motivos.length ? `${descricao}: ${situacao.motivos.join('; ')}` : descricao],
    ['rab-cva', 'CVA', validade(s.cva)],
    ['rab-ca', 'CA', [s.ca.tipo, validade(s.ca)].filter(Boolean).join(' · ')],
    ['rab-instrucao', 'Instrução (RBAC 141)', s.autorizacoes.instrucao141 ? 'operador autorizado' : 'operador não autorizado'],
    ['rab-taxi', 'Táxi-aéreo', s.aptaTaxiAereo ? 'apto' : `não (configurado para ${s.configuradaPara || 'regulamento não informado'})`],
    ['rab-modelo', 'No RAB', [[s.fabricante, s.modelo].filter(Boolean).join(' '), s.numeroDeSerie && `nº de série ${s.numeroDeSerie}`].filter(Boolean).join(' · ') || 'sem dados da aeronave']
  ];
}

/** Os alertas da ficha, do mais grave ao informativo (o do táxi-aéreo já está nas linhas). Sem alerta: vazio. */
export function alertasDoRabHtml(s) {
  const ordem = { critico: 0, atencao: 1, info: 2 };
  const alertas = (s.alertas || []).filter(a => a.codigo !== 'SEM_TAXI_AEREO').sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
  if (!alertas.length) return '';
  return `<ul class="rab-alertas">${alertas.map(a => `<li class="${esc(a.nivel)}">${esc(a.mensagem)}</li>`).join('')}</ul>`;
}

/** O texto de uma falha da consulta (o erro de js/backends/supabase.js, consultarRab). */
export function textoDoErroDoRab(e) {
  if (e && e.code === 'tempo') return 'O RAB não respondeu a tempo. Tente de novo em instantes.';
  if (e && e.code === 'conexao') return 'Sem conexão com o servidor. Tente de novo quando a conexão voltar.';
  return (e && e.texto) || `O RAB está indisponível agora${e && e.status ? ` (${e.status})` : ''}. Tente de novo em instantes.`;
}

/** "Dados abertos do RAB de 02/12/2026": a data do arquivo da ANAC que a rab-api carregou. */
export const fonteDoRab = iso => (iso ? `Dados abertos do RAB de ${dataBr(iso)}` : 'Dados abertos do RAB');
