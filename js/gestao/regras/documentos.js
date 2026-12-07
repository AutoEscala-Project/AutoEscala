// A situação de um documento ou habilitação pela validade, no dia de hoje em São Paulo: Vencido, Vence em até 30, 60 ou
// 90 dias, Em dia (e Sem validade, para o que não vence). E a fonte, como a tela a diz: o que veio da consulta ao RAB ou
// à CIV da ANAC leva o nome da integração (nos dados de demonstração, "resposta simulada"); o resto, "informado pelo
// operador". O "vence em" é calculado, nunca gravado.
import { somarDias } from '../datas.js';

const SITUACOES = Object.freeze([
  { codigo: 'vencido', texto: 'Vencido', ponto: 'erro' },
  { codigo: 'ate-30', texto: 'Vence em até 30 dias', ponto: 'erro' },
  { codigo: 'ate-60', texto: 'Vence em até 60 dias', ponto: 'aviso' },
  { codigo: 'ate-90', texto: 'Vence em até 90 dias', ponto: 'aviso' },
  { codigo: 'em-dia', texto: 'Em dia', ponto: 'ok' },
  { codigo: 'sem-validade', texto: 'Sem validade', ponto: '' }
]);
const POR_CODIGO = new Map(SITUACOES.map(s => [s.codigo, s]));

/** Os dias de hoje até a validade (negativo: venceu). */
const diasAte = (validade, hoje) => Math.round((Date.parse(`${validade}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 864e5);

/** { codigo, texto, ponto, dias, prazo } — prazo: "venceu há 3 dias", "vence hoje", "vence em 12 dias". */
export function situacaoDoDocumento(validade, hoje) {
  if (!validade) return { ...POR_CODIGO.get('sem-validade'), dias: null, prazo: 'não vence' };
  const dias = diasAte(validade, hoje);
  const codigo = dias < 0 ? 'vencido' : dias <= 30 ? 'ate-30' : dias <= 60 ? 'ate-60' : dias <= 90 ? 'ate-90' : 'em-dia';
  const prazo = dias < 0 ? `venceu há ${-dias} ${-dias === 1 ? 'dia' : 'dias'}` : dias === 0 ? 'vence hoje' : `vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
  return { ...POR_CODIGO.get(codigo), dias, prazo };
}

/** A fonte de um dado, como a tela diz. demonstracao: os dados fictícios (a consulta é uma resposta simulada). */
export function textoDaFonte(fonte, { demonstracao = false } = {}) {
  const consulta = { rab: 'RAB/ANAC (rab-api)', civ: 'CIV/ANAC (CIV-api)' }[fonte];
  if (!consulta) return 'informado pelo operador';
  return demonstracao ? `${consulta} · resposta simulada` : consulta;
}

/** O nome curto de um tipo de documento: a sigla entre parênteses no fim do nome ("CVA"), ou o nome inteiro. */
export const siglaDoTipo = nome => (/\(([^)]+)\)$/.exec(nome) || [null, nome])[1];

/** Os alertas de validade dos próximos dias (até o prazo, e os vencidos): para o resumo de Voos. */
export function vencendo(documentos, hoje, prazo = 30) {
  const limite = somarDias(hoje, prazo);
  return documentos.filter(d => d.validade && d.validade <= limite).sort((a, b) => a.validade.localeCompare(b.validade));
}

// O filtro de situação de Documentos: "Vence em ≤ 60 dias" é tudo o que ainda vale e vence em até 60 dias (inclui os
// de até 30); "Vencido" e "Em dia" são só eles
export const FILTROS_DE_SITUACAO = Object.freeze([
  ['todas', 'Todas as situações'], ['vencido', 'Vencido'], ['ate-30', 'Vence em ≤ 30 dias'], ['ate-60', 'Vence em ≤ 60 dias'],
  ['ate-90', 'Vence em ≤ 90 dias'], ['em-dia', 'Em dia']
]);
const LIMITE_DO_FILTRO = { 'ate-30': 30, 'ate-60': 60, 'ate-90': 90 };

/** Se um documento (a situação de situacaoDoDocumento) passa no filtro de situação. */
export function passaNoFiltro(situacao, filtro) {
  if (filtro === 'todas') return true;
  if (filtro in LIMITE_DO_FILTRO) return situacao.dias !== null && situacao.dias >= 0 && situacao.dias <= LIMITE_DO_FILTRO[filtro];
  return situacao.codigo === filtro;
}

const celulaCsv = valor => {
  const texto = String(valor ?? '');
  return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
};

/**
 * O CSV de Documentos (o Excel em português abre com ";" e o BOM): uma linha por documento, com a validade em
 * DD/MM/AAAA. linhas: [{ grupo, nome, documento, validade, situacao, prazo, fonte }].
 */
export function csvDosDocumentos(linhas) {
  const cabecalho = ['Grupo', 'Nome', 'Documento', 'Validade', 'Situação', 'Prazo', 'Fonte'];
  const corpo = linhas.map(l => [l.grupo, l.nome, l.documento, l.validade ? l.validade.split('-').reverse().join('/') : '', l.situacao, l.prazo, l.fonte]);
  return `\uFEFF${[cabecalho, ...corpo].map(linha => linha.map(celulaCsv).join(';')).join('\r\n')}\r\n`;
}
