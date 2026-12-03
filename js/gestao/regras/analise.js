// A Análise da gestão de aeronaves, sem DOM: o relatório do proprietário de um mês (as viagens, as rotas e as horas; os
// custos contra o orçado e o custo por hora, na parte dele; os documentos que vencem em 90 dias; as próximas inspeções e
// as ordens de serviço) e os indicadores da frota no mês (as horas, a disponibilidade e os cancelamentos pelo motivo).
// A tela (js/gestao/views/analise.js) e o PDF (js/gestao/pdf.js) desenham o mesmo modelo.
import { hojeEmSaoPaulo, somarDias, somarMeses } from '../datas.js';
import { bloqueiosNoDia, contextoDaFrota } from './aeronaves.js';
import { situacaoDoDocumento } from './documentos.js';
import { dividirPelasCotas, resumoDoMes } from './financas.js';

const MOTIVOS_DO_CANCELAMENTO = Object.freeze({
  proprietario: 'A pedido do proprietário', meteorologia: 'Meteorologia', manutencao: 'Manutenção', tripulacao: 'Tripulação', outro: 'Outro'
});

// O fim do mês (AAAA-MM-01 → o último dia)
const fimDoMes = competencia => somarDias(somarMeses(competencia, 1), -1);
const diaEmSaoPaulo = instante => hojeEmSaoPaulo(new Date(instante));

function pernasPorViagem(pernas) {
  const mapa = new Map();
  for (const p of pernas) mapa.set(p.viagem_id, [...(mapa.get(p.viagem_id) || []), p]);
  for (const lista of mapa.values()) lista.sort((a, b) => a.ordem - b.ordem);
  return mapa;
}

/** As viagens da aeronave no mês (o dia da primeira perna em São Paulo), com a rota e os minutos de calço a calço. */
function viagensNoMes(tabelas, pernasDa, aeronave, competencia) {
  const mes = competencia.slice(0, 7);
  return tabelas.viagens.filter(v => v.aeronave_id === aeronave).map(v => {
    const pernas = pernasDa.get(v.id) || [];
    if (!pernas.length) return null;
    const data = diaEmSaoPaulo(pernas[0].partida_prevista);
    if (data.slice(0, 7) !== mes) return null;
    const minutos = v.situacao === 'realizado'
      ? Math.round(pernas.reduce((s, p) => s + (Date.parse(p.calco_chegada || p.chegada_prevista) - Date.parse(p.calco_saida || p.partida_prevista)) / 6e4, 0))
      : 0;
    return { id: v.id, data, situacao: v.situacao, tipo: v.tipo, motivo: v.motivo_do_cancelamento, rota: [pernas[0].origem, ...pernas.map(p => p.destino)].join('-'), pernas: pernas.length, minutos };
  }).filter(Boolean).sort((a, b) => a.data.localeCompare(b.data));
}

/** As cotas do proprietário que valiam em algum dia do mês: [{ aeronave, percentual }]. */
function cotasNoMes(tabelas, proprietario, competencia) {
  const fim = fimDoMes(competencia);
  return tabelas.cotas.filter(c => c.proprietario_id === proprietario && c.vale_de <= fim && (!c.vale_ate || c.vale_ate >= competencia))
    .map(c => ({ aeronave: c.aeronave_id, percentual: Number(c.percentual) }));
}

/** A parte do proprietário num valor da aeronave (centavos), pela divisão entre todos os cotistas do mês. */
function parteDe(tabelas, proprietario, aeronave, competencia, centavos) {
  const fim = fimDoMes(competencia);
  const cotas = tabelas.cotas.filter(c => c.aeronave_id === aeronave && c.vale_de <= fim && (!c.vale_ate || c.vale_ate >= competencia))
    .map(c => ({ nome: c.proprietario_id, percentual: c.percentual }));
  return (dividirPelasCotas(centavos, cotas).find(p => p.nome === proprietario) || { centavos: 0 }).centavos;
}

