// Os cenários da demonstração, plantados pelo gerador (js/gestao/gerador/gerar.js) em datas contadas a partir de hoje,
// cada um conferido por test/unit/gestao/cenarios.test.js:
//   1. três viagens desta semana sem tripulação, que "Escalar tripulação" preenche
//   2. uma ida e volta no mesmo dia com espera longa: a jornada passa das 11 h (art. 37, I) e ninguém pode ser escalado
//   3. um piloto que pousa tarde na véspera e não teria 12 h de repouso antes da partida cedo (art. 48)
//   4. um piloto cujo CMA vence hoje, antes das viagens sem tripulação
//   5. um piloto que voou jato e turbo-hélice no mês: vale o limite menor, 80 h (art. 33, § 1º)
//   6. um piloto que perderia o último sábado e domingo de folga possível do mês numa viagem de sábado (art. 52)
//   7. uma aeronave com o CVA vencendo em 12 dias e uma viagem marcada depois disso (a viagem fica bloqueada)
//   8. uma aeronave numa ordem de serviço aberta na Oficina Alfa por 3 dias (de ontem a amanhã), que bloqueia esses dias
//   10. a aeronave dos cotistas C1 e C2, dividida em 60/40 (as cotas: js/gestao/gerador/parametros.js)
//   9. uma aeronave acima do orçamento no mês passado, por viagens extras (fora do programa do mês), e uma conta vencida
// E a cotação da ordem de serviço do cenário 8: três propostas, a mais barata de um fornecedor sem RBAC 145.
import { diaDaSemana, primeiroDoMes, somarDias, somarMeses } from '../datas.js';

export const PILOTOS_DOS_CENARIOS = Object.freeze({
  repouso: 'Rafael Monteiro',
  cma: 'Patrícia Lemos',
  jatoETurbo: 'Juliana Prado',
  fimDeSemana: 'Marcos Teixeira'
});

export const AERONAVES_DOS_CENARIOS = Object.freeze({
  cva: 'PS-YAG',
  manutencao: 'PS-YAC',
  orcamento: 'PS-YAA',
  contaVencida: 'PS-YAE'
});

// O primeiro sábado a partir de uma data com o domingo no mesmo mês
function sabadoComDomingo(desde) {
  let d = desde;
  while (diaDaSemana(d) !== 6 || somarDias(d, 1).slice(0, 7) !== d.slice(0, 7)) d = somarDias(d, 1);
  return d;
}

/**
 * As viagens plantadas ({ chave, data, matricula, rota, partida (minuto do dia), esperas (minutos em cada escala),
 * obrigatorios (os nomes que voam nela) ou aberta }), os dias em que um piloto trabalha (sem folga), os pilotos guardados
 * para as viagens sem tripulação (as viagens sorteadas não os usam nem na véspera) e o CMA que vence.
 */
