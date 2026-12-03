// As regras da Lei do Aeronauta (Lei 13.475/2017) para a escala da gestão de aeronaves: um módulo puro, para o modo local
// e para o banco (as linhas das tabelas do esquema gestao). O serviço aéreo privado (art. 5º, V) segue as regras do táxi
// aéreo (art. 5º, § 2º, I). Só a tripulação simples (a mínima de cada aeronave): a composta e a de revezamento ficam
// para depois.
//
// Para cada piloto e viagem: a primeira regra que a escala quebraria, em português, e o que o piloto já usou (as horas
// do mês e do ano, as folgas). O tempo de voo é de calço a calço (art. 30): os calços da viagem feita, o previsto da
// que vem. Os valores que a escola também usa (a apresentação, a liberação, a jornada, o voo por jornada e o repouso de
// 12 h) são os de js/limites.js (test/unit/gestao/lei-do-aeronauta.test.js confere); os padrões da escola não mudam.
import { diaDaSemana, hojeEmSaoPaulo, somarDias } from '../datas.js';

export const LEI = Object.freeze({
  apresentacao: 30,         // a jornada começa 30 min antes da partida (art. 35, § 3º)
  liberacao: 30,            // e termina 30 min depois do corte dos motores (art. 35, § 4º)
  jornada: 11 * 60,         // tripulação simples (art. 37, I)
  vooPorJornada: 9 * 60 + 30, // tripulação simples (art. 32, I)
  folgasNoMes: 8,           // art. 52
  // As horas de voo no mês e no ano, pela propulsão (art. 33, I a IV)
  horas: Object.freeze({
    jato: Object.freeze({ mes: 80, ano: 800, inciso: 'I', nome: 'jato' }),
    turbo_helice: Object.freeze({ mes: 85, ano: 850, inciso: 'II', nome: 'turbo-hélice' }),
    convencional: Object.freeze({ mes: 100, ano: 960, inciso: 'III', nome: 'convencional' }),
    helicoptero: Object.freeze({ mes: 90, ano: 930, inciso: 'IV', nome: 'helicóptero' })
  })
});

/** O repouso depois de uma jornada (art. 48): 12 h depois de até 12 h; 16 h depois de até 15 h; 24 h depois de mais. */
export const repousoDepoisDe = minutosDeJornada => (minutosDeJornada <= 12 * 60 ? 12 * 60 : minutosDeJornada <= 15 * 60 ? 16 * 60 : 24 * 60);