/**
 * O relatório de um proprietário num mês (competencia: AAAA-MM-01), com os prazos contados de hoje:
 * { proprietario, competencia, aeronaves: [{ id, matricula, modelo, percentual, viagens (as realizadas), canceladas,
 *   minutos, custos: resumoDoMes, parte: { realizado, orcado } }], totais: { viagens, minutos, realizado, orcado },
 *   documentos: [{ aeronave, matricula, tipo, validade, fonte, situacao }] (os que vencem até hoje + 90 dias, e os vencidos),
 *   inspecoes: [{ matricula, descricao, data_limite, horas_restantes, oficina, informada_em }],
 *   ordens: [{ matricula, descricao, de, ate, situacao, oficina, valor_previsto }] (as abertas e as previstas) }.
 */
export function relatorioDoProprietario(tabelas, referencias, { proprietario, competencia, hoje }) {
  const dono = tabelas.proprietarios.find(p => p.id === proprietario);
  if (!dono) return null;
  const pernasDa = pernasPorViagem(tabelas.pernas);
  const modelos = new Map(referencias.modelos_de_aeronave.map(m => [m.codigo, m.modelo]));
  const fornecedor = id => (tabelas.fornecedores.find(f => f.id === id) || {}).nome || null;
  const tiposDeDocumento = new Map(referencias.tipos_de_documento.map(t => [t.codigo, t.nome]));
  const cotas = cotasNoMes(tabelas, proprietario, competencia);
  const aeronaves = cotas.map(({ aeronave, percentual }) => {
    const a = tabelas.aeronaves.find(x => x.id === aeronave);
    const todas = viagensNoMes(tabelas, pernasDa, aeronave, competencia);
    const custos = resumoDoMes(tabelas, referencias.categorias_de_custo, aeronave, competencia);
    const viagens = todas.filter(v => v.situacao === 'realizado');
    return {
      id: a.id, matricula: a.matricula, modelo: modelos.get(a.modelo) || a.modelo, percentual,
      viagens, canceladas: todas.filter(v => v.situacao === 'cancelado').length,
      minutos: viagens.reduce((s, v) => s + v.minutos, 0),
      custos,
      parte: {
        realizado: parteDe(tabelas, proprietario, aeronave, competencia, custos.realizado),
        orcado: parteDe(tabelas, proprietario, aeronave, competencia, custos.orcado)
      }
    };
  }).sort((x, y) => x.matricula.localeCompare(y.matricula));
  const ids = new Set(aeronaves.map(a => a.id));
  const matricula = id => (aeronaves.find(a => a.id === id) || {}).matricula;
  const limite = somarDias(hoje, 90);
  const documentos = tabelas.documentos_da_aeronave.filter(d => ids.has(d.aeronave_id) && d.validade && d.validade <= limite)
    .map(d => ({ aeronave: d.aeronave_id, matricula: matricula(d.aeronave_id), tipo: tiposDeDocumento.get(d.tipo) || d.tipo, validade: d.validade, fonte: d.fonte, situacao: situacaoDoDocumento(d.validade, hoje) }))
    .sort((x, y) => x.validade.localeCompare(y.validade) || x.matricula.localeCompare(y.matricula));
  const inspecoes = tabelas.proximas_inspecoes.filter(i => ids.has(i.aeronave_id))
    .map(i => ({ matricula: matricula(i.aeronave_id), descricao: i.descricao, data_limite: i.data_limite, horas_restantes: i.horas_restantes === null || i.horas_restantes === undefined ? null : Number(i.horas_restantes), oficina: fornecedor(i.fornecedor_id), informada_em: i.informada_em }))
    .sort((x, y) => (x.data_limite || '9999').localeCompare(y.data_limite || '9999') || x.matricula.localeCompare(y.matricula));
  const ordens = tabelas.ordens_de_servico.filter(o => ids.has(o.aeronave_id) && (o.situacao === 'aberta' || o.situacao === 'prevista'))
    .map(o => ({ matricula: matricula(o.aeronave_id), descricao: o.descricao, de: o.de, ate: o.ate, situacao: o.situacao, oficina: fornecedor(o.fornecedor_id), valor_previsto: o.valor_previsto === null ? null : Number(o.valor_previsto) }))
    .sort((x, y) => x.de.localeCompare(y.de));
  const soma = campo => aeronaves.reduce((s, a) => s + campo(a), 0);
  return {
    proprietario: { id: dono.id, nome: dono.nome }, competencia, hoje, aeronaves,
    totais: { viagens: soma(a => a.viagens.length), minutos: soma(a => a.minutos), realizado: soma(a => a.parte.realizado), orcado: soma(a => a.parte.orcado) },
    documentos, inspecoes, ordens
  };
}

