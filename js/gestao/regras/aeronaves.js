// A disponibilidade de uma aeronave num dia, sem DOM: o que a impede de voar. Uma ordem de serviço aberta ou prevista
// (a oficina tem a aeronave), uma indisponibilidade informada, o CVA ou o CA vencidos antes do dia, e a situação de
// aeronavegabilidade no RAB que não é a normal. Voos marca os dias e as viagens, "Escalar tripulação" não escala uma
// viagem bloqueada, e Aeronaves responde "Pode voar hoje?" com os motivos.
import { dataBr } from './lei-do-aeronauta.js';
import { hojeEmSaoPaulo } from '../datas.js';

// A situação de aeronavegabilidade pelo código do RAB: só os códigos que a integração com a rab-api já mostra (js/rab.js e
// os testes dela). Um código fora da tabela não é tratado como normal: a tela mostra o código e não deixa voar
const SITUACOES_DO_RAB = Object.freeze({
  N: { descricao: 'SITUAÇÃO NORMAL', normal: true },
  S8: { descricao: 'CERTIFICADO DE AERONAVEGABILIDADE (C.A) SUSPENSO', normal: false }
});

/** { codigo, descricao, normal } de um código do RAB. */
export function situacaoNoRab(codigo) {
  const conhecida = SITUACOES_DO_RAB[codigo];
  return conhecida ? { codigo, ...conhecida } : { codigo, descricao: `sem situação publicada (código “${codigo}”)`, normal: false };
}

// O rótulo curto de cada regra (a barra da semana, a linha da lista)
export const ROTULO_DO_BLOQUEIO = Object.freeze({
  manutencao: 'Em manutenção', indisponivel: 'Indisponível', cva: 'CVA vencido', ca: 'CA vencido', rab: 'Situação no RAB'
});

const POR_AERONAVE = (linhas) => {
  const mapa = new Map();
  for (const l of linhas) mapa.set(l.aeronave_id, [...(mapa.get(l.aeronave_id) || []), l]);
  return mapa;
};

/** As linhas da frota arrumadas por aeronave: ordens de serviço, indisponibilidades, documentos (por tipo) e o RAB. */
export function contextoDaFrota(tabelas) {
  const fornecedores = new Map(tabelas.fornecedores.map(f => [f.id, f]));
  const documentos = new Map();
  for (const d of tabelas.documentos_da_aeronave) documentos.set(d.aeronave_id, new Map([...(documentos.get(d.aeronave_id) || []), [d.tipo, d]]));
  return {
    ordens: POR_AERONAVE(tabelas.ordens_de_servico.filter(o => o.situacao === 'aberta' || o.situacao === 'prevista')),
    indisponibilidades: POR_AERONAVE(tabelas.indisponibilidades_da_aeronave),
    documentos,
    rab: new Map(tabelas.consultas_rab.map(r => [r.aeronave_id, r])),
    fornecedores
  };
}

/** O que impede a aeronave de voar no dia (AAAA-MM-DD): [{ regra, motivo }], na ordem; vazio, ela pode. */
export function bloqueiosNoDia(frota, aeronave, data) {
  const bloqueios = [];
  for (const o of frota.ordens.get(aeronave) || []) {
    if (o.de <= data && data <= o.ate) {
      const oficina = (frota.fornecedores.get(o.fornecedor_id) || {}).nome || 'a oficina';
      bloqueios.push({ regra: 'manutencao', motivo: `Em manutenção em ${oficina} de ${dataBr(o.de).slice(0, 5)} a ${dataBr(o.ate).slice(0, 5)} (ordem de serviço ${o.situacao === 'aberta' ? 'aberta' : 'prevista'}: ${o.descricao}).`, ate: o.ate, oficina });
    }
  }
  for (const i of frota.indisponibilidades.get(aeronave) || []) {
    const de = hojeEmSaoPaulo(new Date(i.de)), ate = hojeEmSaoPaulo(new Date(i.ate));
    if (de <= data && data <= ate) bloqueios.push({ regra: 'indisponivel', motivo: `Indisponível: ${i.motivo}.` });
  }
  const docs = frota.documentos.get(aeronave) || new Map();
  for (const [tipo, sigla] of [['cva', 'CVA'], ['ca', 'CA']]) {
    const doc = docs.get(tipo);
    if (!doc) bloqueios.push({ regra: tipo, motivo: `Sem ${sigla} registrado.` });
    else if (doc.validade && doc.validade < data) bloqueios.push({ regra: tipo, motivo: `${sigla} vence em ${dataBr(doc.validade)}, antes de ${dataBr(data)}.`, validade: doc.validade });
  }
  const rab = frota.rab.get(aeronave);
  if (rab) {
    const situacao = situacaoNoRab(rab.situacao_codigo);
    if (!situacao.normal) bloqueios.push({ regra: 'rab', motivo: `Situação de aeronavegabilidade no RAB: ${situacao.descricao}.` });
  }
  return bloqueios;
}

/** "Pode voar hoje?": { pode, motivos }. */
export function podeVoar(frota, aeronave, data) {
  const bloqueios = bloqueiosNoDia(frota, aeronave, data);
  return { pode: bloqueios.length === 0, motivos: bloqueios.map(b => b.motivo), bloqueios };
}

/**
 * A utilização da aeronave no mês da data: as viagens feitas até hoje (as horas de calço a calço) e as que ainda estão
 * marcadas no mês. As canceladas não contam.
 */
export function utilizacaoNoMes(tabelas, aeronave, hoje) {
  const mes = hoje.slice(0, 7);
  const pernasDa = new Map();
  for (const p of tabelas.pernas) pernasDa.set(p.viagem_id, [...(pernasDa.get(p.viagem_id) || []), p]);
  let feitas = 0, minutos = 0, marcadas = 0;
  for (const v of tabelas.viagens) {
    if (v.aeronave_id !== aeronave || v.situacao === 'cancelado') continue;
    const pernas = pernasDa.get(v.id) || [];
    if (!pernas.length || hojeEmSaoPaulo(new Date(pernas[0].partida_prevista)).slice(0, 7) !== mes) continue;
    if (v.situacao === 'realizado') {
      feitas++;
      minutos += pernas.reduce((s, p) => s + (Date.parse(p.calco_chegada || p.chegada_prevista) - Date.parse(p.calco_saida || p.partida_prevista)) / 6e4, 0);
    } else marcadas++;
  }
  return { feitas, minutos, marcadas };
}