const MINUTO = 6e4;
const LISTA = new Intl.ListFormat('pt-BR', { type: 'conjunction' });
export const duracao = minutos => `${Math.floor(minutos / 60)}h${String(Math.round(minutos % 60)).padStart(2, '0')}`;
export const dataBr = data => `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}`;
const diaMes = data => `${data.slice(8, 10)}/${data.slice(5, 7)}`;
const HORA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const horaEm = ms => HORA.format(new Date(ms));
const ATIVA = v => v.situacao !== 'cancelado';
// Os dias de um mês ('AAAA-MM')
function diasDoMes(mes) {
  const dias = [];
  for (let d = `${mes}-01`; d.slice(0, 7) === mes; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

/**
 * O contexto das regras: as linhas da organização arrumadas para consultar. hoje: a data de hoje em São Paulo.
 * Uma jornada por viagem não cancelada (uma viagem é um dia de ida e volta): { viagem, inicio, fim, voo, dia, propulsao }.
 */
export function contextoDaLei(tabelas, referencias, hoje) {
  const modelos = new Map(referencias.modelos_de_aeronave.map(m => [m.codigo, m]));
  const nomeDaHabilitacao = new Map(referencias.habilitacoes.map(h => [h.codigo, h.nome]));
  const aeronaves = new Map(tabelas.aeronaves.map(a => [a.id, a]));
  const pilotos = new Map(tabelas.pilotos.map(p => [p.id, p]));
  const viagens = new Map(tabelas.viagens.map(v => [v.id, v]));
  const pernasDa = new Map();
  for (const p of tabelas.pernas) pernasDa.set(p.viagem_id, [...(pernasDa.get(p.viagem_id) || []), p]);
  for (const lista of pernasDa.values()) lista.sort((a, b) => a.ordem - b.ordem);

  const exigidasDoModelo = new Map();
  for (const { modelo, habilitacao } of referencias.habilitacoes_exigidas_por_modelo) {
    exigidasDoModelo.set(modelo, [...(exigidasDoModelo.get(modelo) || []), habilitacao]);
  }
  const exigidasDa = new Map([...aeronaves.values()].map(a => [a.id, [...new Set([
    ...(exigidasDoModelo.get(a.modelo) || []),
    ...tabelas.habilitacoes_exigidas_da_aeronave.filter(h => h.aeronave_id === a.id).map(h => h.habilitacao)
  ])]]));
  const habilitacoesDo = new Map();
  for (const h of tabelas.habilitacoes_do_piloto) habilitacoesDo.set(h.piloto_id, new Map([...(habilitacoesDo.get(h.piloto_id) || []), [h.habilitacao, h.validade]]));
  const cmaDo = new Map(tabelas.documentos_do_piloto.filter(d => d.tipo === 'cma').map(d => [d.piloto_id, d.validade]));
  const ausenciasDo = new Map();
  for (const a of tabelas.ausencias_do_piloto) ausenciasDo.set(a.piloto_id, [...(ausenciasDo.get(a.piloto_id) || []), a]);

  // A jornada de uma viagem: da apresentação à liberação; o voo de calço a calço quando houver
  const jornadas = new Map();
  for (const v of viagens.values()) {
    const pernas = pernasDa.get(v.id) || [];
    if (!pernas.length) continue;
    const partida = Date.parse(pernas[0].calco_saida || pernas[0].partida_prevista);
    const chegada = Date.parse(pernas.at(-1).calco_chegada || pernas.at(-1).chegada_prevista);
    const voo = pernas.reduce((s, p) => s + (Date.parse(p.calco_chegada || p.chegada_prevista) - Date.parse(p.calco_saida || p.partida_prevista)) / MINUTO, 0);
    const aeronave = aeronaves.get(v.aeronave_id);
    jornadas.set(v.id, {
      viagem: v.id, aeronave: v.aeronave_id, inicio: partida - LEI.apresentacao * MINUTO, fim: chegada + LEI.liberacao * MINUTO, voo,
      dia: hojeEmSaoPaulo(new Date(partida)), propulsao: modelos.get(aeronave.modelo).propulsao
    });
  }

  // As jornadas de cada piloto (das viagens não canceladas em que está), em ordem
  const jornadasDo = new Map([...pilotos.keys()].map(id => [id, []]));
  const tripulacaoDa = new Map();
  for (const t of tabelas.tripulantes) {
    tripulacaoDa.set(t.viagem_id, [...(tripulacaoDa.get(t.viagem_id) || []), t]);
    const v = viagens.get(t.viagem_id);
    if (v && ATIVA(v) && jornadas.has(v.id) && jornadasDo.has(t.piloto_id)) jornadasDo.get(t.piloto_id).push(jornadas.get(v.id));
  }
  for (const lista of jornadasDo.values()) lista.sort((a, b) => a.inicio - b.inicio);

  return {
    hoje, aeronaves, pilotos, viagens, pernasDa, jornadas, jornadasDo, tripulacaoDa, exigidasDa, habilitacoesDo, cmaDo,
    ausenciasDo, nomeDaHabilitacao, modelos,
    /** Inclui a jornada de uma viagem nas do piloto (a escala automática, uma escolha depois da outra). */
    incluir(piloto, viagem) {
      const lista = this.jornadasDo.get(piloto);
      lista.push(this.jornadas.get(viagem));
      lista.sort((a, b) => a.inicio - b.inicio);
    }
  };
}

const propulsaoDa = (ctx, aeronave) => ctx.modelos.get(ctx.aeronaves.get(aeronave).modelo).propulsao;

// O limite de horas que vale para um conjunto de propulsões: o menor (art. 33, § 1º)
function limiteDas(propulsoes, periodo) {
  const limites = [...propulsoes].map(p => LEI.horas[p]).sort((a, b) => a[periodo] - b[periodo]);
  return limites[0];
}

function textoDoLimite(propulsoes, periodo) {
  const limite = limiteDas(propulsoes, periodo);
  const ordem = Object.keys(LEI.horas);
  const nomes = LISTA.format([...propulsoes].sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b)).map(p => LEI.horas[p].nome));
  const valor = `${limite[periodo]} h no ${periodo === 'mes' ? 'mês' : 'ano'}`;
  return propulsoes.size > 1
    ? { valor, regra: `voou ${nomes}: vale o limite menor, art. 33, § 1º` }
    : { valor, regra: `${limite.nome}, art. 33, ${limite.inciso}` };
}