/** As rotas mais voadas num conjunto de viagens: [{ rota, vezes }], da mais voada (empate: a ordem alfabética). */
export function rotasMaisVoadas(viagens, quantas = 3) {
  const vezes = new Map();
  for (const v of viagens) vezes.set(v.rota, (vezes.get(v.rota) || 0) + 1);
  return [...vezes].map(([rota, n]) => ({ rota, vezes: n })).sort((a, b) => b.vezes - a.vezes || a.rota.localeCompare(b.rota)).slice(0, quantas);
}

/**
 * Os indicadores da frota no mês: { aeronaves: [{ id, matricula, modelo, viagens, minutos, canceladas, dias,
 * diasDisponiveis, disponibilidade (0 a 100) }], cancelamentos: [{ motivo, texto, vezes }] (só os que houve, do mais
 * frequente) }. Os dias contam até hoje, num mês em curso. Fora de operação: uma ordem de serviço (prevista, aberta ou
 * concluída), uma indisponibilidade, o CVA ou o CA vencidos, a situação no RAB.
 */
export function indicadoresDaFrota(tabelas, referencias, { competencia, hoje }) {
  const pernasDa = pernasPorViagem(tabelas.pernas);
  const modelos = new Map(referencias.modelos_de_aeronave.map(m => [m.codigo, m.modelo]));
  const frota = contextoDaFrota(tabelas);
  const concluidas = tabelas.ordens_de_servico.filter(o => o.situacao === 'concluida');
  const ultimo = [fimDoMes(competencia), hoje].sort()[0];
  const dias = [];
  for (let d = competencia; d <= ultimo; d = somarDias(d, 1)) dias.push(d);
  const motivos = new Map();
  const aeronaves = [...tabelas.aeronaves].sort((a, b) => a.matricula.localeCompare(b.matricula)).map(a => {
    const todas = viagensNoMes(tabelas, pernasDa, a.id, competencia);
    for (const v of todas.filter(x => x.situacao === 'cancelado')) motivos.set(v.motivo, (motivos.get(v.motivo) || 0) + 1);
    const realizadas = todas.filter(v => v.situacao === 'realizado');
    const fora = d => bloqueiosNoDia(frota, a.id, d).length > 0 || concluidas.some(o => o.aeronave_id === a.id && o.de <= d && d <= o.ate);
    const diasDisponiveis = dias.filter(d => !fora(d)).length;
    return {
      id: a.id, matricula: a.matricula, modelo: modelos.get(a.modelo) || a.modelo,
      viagens: realizadas.length, minutos: realizadas.reduce((s, v) => s + v.minutos, 0), canceladas: todas.filter(v => v.situacao === 'cancelado').length,
      dias: dias.length, diasDisponiveis, disponibilidade: dias.length ? Math.round((diasDisponiveis / dias.length) * 100) : null
    };
  });
  const cancelamentos = [...motivos].map(([motivo, vezes]) => ({ motivo, texto: MOTIVOS_DO_CANCELAMENTO[motivo] || motivo, vezes }))
    .sort((a, b) => b.vezes - a.vezes || a.texto.localeCompare(b.texto));
  return { competencia, aeronaves, cancelamentos };
}