export function cenariosDaDemonstracao(hoje) {
  const amanha = somarDias(hoje, 1);
  const sabado = sabadoComDomingo(somarDias(hoje, 2));
  let segunda = somarDias(hoje, 2);
  while (segunda === sabado || segunda === somarDias(sabado, 1)) segunda = somarDias(segunda, 1);
  const longa = somarDias(hoje, 3);
  const inicioDoMes = primeiroDoMes(hoje);
  // O jato e o turbo-hélice do cenário 5: no começo do mês, ou, no começo do mês, alguns dias depois de hoje
  const [jato, turbo] = Number(hoje.slice(8)) >= 5 ? [inicioDoMes, somarDias(inicioDoMes, 2)] : [somarDias(hoje, 5), somarDias(hoje, 7)];

  const viagens = [
    // 3: o pouso tarde na véspera da primeira viagem sem tripulação
    { chave: 'pouso-tarde', data: hoje, matricula: 'PS-YAB', rota: ['SBVT', 'SBSV', 'SBVT'], partida: 17 * 60, esperas: [75],
      obrigatorios: [PILOTOS_DOS_CENARIOS.repouso, 'Renata Falcão'] },
    // 1: as três sem tripulação (a de sábado é a do cenário 6)
    { chave: 'sem-tripulacao-1', data: amanha, matricula: 'PS-YAA', rota: ['SBVT', 'SBGR', 'SBVT'], partida: 6 * 60 + 30, esperas: [180], aberta: true },
    { chave: 'sem-tripulacao-2', data: segunda, matricula: 'PS-YAF', rota: ['SBVT', 'SBRJ', 'SBVT'], partida: 8 * 60, esperas: [240], aberta: true },
    { chave: 'sem-tripulacao-3', data: sabado, matricula: 'PS-YAD', rota: ['SBVT', 'SBFL', 'SBVT'], partida: 9 * 60, esperas: [180], aberta: true },
    // 2: a ida e volta com a espera longa
    { chave: 'jornada-longa', data: longa, matricula: 'PS-YAE', rota: ['SBVT', 'SBBR', 'SBVT'], partida: 6 * 60, esperas: [9 * 60 + 45], aberta: true },
    // 5: jato e turbo-hélice no mês
    { chave: 'jato-no-mes', data: jato, matricula: 'PS-YAA', rota: ['SBVT', 'SBRJ', 'SBVT'], partida: 8 * 60, esperas: [180],
      obrigatorios: [PILOTOS_DOS_CENARIOS.jatoETurbo] },
    { chave: 'turbo-no-mes', data: turbo, matricula: 'PS-YAF', rota: ['SBVT', 'SBCF', 'SBVT'], partida: 8 * 60, esperas: [150],
      obrigatorios: [PILOTOS_DOS_CENARIOS.jatoETurbo] },
    // 7: a viagem do dia seguinte ao fim do CVA, já com a tripulação (marcada antes de alguém ver a validade)
    { chave: 'depois-do-cva', data: somarDias(hoje, 13), matricula: AERONAVES_DOS_CENARIOS.cva, rota: ['SBVT', 'SBCF', 'SBVT'], partida: 8 * 60 + 30, esperas: [150],
      obrigatorios: ['Felipe Arantes'] }
  ];
  // 6: os outros sábados do mês do sábado da viagem, com o piloto voando o Baron, de um piloto só (o domingo fica sem par)
  const mes = sabado.slice(0, 7);
  for (let d = `${mes}-01`; d.slice(0, 7) === mes; d = somarDias(d, 1)) {
    if (d === sabado || diaDaSemana(d) !== 6 || somarDias(d, 1).slice(0, 7) !== mes) continue;
    viagens.push({ chave: `sabado-${d}`, data: d, matricula: 'PS-YAI', rota: ['SBVT', 'SBCF', 'SBVT'], partida: 8 * 60, esperas: [120],
      obrigatorios: [PILOTOS_DOS_CENARIOS.fimDeSemana] });
  }

  // Os guardados para as viagens sem tripulação: quem pode voá-las (as viagens sorteadas não os usam na véspera nem no dia).
  // Os pilotos dos cenários 3, 4 e 6 ficam de fora das três por uma regra: o repouso e a habilitação (o 3), o CMA (o 4),
  // a habilitação e o fim de semana (o 6)
  const guardados = [
    [amanha, ['Camila Duarte', 'Eduardo Sampaio']],
    [segunda, ['André Siqueira', 'Bruno Carvalhal']],
    [sabado, ['Camila Duarte', 'Diego Quintela']],
    // E os próprios pilotos dos cenários 3 e 6, para a regra de cada um ser a do cenário (e não outra viagem no dia)
    [amanha, [PILOTOS_DOS_CENARIOS.repouso]],
    [sabado, [PILOTOS_DOS_CENARIOS.fimDeSemana]]
  ];
  const trabalha = [
    ...guardados,
    [hoje, [PILOTOS_DOS_CENARIOS.repouso, 'Renata Falcão']],
    ...viagens.filter(v => v.obrigatorios).map(v => [v.data, v.obrigatorios])
  ];
  return {
    viagens,
    guardados,
    trabalha,
    cma: new Map([[PILOTOS_DOS_CENARIOS.cma, hoje]]),
    cva: { matricula: AERONAVES_DOS_CENARIOS.cva, validade: somarDias(hoje, 12) },
    manutencao: { matricula: AERONAVES_DOS_CENARIOS.manutencao, fornecedor: 'alfa', de: somarDias(hoje, -1), ate: somarDias(hoje, 1),
      descricao: 'Troca do para-brisa e inspeção dos freios', valor: 48500,
      // A cotação, pedida 12 dias antes: a escolhida é a da Oficina Alfa
      propostas: [['alfa', 48500, 3, true], ['charlie', 52900, 5, false], ['bravo', 41000, 4, false]], pedidaEm: somarDias(hoje, -12) },
    // 9: as viagens extras do mês passado (fora do programa, então fora do orçamento) e a conta do hangar que não foi paga
    extras: { matricula: AERONAVES_DOS_CENARIOS.orcamento, mes: somarMeses(primeiroDoMes(hoje), -1), aCada: 2, maximo: 6 },
    contaVencida: { matricula: AERONAVES_DOS_CENARIOS.contaVencida, categoria: 'hangaragem', mes: somarMeses(primeiroDoMes(hoje), -1) },
    datas: { amanha, segunda, sabado, longa, jato, turbo, depoisDoCva: somarDias(hoje, 13) }
  };
}