/** O que o piloto voou no mês e no ano da data (minutos, as propulsões) e os limites que valem, com a regra. */
export function horasDoPiloto(ctx, piloto, data, extra = null) {
  const jornadas = [...ctx.jornadasDo.get(piloto), ...(extra ? [extra] : [])];
  const resumo = periodo => {
    const chave = periodo === 'mes' ? data.slice(0, 7) : data.slice(0, 4);
    const doPeriodo = jornadas.filter(j => j.dia.startsWith(chave));
    const propulsoes = new Set(doPeriodo.map(j => j.propulsao));
    const minutos = doPeriodo.reduce((s, j) => s + j.voo, 0);
    if (!propulsoes.size) return { minutos, propulsoes, limite: null, texto: null };
    const limite = limiteDas(propulsoes, periodo)[periodo];
    return { minutos, propulsoes, limite, texto: textoDoLimite(propulsoes, periodo) };
  };
  return { mes: resumo('mes'), ano: resumo('ano') };
}

/** As folgas possíveis do mês: os dias sem jornada (as folgas marcadas e os dias livres) e os sábados e domingos livres. */
export function folgasDoMes(ctx, piloto, mes, extra = null) {
  const comJornada = new Set([...ctx.jornadasDo.get(piloto), ...(extra ? [extra] : [])].map(j => j.dia));
  const dias = diasDoMes(mes);
  const livres = dias.filter(d => !comJornada.has(d));
  const marcadas = (ctx.ausenciasDo.get(piloto) || []).filter(a => a.motivo === 'folga')
    .reduce((n, a) => n + dias.filter(d => a.de <= d && d <= a.ate).length, 0);
  const fimDeSemana = dias.filter(d => diaDaSemana(d) === 6 && dias.includes(somarDias(d, 1)) && !comJornada.has(d) && !comJornada.has(somarDias(d, 1)));
  return { livres: livres.length, marcadas, fimDeSemana, precisa: LEI.folgasNoMes };
}

/**
 * A primeira regra que escalar o piloto na viagem quebraria, na ordem: a jornada e o voo da própria viagem (valem para
 * todos), a habilitação, a validade (o CMA e as habilitações), a ausência (folga, férias), outra viagem no mesmo dia, o
 * repouso antes e depois, as horas do mês e do ano, as folgas do mês. { apto, regra, motivo }; apto: motivo null.
 */
