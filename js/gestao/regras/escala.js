// A escala da tripulação da gestão de aeronaves: um módulo puro, sobre as regras da Lei do Aeronauta
// (js/gestao/regras/lei-do-aeronauta.js). Os candidatos de uma viagem, em ordem: os aptos primeiro (quem voou menos no
// mês, depois quem já voa a aeronave no mês, depois o nome); depois os outros, cada um com a primeira regra que a escala
// quebraria. "Escalar tripulação" preenche as viagens futuras sem tripulação, da mais cedo para a mais tarde, sempre do
// mesmo jeito: só com pilotos aptos, e uma viagem sem a tripulação inteira fica aberta, com o motivo; a de uma aeronave
// que não pode voar no dia (js/gestao/regras/aeronaves.js) também fica aberta, com o motivo dela. O operador pode
// escalar à mão um piloto fora da regra: a tela pede a confirmação e o motivo (tripulantes.fora_da_regra).
import { LEI, avaliarPiloto, contextoDaLei, duracao, horasDoPiloto, jornadaDaViagem } from './lei-do-aeronauta.js';
import { bloqueiosNoDia, contextoDaFrota } from './aeronaves.js';

const ATIVAS = new Set(['planejado', 'confirmado']);
const ROTULO_DA_REGRA = {
  habilitacao: 'sem a habilitação', validade: 'com documento vencido', ausencia: 'de folga ou ausente',
  sobreposicao: 'em outra viagem', repouso: 'sem o repouso', horas: 'no limite de horas', folgas: 'sem as folgas do mês'
};

export const funcaoDe = (indice) => (indice === 0 ? 'comandante' : 'copiloto');

/** Os pilotos para uma viagem, em ordem, cada um com { piloto, apto, regra, motivo, minutosNoMes, naAeronave }. */
export function candidatos(ctx, viagem) {
  const v = ctx.viagens.get(viagem);
  const { dia } = ctx.jornadas.get(viagem);
  const mes = dia.slice(0, 7);
  const jaNaViagem = new Set((ctx.tripulacaoDa.get(viagem) || []).map(t => t.piloto_id));
  const lista = [...ctx.pilotos.values()].filter(p => p.ativo !== false && !jaNaViagem.has(p.id)).map(p => {
    const avaliacao = avaliarPiloto(ctx, p.id, viagem);
    const doMes = ctx.jornadasDo.get(p.id).filter(j => j.dia.startsWith(mes));
    return {
      piloto: p, ...avaliacao,
      minutosNoMes: horasDoPiloto(ctx, p.id, dia).mes.minutos,
      naAeronave: doMes.filter(j => j.aeronave === v.aeronave_id).length
    };
  });
  const porNome = (a, b) => a.piloto.nome.localeCompare(b.piloto.nome, 'pt-BR');
  const aptos = lista.filter(c => c.apto).sort((a, b) => (a.minutosNoMes - b.minutosNoMes) || (b.naAeronave - a.naAeronave) || porNome(a, b));
  return [...aptos, ...lista.filter(c => !c.apto).sort(porNome)];
}

/** Quantos tripulantes faltam na viagem (a tripulação mínima da aeronave menos os escalados). */
export function faltamNa(ctx, viagem) {
  const v = ctx.viagens.get(viagem);
  return Math.max(0, ctx.aeronaves.get(v.aeronave_id).tripulacao_minima - (ctx.tripulacaoDa.get(viagem) || []).length);
}

/** Por que uma viagem não tem tripulação possível: a jornada da própria viagem, ou a regra de cada piloto, contada. */
export function motivoDaViagemAberta(ctx, viagem, lista = candidatos(ctx, viagem)) {
  const jornada = jornadaDaViagem(ctx, viagem);
  if (!jornada.cabe) {
    const texto = jornada.minutos > LEI.jornada
      ? `A jornada da viagem é de ${duracao(jornada.minutos)} e passa das 11 h (art. 37, I).`
      : `A viagem tem ${duracao(jornada.voo)} de voo e passa das 9h30 por jornada (art. 32, I).`;
    return `${texto} Sugestão: pernoite no destino, ou tripulação composta (esta versão não escala tripulação composta).`;
  }
  const aptos = lista.filter(c => c.apto).length;
  const contagem = {};
  for (const c of lista.filter(x => !x.apto)) contagem[c.regra] = (contagem[c.regra] || 0) + 1;
  const partes = Object.entries(contagem).sort((a, b) => b[1] - a[1]).map(([regra, n]) => `${n} ${ROTULO_DA_REGRA[regra] || regra}`);
  return `${aptos === 1 ? '1 piloto apto' : `${aptos} pilotos aptos`} para ${faltamNa(ctx, viagem)} lugar(es): ${partes.join(', ')}.`;
}

/** As viagens futuras (de hoje em diante, planejadas ou confirmadas) sem a tripulação inteira, da mais cedo à mais tarde. */
function viagensSemTripulacao(ctx) {
  return [...ctx.viagens.values()]
    .filter(v => ATIVAS.has(v.situacao) && ctx.jornadas.has(v.id) && ctx.jornadas.get(v.id).dia >= ctx.hoje && faltamNa(ctx, v.id) > 0)
    .sort((a, b) => ctx.jornadas.get(a.id).inicio - ctx.jornadas.get(b.id).inicio || a.id.localeCompare(b.id));
}

/**
 * "Escalar tripulação": { escalas: [{ viagem, piloto, funcao }], abertas: [{ viagem, motivo }] }. Cada escolha entra nas
 * jornadas do piloto antes da próxima viagem (o repouso e as horas contam com ela). Não muda as linhas: quem grava é a
 * tela, pelo backend.
 */
export function escalarTripulacao(tabelas, referencias, hoje) {
  const ctx = contextoDaLei(tabelas, referencias, hoje);
  const frota = contextoDaFrota(tabelas);
  const escalas = [], abertas = [];
  for (const v of viagensSemTripulacao(ctx)) {
    const bloqueios = bloqueiosNoDia(frota, v.aeronave_id, ctx.jornadas.get(v.id).dia);
    if (bloqueios.length) {
      abertas.push({ viagem: v.id, motivo: `A aeronave não pode voar nesse dia. ${bloqueios.map(b => b.motivo).join(' ')}` });
      continue;
    }
    const lista = candidatos(ctx, v.id);
    const faltam = faltamNa(ctx, v.id);
    const aptos = lista.filter(c => c.apto).slice(0, faltam);
    if (aptos.length < faltam) {
      abertas.push({ viagem: v.id, motivo: motivoDaViagemAberta(ctx, v.id, lista) });
      continue;
    }
    const temComandante = (ctx.tripulacaoDa.get(v.id) || []).some(t => t.funcao === 'comandante');
    aptos.forEach((c, i) => {
      escalas.push({ viagem: v.id, piloto: c.piloto.id, funcao: temComandante ? 'copiloto' : funcaoDe(i) });
      ctx.incluir(c.piloto.id, v.id);
      ctx.tripulacaoDa.set(v.id, [...(ctx.tripulacaoDa.get(v.id) || []), { viagem_id: v.id, piloto_id: c.piloto.id }]);
    });
  }
  return { escalas, abertas };
}