export function avaliarPiloto(ctx, piloto, viagem) {
  const jornada = ctx.jornadas.get(viagem);
  const v = ctx.viagens.get(viagem);
  const recusa = (regra, motivo) => ({ apto: false, regra, motivo });
  const { dia } = jornada;

  // A viagem que não cabe numa jornada de tripulação simples não cabe para ninguém: vem antes do piloto
  const minutosDeJornada = (jornada.fim - jornada.inicio) / MINUTO;
  if (minutosDeJornada > LEI.jornada) return recusa('jornada', `A jornada da viagem é de ${duracao(minutosDeJornada)} e passa das 11 h (art. 37, I).`);
  if (jornada.voo > LEI.vooPorJornada) return recusa('jornada', `A viagem tem ${duracao(jornada.voo)} de voo e passa das 9h30 por jornada (art. 32, I).`);

  const habilitacoes = ctx.habilitacoesDo.get(piloto) || new Map();
  for (const h of ctx.exigidasDa.get(v.aeronave_id)) {
    if (!habilitacoes.has(h)) return recusa('habilitacao', `Sem a habilitação ${ctx.nomeDaHabilitacao.get(h) || h}.`);
  }
  const cma = ctx.cmaDo.get(piloto);
  if (!cma) return recusa('validade', 'Sem CMA informado.');
  if (cma < dia) {
    return recusa('validade', cma < ctx.hoje ? `CMA vencido desde ${dataBr(cma)}.` : `CMA vence em ${dataBr(cma)}, antes da viagem de ${dataBr(dia)}.`);
  }
  for (const h of ctx.exigidasDa.get(v.aeronave_id)) {
    const validade = habilitacoes.get(h);
    if (validade && validade < dia) return recusa('validade', `${ctx.nomeDaHabilitacao.get(h) || h} vence em ${dataBr(validade)}, antes da viagem.`);
  }

  const ausencia = (ctx.ausenciasDo.get(piloto) || []).find(a => a.de <= dia && dia <= a.ate);
  if (ausencia) {
    const ate = ausencia.de === ausencia.ate ? '' : ` até ${diaMes(ausencia.ate)}`;
    const texto = { folga: `De folga em ${diaMes(dia)}${ate}.`, ferias: `De férias${ate || ` em ${diaMes(dia)}`}.` }[ausencia.motivo]
      || `Indisponível em ${diaMes(dia)}${ate}.`;
    return recusa('ausencia', texto);
  }

  const outras = ctx.jornadasDo.get(piloto).filter(j => j.viagem !== viagem);
  const junto = outras.find(j => j.dia === dia || (j.inicio < jornada.fim && jornada.inicio < j.fim));
  if (junto) {
    return recusa('sobreposicao', `Já está na viagem do ${ctx.aeronaves.get(junto.aeronave).matricula} em ${diaMes(junto.dia)} (${horaEm(junto.inicio + LEI.apresentacao * MINUTO)}–${horaEm(junto.fim - LEI.liberacao * MINUTO)}).`);
  }

  const antes = outras.filter(j => j.fim <= jornada.inicio).at(-1);
  if (antes) {
    const pede = repousoDepoisDe((antes.fim - antes.inicio) / MINUTO);
    const teve = (jornada.inicio - antes.fim) / MINUTO;
    if (teve < pede) {
      return recusa('repouso', `Repouso de ${duracao(teve)} desde a liberação às ${horaEm(antes.fim)} de ${diaMes(antes.dia)}; a lei pede ${pede / 60} h (art. 48).`);
    }
  }
  const depois = outras.find(j => j.inicio >= jornada.fim);
  if (depois) {
    const pede = repousoDepoisDe(minutosDeJornada);
    const teria = (depois.inicio - jornada.fim) / MINUTO;
    if (teria < pede) {
      return recusa('repouso', `Ficaria com ${duracao(teria)} de repouso antes da viagem de ${diaMes(depois.dia)}; a lei pede ${pede / 60} h (art. 48).`);
    }
  }

  const horas = horasDoPiloto(ctx, piloto, dia, { ...jornada, propulsao: propulsaoDa(ctx, v.aeronave_id) });
  for (const periodo of ['mes', 'ano']) {
    const h = horas[periodo];
    if (h.minutos > h.limite * 60) return recusa('horas', `Ultrapassaria ${h.texto.valor} (${h.texto.regra}).`);
  }

  const mes = dia.slice(0, 7);
  const folgas = folgasDoMes(ctx, piloto, mes, jornada);
  if (folgas.livres < LEI.folgasNoMes) {
    return recusa('folgas', `Ficaria com ${folgas.livres} dias sem jornada em ${mes.slice(5)}/${mes.slice(0, 4)}; a lei pede ${LEI.folgasNoMes} folgas no mês (art. 52).`);
  }
  if (!folgas.fimDeSemana.length) return recusa('folgas', 'Perderia o último sábado e domingo de folga possível do mês (art. 52).');
  return { apto: true, regra: null, motivo: null };
}

/** A jornada e o voo de uma viagem (minutos), e se ela cabe numa tripulação simples. */
export function jornadaDaViagem(ctx, viagem) {
  const j = ctx.jornadas.get(viagem);
  const minutos = (j.fim - j.inicio) / MINUTO;
  return { inicio: j.inicio, fim: j.fim, minutos, voo: j.voo, cabe: minutos <= LEI.jornada && j.voo <= LEI.vooPorJornada };
}
