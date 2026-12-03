// O gerador da demonstração da gestão de aeronaves: uma função pura de hoje (AAAA-MM-DD), que devolve as linhas de cada
// tabela do esquema gestao, no formato delas (as colunas que o banco tem, sem as que ele preenche sozinho). O modo local
// serve estas linhas; scripts/semear-gestao-previa.mjs as grava na prévia. Nada de Math.random nem Date.now: a mesma
// data dá as mesmas linhas, e as viagens de cada dia saem de um sorteio daquele dia.
//
// O período: os três meses inteiros antes do mês de hoje, o mês até hoje e os 14 dias seguintes. As viagens saem de SBVT
// e voltam no mesmo dia. A tripulação de cada uma é escolhida com folga: um piloto voa uma viagem por dia, com a jornada
// longe das 11 h (Lei 13.475/2017, art. 37, I), ao menos 12 h de repouso desde a viagem anterior (art. 48), habilitado,
// com o CMA em dia e fora das folgas dele (as folgas ficam em ausencias_do_piloto). O passado gerado nunca fere as regras
// que o app confere.
import { AERODROMOS, HABILITACOES_EXIGIDAS_POR_MODELO, MODELOS } from '../referencias.js';
import { diaDaSemana, instante, minutosEntre, primeiroDoMes, somarDias, somarMeses } from '../datas.js';
import { sorteador, uuidDe } from './aleatorio.js';
import { PILOTOS_DOS_CENARIOS, cenariosDaDemonstracao } from './cenarios.js';
import {
  ALCANCE_DO_PISTAO, BASE, COMISSARIA_POR_VIAGEM, CUSTOS_DO_MES, DESEMPENHO, DESTINOS, FORNECEDORES, FROTA,
  MINUTOS_ALEM_DO_CRUZEIRO, ORGANIZACAO_DA_DEMONSTRACAO, PILOTOS, PRECO_DO_LITRO, PROPRIETARIOS, TARIFAS_POR_PERNA
} from './parametros.js';

/** As tabelas na ordem em que se gravam (cada uma depois das que ela referencia). */
export const ORDEM_DAS_TABELAS = Object.freeze([
  'organizacoes', 'proprietarios', 'aeronaves', 'cotas', 'consultas_rab', 'pilotos', 'habilitacoes_do_piloto',
  'habilitacoes_exigidas_da_aeronave', 'ausencias_do_piloto', 'documentos_da_aeronave', 'documentos_do_piloto',
  'fornecedores', 'servicos_do_fornecedor', 'certificacoes_do_fornecedor', 'viagens', 'pernas', 'tripulantes',
  'indisponibilidades_da_aeronave', 'cotacoes', 'propostas', 'ordens_de_servico', 'avaliacoes', 'proximas_inspecoes',
  'orcamentos', 'lancamentos'
]);

// A jornada (da apresentação, 30 min antes da primeira partida, à liberação, 30 min depois da última chegada: art. 35,
// §§ 3º e 4º) e o repouso que o gerador respeita, com margem
const APRESENTACAO = 30;
const LIBERACAO = 30;
const JORNADA_MAXIMA_GERADA = 10 * 60;
const REPOUSO_MINIMO = 12 * 60;
const HORAS_NO_MES_GERADAS = 55 * 60;

const ORG = ORGANIZACAO_DA_DEMONSTRACAO.id;
const id = nome => uuidDe(`gestao-demonstracao:${nome}`);
const centavos = valor => Math.round(valor * 100) / 100;
const arredondar5 = minutos => Math.round(minutos / 5) * 5;

const POSICAO = new Map(AERODROMOS.map(a => [a.icao, a]));
const PROPULSAO = new Map(MODELOS.map(m => [m.codigo, m.propulsao]));
const EXIGIDAS = HABILITACOES_EXIGIDAS_POR_MODELO.reduce((mapa, { modelo, habilitacao }) =>
  mapa.set(modelo, [...(mapa.get(modelo) || []), habilitacao]), new Map());

/** A distância entre dois aeródromos, em milhas náuticas (o grande círculo). */
function milhas(de, para) {
  const a = POSICAO.get(de), b = POSICAO.get(para);
  const rad = g => (g * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2
    + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 3440.065 * 2 * Math.asin(Math.sqrt(h));
}

/** Os minutos de calço a calço de uma perna, pela distância e pela velocidade de cruzeiro do modelo. */
const minutosDaPerna = (modelo, de, para) =>
  arredondar5((milhas(de, para) / DESEMPENHO[modelo].cruzeiro) * 60 + MINUTOS_ALEM_DO_CRUZEIRO);

// As folgas de cada piloto: dois dias úteis por semana e o fim de semana inteiro (sábado e domingo) semana sim, semana
// não: ao menos 8 folgas no mês, com sábado e domingo seguidos (art. 52), e nunca mais de 6 dias seguidos sem folga. Os
// cenários (js/gestao/gerador/cenarios.js) tiram a folga de alguns dias, do mês de hoje em diante
const semanaDe = data => Math.floor((Date.parse(`${data}T12:00:00Z`) / 864e5 + 3) / 7);
function deFolga(indice, data) {
  const dia = diaDaSemana(data);
  if (dia === 0 || dia === 6) return (semanaDe(somarDias(data, dia === 0 ? -1 : 0)) + indice) % 2 === 0;
  return dia === (indice % 5) + 1 || dia === ((indice + 2) % 5) + 1;
}

// As folgas como linhas de ausência: os dias seguidos de folga numa linha só
function folgasDoPiloto(folga, piloto, inicio, fim) {
  const linhas = [];
  let aberta = null;
  for (let data = inicio; data <= fim; data = somarDias(data, 1)) {
    if (folga(piloto, data)) {
      if (aberta && aberta.ate === somarDias(data, -1)) aberta.ate = data;
      else linhas.push(aberta = { id: id(`folga:${piloto.id}:${data}`), organizacao_id: ORG, piloto_id: piloto.id, de: data, ate: data, motivo: 'folga' });
    }
  }
  return linhas;
}

function pesado(sorteio, pares) {
  const total = pares.reduce((soma, [, peso]) => soma + peso, 0);
  let alvo = sorteio.numero() * total;
  for (const [valor, peso] of pares) if ((alvo -= peso) < 0) return valor;
  return pares[pares.length - 1][0];
}

// A viagem de uma aeronave num dia: ida e volta a um destino (às vezes com uma escala), saindo de manhã, com a espera no
// destino; a jornada fica longe do limite
function desenharViagem(sorteio, aeronave) {
  const pistao = PROPULSAO.get(aeronave.modelo) === 'convencional';
  const destinos = DESTINOS.filter(([icao]) => !pistao || milhas(BASE, icao) <= ALCANCE_DO_PISTAO);
  const destino = pesado(sorteio, destinos);
  const escala = !pistao && sorteio.chance(0.12)
    ? pesado(sorteio, destinos.filter(([icao]) => icao !== destino)) : null;
  const rota = escala ? [BASE, destino, escala, BASE] : [BASE, destino, BASE];
  let minuto = 6 * 60 + 30 + sorteio.inteiro(0, 16) * 15;
  let espera = sorteio.inteiro(4, 12) * 30;
  const pernas = [];
  for (let i = 0; i < rota.length - 1; i++) {
    const duracao = minutosDaPerna(aeronave.modelo, rota[i], rota[i + 1]);
    pernas.push({ origem: rota[i], destino: rota[i + 1], partida: minuto, chegada: minuto + duracao });
    minuto += duracao + (i === rota.length - 2 ? 0 : i === 0 ? espera : 60);
  }
  // A jornada passa do que o gerador aceita: menos espera no destino
  const jornada = () => pernas[pernas.length - 1].chegada + LIBERACAO - (pernas[0].partida - APRESENTACAO);
  while (jornada() > JORNADA_MAXIMA_GERADA && espera > 30) {
    espera -= 30;
    for (const perna of pernas.slice(1)) { perna.partida -= 30; perna.chegada -= 30; }
  }
  return jornada() <= JORNADA_MAXIMA_GERADA ? pernas : null;
}

export function gerarDemonstracao(hoje) {
  const inicio = somarMeses(primeiroDoMes(hoje), -3);
  const fim = somarDias(hoje, 14);
  const consultadoEm = instante(hoje, 7 * 60 + 12);
  const tabelas = Object.fromEntries(ORDEM_DAS_TABELAS.map(t => [t, []]));
  const fixo = sorteador('gestao-demonstracao');
  const cenarios = cenariosDaDemonstracao(hoje);
  const trabalha = new Set(cenarios.trabalha.flatMap(([data, nomes]) => nomes.map(nome => `${nome}:${data}`)));

  tabelas.organizacoes.push({ id: ORG, nome: ORGANIZACAO_DA_DEMONSTRACAO.nome, demonstracao: true });

  const proprietario = new Map(PROPRIETARIOS.map(p => [p.chave, { id: id(`proprietario:${p.chave}`), organizacao_id: ORG, nome: p.nome }]));
  tabelas.proprietarios.push(...proprietario.values());

  // A frota, as cotas (desde o começo do período) e a consulta ao RAB (a resposta simulada)
  const aeronaves = FROTA.map(a => ({
    id: id(`aeronave:${a.matricula}`), organizacao_id: ORG, matricula: a.matricula, modelo: a.modelo, ano_de_fabricacao: a.ano,
    tripulacao_minima: a.tripulacao_minima, base: BASE, ativa: true
  }));
  tabelas.aeronaves.push(...aeronaves);
  FROTA.forEach((a, i) => {
    for (const [chave, percentual] of a.donos) {
      tabelas.cotas.push({ id: id(`cota:${a.matricula}:${chave}`), organizacao_id: ORG, aeronave_id: aeronaves[i].id,
        proprietario_id: proprietario.get(chave).id, percentual, vale_de: '2024-01-01', vale_ate: null });
    }
    const modelo = MODELOS.find(m => m.codigo === a.modelo);
    tabelas.consultas_rab.push({ aeronave_id: aeronaves[i].id, organizacao_id: ORG, fabricante: modelo.fabricante.toUpperCase(),
      modelo: modelo.modelo.toUpperCase(), numero_de_serie: a.serie, tipo_icao: modelo.designador_icao, situacao_codigo: 'N',
      ca_tipo: 'CA PADRAO', configurada_para: 'RBAC 91', tipo_operador: 'PRIVADO', dados_abertos_de: somarDias(hoje, -1),
      consultado_em: consultadoEm });
  });

  // Os documentos das aeronaves: o CA e o CVA como o RAB (simulado) dá; o seguro e a licença de estação, informados
  aeronaves.forEach(a => {
    const doc = (tipo, validade, fonte, numero = null) => tabelas.documentos_da_aeronave.push({
      id: id(`doc-aeronave:${a.matricula}:${tipo}`), organizacao_id: ORG, aeronave_id: a.id, tipo, numero,
      emissao: validade ? somarDias(validade, -365) : null, validade, fonte, consultado_em: fonte === 'rab' ? consultadoEm : null });
    doc('ca', somarDias(hoje, fixo.inteiro(240, 900)), 'rab');
    const cva = somarDias(hoje, fixo.inteiro(40, 330));
    doc('cva', a.matricula === cenarios.cva.matricula ? cenarios.cva.validade : cva, 'rab');
    doc('seguro_reta', somarDias(hoje, fixo.inteiro(30, 330)), 'operador');
    doc('licenca_de_estacao', null, 'operador');
  });

  // Os pilotos, as habilitações (informadas pelo operador), os documentos e as folgas
  const pilotos = PILOTOS.map(p => ({ id: id(`piloto:${p.nome}`), organizacao_id: ORG, nome: p.nome, nome_curto: p.curto, base: BASE, ativo: true }));
  tabelas.pilotos.push(...pilotos);
  const indiceDo = new Map(pilotos.map((p, i) => [p.id, i]));
  const porNome = new Map(pilotos.map(p => [p.nome, p]));
  const folga = (piloto, data) => !trabalha.has(`${piloto.nome}:${data}`) && deFolga(indiceDo.get(piloto.id), data);
  const validadeDa = new Map();
  PILOTOS.forEach((p, i) => {
    const piloto = pilotos[i];
    for (const habilitacao of p.habilitacoes) {
      const validade = somarDias(hoje, fixo.inteiro(45, 400));
      validadeDa.set(`${piloto.id}:${habilitacao}`, validade);
      tabelas.habilitacoes_do_piloto.push({ organizacao_id: ORG, piloto_id: piloto.id, habilitacao, validade, fonte: 'operador', consultado_em: null });
    }
    const sorteado = somarDias(hoje, fixo.inteiro(60, 330));
    const cma = cenarios.cma.get(p.nome) || sorteado;
    validadeDa.set(`${piloto.id}:cma`, cma);
    const doc = (tipo, validade, extra = {}) => tabelas.documentos_do_piloto.push({
      id: id(`doc-piloto:${piloto.id}:${tipo}`), organizacao_id: ORG, piloto_id: piloto.id, tipo, numero: null, classe: null,
      emissao: validade ? somarDias(validade, -365) : null, validade, fonte: 'operador', consultado_em: null, ...extra });
    doc('cma', cma, { classe: 1 });
    doc('licenca', null);
    if (i % 3 !== 2) doc('passaporte', somarDias(hoje, fixo.inteiro(400, 2800)), { emissao: null });
    tabelas.ausencias_do_piloto.push(...folgasDoPiloto(folga, piloto, inicio, fim));
  });
  // Férias no passado, para dois pilotos (duas semanas)
  for (const [i, dias] of [[7, 40], [12, 75]]) {
    const de = somarDias(hoje, -dias);
    if (de >= inicio) {
      tabelas.ausencias_do_piloto.push({ id: id(`ferias:${pilotos[i].id}:${de}`), organizacao_id: ORG, piloto_id: pilotos[i].id,
        de, ate: somarDias(de, 13), motivo: 'ferias' });
    }
  }
  const ausente = (piloto, data) => tabelas.ausencias_do_piloto.some(a => a.piloto_id === piloto.id && a.de <= data && data <= a.ate);

  // Os fornecedores, os serviços, as certificações (RBAC 145, números fictícios) e as avaliações
  const fornecedor = new Map(FORNECEDORES.map(f => [f.chave, { id: id(`fornecedor:${f.chave}`), organizacao_id: ORG, nome: f.nome, base: BASE }]));
  tabelas.fornecedores.push(...fornecedor.values());
  FORNECEDORES.forEach(f => {
    const fid = fornecedor.get(f.chave).id;
    for (const servico of f.servicos) tabelas.servicos_do_fornecedor.push({ organizacao_id: ORG, fornecedor_id: fid, servico });
    if (f.rbac145) {
      tabelas.certificacoes_do_fornecedor.push({ id: id(`certificacao:${f.chave}`), organizacao_id: ORG, fornecedor_id: fid, tipo: 'rbac_145',
        descricao: 'Organização de manutenção (fictícia)', numero: `COM-${f.chave.toUpperCase()}-0001`, validade: somarDias(hoje, fixo.inteiro(200, 700)) });
    }
  });

  // A manutenção programada do passado: uma ordem de serviço concluída por aeronave, de 1 a 2 dias, que bloqueia os dias
  const bloqueado = new Set();
  aeronaves.forEach((a, i) => {
    const de = somarDias(inicio, 8 + i * 7);
    const ate = somarDias(de, i % 2);
    const oficina = i % 3 === 0 ? 'charlie' : 'alfa';
    const valor = 9000 + fixo.inteiro(0, 40) * 500;
    const os = { id: id(`os:${a.matricula}:${de}`), organizacao_id: ORG, fornecedor_id: fornecedor.get(oficina).id, aeronave_id: a.id,
      proposta_id: null, descricao: 'Inspeção programada', de, ate, situacao: 'concluida', valor_previsto: valor };
    tabelas.ordens_de_servico.push(os);
    for (let d = de; d <= ate; d = somarDias(d, 1)) bloqueado.add(`${a.id}:${d}`);
    tabelas.lancamentos.push(lancamento(a, 'manutencao', ate, `Inspeção programada (${a.matricula})`, valor * (0.95 + fixo.numero() * 0.1),
      somarDias(ate, 20), hoje, { fornecedor_id: os.fornecedor_id, ordem_de_servico_id: os.id }));
    tabelas.avaliacoes.push({ id: id(`avaliacao:${os.id}`), organizacao_id: ORG, fornecedor_id: os.fornecedor_id, ordem_de_servico_id: os.id,
      prazo: fixo.inteiro(3, 5), qualidade: fixo.inteiro(4, 5), comunicacao: fixo.inteiro(3, 5), avaliada_em: somarDias(ate, 2) });
    tabelas.proximas_inspecoes.push({ id: id(`inspecao:${a.matricula}`), organizacao_id: ORG, aeronave_id: a.id, fornecedor_id: fornecedor.get(oficina).id,
      descricao: i % 2 ? 'Inspeção de 100 horas' : 'Inspeção de fase', data_limite: somarDias(hoje, fixo.inteiro(25, 200)),
      horas_restantes: fixo.inteiro(40, 300) / 2, informada_em: somarDias(hoje, -fixo.inteiro(5, 40)) });
  });

  // 8: a ordem de serviço aberta, de ontem a amanhã; os dias ficam bloqueados para as viagens sorteadas
  {
    const m = cenarios.manutencao;
    const a = aeronaves.find(x => x.matricula === m.matricula);
    // A cotação dela: três propostas, e a escolhida vira a ordem de serviço
    const cotacao = { id: id(`cotacao:${a.matricula}:${m.pedidaEm}`), organizacao_id: ORG, aeronave_id: a.id, servico: 'manutencao',
      descricao: m.descricao, pedida_em: m.pedidaEm };
    tabelas.cotacoes.push(cotacao);
    const propostas = m.propostas.map(([chave, valor, prazo, escolhida]) => ({ id: id(`proposta:${cotacao.id}:${chave}`), organizacao_id: ORG,
      cotacao_id: cotacao.id, fornecedor_id: fornecedor.get(chave).id, valor, prazo_dias: prazo, escolhida }));
    tabelas.propostas.push(...propostas);
    const os = { id: id(`os:${a.matricula}:${m.de}`), organizacao_id: ORG, fornecedor_id: fornecedor.get(m.fornecedor).id,
      aeronave_id: a.id, proposta_id: propostas.find(p => p.escolhida).id, descricao: m.descricao, de: m.de, ate: m.ate, situacao: 'aberta',
      valor_previsto: m.valor };
    tabelas.ordens_de_servico.push(os);
    tabelas.lancamentos.push(lancamento(a, 'manutencao', m.ate, `${m.descricao} (${a.matricula})`, m.valor, somarDias(m.ate, 20), hoje,
      { fornecedor_id: os.fornecedor_id, ordem_de_servico_id: os.id }));
    for (let d = m.de; d <= m.ate; d = somarDias(d, 1)) bloqueado.add(`${a.id}:${d}`);
    // 7: depois do fim do CVA, a aeronave só tem a viagem do cenário (as sorteadas não entram)
    const semCva = aeronaves.find(x => x.matricula === cenarios.cva.matricula);
    for (let d = somarDias(cenarios.cva.validade, 1); d <= somarDias(hoje, 30); d = somarDias(d, 1)) bloqueado.add(`${semCva.id}:${d}`);
  }

  // As viagens, dia a dia, e a tripulação: primeiro as dos cenários, depois as sorteadas. Por piloto: a liberação da última
  // viagem e os minutos voados em cada mês
  const ultimaLiberacao = new Map();
  const minutosNoMes = new Map();
  const viagensDoDia = new Map();
  const guardadosEm = new Map();
  for (const [data, nomes] of [...cenarios.guardados, ...cenarios.viagens.filter(v => v.obrigatorios).map(v => [v.data, v.obrigatorios])]) {
    for (const d of [somarDias(data, -1), data]) guardadosEm.set(d, new Set([...(guardadosEm.get(d) || []), ...nomes]));
  }
  const ultimoDia = cenarios.viagens.reduce((m, v) => (v.data > m ? v.data : m), fim);

  // O que uma viagem custa (R$): o combustível pelo tempo de voo, as tarifas por perna e a comissaria das viagens do
  // proprietário. O orçamento de cada mês é o programa do mês (as viagens marcadas, sem as extras) com 5% de folga
  const custosDaViagem = (aeronave, pernas, minutos, tipo) => {
    const desempenho = DESEMPENHO[aeronave.modelo];
    const propulsao = PROPULSAO.get(aeronave.modelo);
    return {
      combustivel: (minutos / 60) * desempenho.litrosPorHora * PRECO_DO_LITRO[desempenho.combustivel],
      tarifas: pernas * TARIFAS_POR_PERNA[propulsao],
      ...(tipo === 'proprietario' && propulsao !== 'convencional' ? { comissaria: COMISSARIA_POR_VIAGEM } : {})
    };
  };
  const programado = new Map();
  const programar = (aeronave, mes, categoria, valor) => {
    const chave = `${aeronave}:${mes}:${categoria}`;
    programado.set(chave, (programado.get(chave) || 0) + valor);
  };

  function gravarViagem({ data, aeronave, desenho, tipo, dono, cancelada, sorteio, obrigatorios = [], aberta = false, guardados = new Set(), extra = false }) {
    const passado = data < hoje;
    const mes = data.slice(0, 7);
    const viagem = {
      id: id(`viagem:${aeronave.matricula}:${data}`), organizacao_id: ORG, aeronave_id: aeronave.id, proprietario_id: dono, tipo,
      situacao: cancelada ? 'cancelado' : passado ? 'realizado' : data <= somarDias(hoje, 7) ? 'confirmado' : 'planejado',
      motivo_do_cancelamento: cancelada ? pesado(sorteio, [['proprietario', 5], ['meteorologia', 3], ['manutencao', 1]]) : null,
      observacao: extra ? 'Viagem extra, fora do programa do mês.' : null
    };
    const pernas = desenho.map((p, ordem) => {
      const atraso = passado && !cancelada ? sorteio.inteiro(-1, 3) * 5 : 0;
      return {
        id: id(`perna:${viagem.id}:${ordem + 1}`), organizacao_id: ORG, viagem_id: viagem.id, ordem: ordem + 1,
        origem: p.origem, destino: p.destino, partida_prevista: instante(data, p.partida), chegada_prevista: instante(data, p.chegada),
        calco_saida: passado && !cancelada ? instante(data, p.partida + atraso) : null,
        calco_chegada: passado && !cancelada ? instante(data, p.chegada + atraso + sorteio.inteiro(-1, 1) * 5) : null
      };
    });
    const apresentacao = minutosEntre(`${data}T00:00:00-03:00`, pernas[0].partida_prevista) - APRESENTACAO;
    const liberacao = minutosEntre(`${data}T00:00:00-03:00`, pernas[pernas.length - 1].chegada_prevista) + LIBERACAO;
    const voados = pernas.reduce((s, p) => s + minutosEntre(p.partida_prevista, p.chegada_prevista), 0);

    // A tripulação: os habilitados, em dia, fora da folga, sem outra viagem no dia e descansados; os obrigatórios (os dos
    // cenários) primeiro, depois quem voou menos no mês. Sem tripulação possível, a viagem sorteada não acontece
    const doDia = viagensDoDia.get(data) || new Set();
    const instanteDe = minuto => Date.parse(`${data}T00:00:00-03:00`) / 6e4 + minuto;
    const apto = piloto => !folga(piloto, data) && !ausente(piloto, data) && !doDia.has(piloto.id)
      && (EXIGIDAS.get(aeronave.modelo) || []).every(h => (validadeDa.get(`${piloto.id}:${h}`) || '') >= data)
      && validadeDa.get(`${piloto.id}:cma`) >= data
      && instanteDe(apresentacao) - (ultimaLiberacao.get(piloto.id) ?? -Infinity) >= REPOUSO_MINIMO
      && (minutosNoMes.get(`${piloto.id}:${mes}`) || 0) + voados <= HORAS_NO_MES_GERADAS;
    const deles = obrigatorios.map(nome => porNome.get(nome));
    for (const piloto of deles) if (!apto(piloto)) throw new Error(`O cenário da viagem do ${aeronave.matricula} em ${data}: ${piloto.nome} não pode voar.`);
    const ordem = p => ((indiceDo.get(p.id) + data.length * Number(data.slice(8))) % 14);
    const outros = pilotos.filter(p => !deles.includes(p) && !guardados.has(p.nome) && apto(p)
      && !(p.nome === PILOTOS_DOS_CENARIOS.jatoETurbo && PROPULSAO.get(aeronave.modelo) === 'convencional'))
      .sort((a, b) => ((minutosNoMes.get(`${a.id}:${mes}`) || 0) - (minutosNoMes.get(`${b.id}:${mes}`) || 0)) || ordem(a) - ordem(b));
    const tripulacao = [...deles, ...outros].slice(0, aeronave.tripulacao_minima);
    if (!aberta && tripulacao.length < aeronave.tripulacao_minima) {
      if (deles.length) throw new Error(`O cenário da viagem do ${aeronave.matricula} em ${data} ficou sem tripulação.`);
      return;
    }

    tabelas.viagens.push(viagem);
    tabelas.pernas.push(...pernas);
    const custos = custosDaViagem(aeronave, pernas.length, voados, tipo);
    if (!extra) for (const [categoria, valor] of Object.entries(custos)) programar(aeronave.id, primeiroDoMes(data), categoria, valor);
    if (!cancelada && !aberta) {
      tripulacao.forEach((piloto, i) => {
        tabelas.tripulantes.push({ organizacao_id: ORG, viagem_id: viagem.id, piloto_id: piloto.id, funcao: i === 0 ? 'comandante' : 'copiloto',
          escalado_em: instante([somarDias(data, -3), somarDias(hoje, -1)].sort()[0], 10 * 60), fora_da_regra: null });
        doDia.add(piloto.id);
        ultimaLiberacao.set(piloto.id, instanteDe(liberacao));
        minutosNoMes.set(`${piloto.id}:${mes}`, (minutosNoMes.get(`${piloto.id}:${mes}`) || 0) + voados);
      });
      viagensDoDia.set(data, doDia);
    }
    // Os custos de cada viagem feita: o combustível (FBO Bravo), as tarifas e a comissaria (Comissaria Echo)
    if (passado && !cancelada) {
      tabelas.lancamentos.push(lancamento(aeronave, 'combustivel', data, `Combustível ${pernas.map(p => p.origem).join('-')}-${BASE}`,
        custos.combustivel, somarDias(data, 15), hoje, { fornecedor_id: fornecedor.get('bravo').id, viagem_id: viagem.id }));
      tabelas.lancamentos.push(lancamento(aeronave, 'tarifas', data, 'Tarifas aeroportuárias e de navegação', custos.tarifas,
        somarDias(data, 20), hoje, { viagem_id: viagem.id }));
      if (custos.comissaria) {
        tabelas.lancamentos.push(lancamento(aeronave, 'comissaria', data, 'Comissaria de bordo', custos.comissaria, somarDias(data, 10), hoje,
          { fornecedor_id: fornecedor.get('echo').id, viagem_id: viagem.id, pago_pelo_proprietario: sorteio.chance(0.3) }));
      }
    }
  }

  // O desenho de uma viagem plantada: a rota, a partida e as esperas, com o tempo de cada perna pelo modelo
  function desenhoPlantado(aeronave, { rota, partida, esperas }) {
    let minuto = partida;
    return rota.slice(0, -1).map((origem, i) => {
      const chegada = minuto + minutosDaPerna(aeronave.modelo, origem, rota[i + 1]);
      const perna = { origem, destino: rota[i + 1], partida: minuto, chegada };
      minuto = chegada + (esperas[i] || 0);
      return perna;
    });
  }

  const porMatricula = new Map(aeronaves.map(a => [a.matricula, a]));
  let diasLivresDoCenario = 0, extrasDoCenario = 0;
  for (let data = inicio; data <= ultimoDia; data = somarDias(data, 1)) {
    const sorteio = sorteador(`gestao-demonstracao:${data}`);
    const usadas = new Set();
    for (const plantada of cenarios.viagens.filter(v => v.data === data)) {
      const aeronave = porMatricula.get(plantada.matricula);
      usadas.add(aeronave.id);
      const [chave] = FROTA.find(f => f.matricula === aeronave.matricula).donos[0];
      gravarViagem({ data, aeronave, desenho: desenhoPlantado(aeronave, plantada), tipo: 'proprietario', dono: proprietario.get(chave).id,
        cancelada: false, sorteio, obrigatorios: plantada.obrigatorios || [], aberta: Boolean(plantada.aberta), guardados: guardadosEm.get(data) || new Set() });
    }
    if (data > fim) continue;
    for (const aeronave of aeronaves) {
      const sorteada = sorteio.chance(DESEMPENHO[aeronave.modelo].viagensPorDia);
      // 9: no mês passado, a aeronave do cenário tem uma viagem extra a cada dois dias livres (sem viagem sorteada nem
      // bloqueio), até seis
      const livreNoMesDoCenario = !sorteada && aeronave.matricula === cenarios.extras.matricula && primeiroDoMes(data) === cenarios.extras.mes
        && !bloqueado.has(`${aeronave.id}:${data}`) && !usadas.has(aeronave.id);
      if (livreNoMesDoCenario) diasLivresDoCenario++;
      const extra = livreNoMesDoCenario && diasLivresDoCenario % cenarios.extras.aCada === 0 && extrasDoCenario < cenarios.extras.maximo;
      if (extra) extrasDoCenario++;
      if ((!sorteada && !extra) || bloqueado.has(`${aeronave.id}:${data}`) || usadas.has(aeronave.id)) continue;
      const desenho = desenharViagem(sorteio, aeronave);
      if (!desenho) continue;
      const tipo = pesado(sorteio, [['proprietario', 85], ['translado', 9], ['treinamento', 6]]);
      const donos = FROTA.find(f => f.matricula === aeronave.matricula).donos;
      const dono = tipo === 'proprietario' ? proprietario.get(pesado(sorteio, donos)).id : null;
      gravarViagem({ data, aeronave, desenho, tipo, dono, cancelada: !extra && data < hoje && sorteio.chance(0.06), sorteio,
        guardados: guardadosEm.get(data) || new Set(), extra });
    }
  }

  // Os custos fixos de cada mês (os contratos: o orçamento é o próprio valor) e o orçamento de cada categoria, do primeiro
  // mês do período ao mês que vem. As variáveis: nos meses fechados, o programa do mês com 5% de folga; do mês de hoje em
  // diante, a média dos meses fechados. A manutenção: as ordens de serviço que começam no mês, com 8% de folga
  const meses = [];
  for (let mes = inicio; mes <= primeiroDoMes(somarMeses(hoje, 1)); mes = somarMeses(mes, 1)) meses.push(mes);
  const fechados = meses.filter(m => m < primeiroDoMes(hoje));
  const centenas = valor => centavos(Math.round(valor / 100) * 100);
  for (const aeronave of aeronaves) {
    const fixos = CUSTOS_DO_MES[aeronave.modelo];
    for (const mes of meses) {
      const variaveis = Object.fromEntries(['combustivel', 'tarifas', 'comissaria'].map(categoria => {
        const doMes = m => programado.get(`${aeronave.id}:${m}:${categoria}`) || 0;
        const base = mes < primeiroDoMes(hoje) ? doMes(mes) : fechados.reduce((s, m) => s + doMes(m), 0) / Math.max(1, fechados.length);
        return [categoria, base * 1.05];
      }));
      const manutencao = tabelas.ordens_de_servico.filter(o => o.aeronave_id === aeronave.id && o.situacao !== 'cancelada' && primeiroDoMes(o.de) === mes)
        .reduce((s, o) => s + o.valor_previsto, 0) * 1.08;
      for (const [categoria, valor] of Object.entries({ ...fixos, ...variaveis, manutencao })) {
        if (valor <= 0) continue;
        tabelas.orcamentos.push({ id: id(`orcamento:${aeronave.matricula}:${categoria}:${mes}`), organizacao_id: ORG, aeronave_id: aeronave.id,
          categoria, competencia: mes, valor: centenas(valor) });
      }
      if (mes > primeiroDoMes(hoje)) continue;
      const vencimento = somarDias(mes, 9);
      const deQuem = { hangaragem: fornecedor.get('charlie').id, seguro: fornecedor.get('delta').id };
      for (const [categoria, valor] of Object.entries(fixos)) {
        tabelas.lancamentos.push(lancamento(aeronave, categoria, mes, `${{ hangaragem: 'Hangar', seguro: 'Parcela do seguro', tripulacao: 'Tripulação', gestao: 'Taxa de gestão' }[categoria]} de ${mes.slice(5, 7)}/${mes.slice(0, 4)}`,
          valor, vencimento, hoje, { fornecedor_id: deQuem[categoria] || null }));
      }
    }
  }
  // 9: a conta do hangar do mês passado que ninguém pagou (vencida)
  {
    const c = cenarios.contaVencida;
    const a = aeronaves.find(x => x.matricula === c.matricula);
    const conta = tabelas.lancamentos.find(l => l.aeronave_id === a.id && l.categoria === c.categoria && l.competencia === c.mes);
    conta.pago_em = null;
    conta.reembolsado_em = null;
  }
  tabelas.lancamentos.forEach((l, i) => { l.id = id(`lancamento:${i}:${l.aeronave_id}:${l.competencia}:${l.categoria}:${l.descricao}`); });
  return tabelas;
}

// Um custo: a competência é o mês do fato; pago no vencimento (ou antes) quando ele já passou; o proprietário reembolsa
// dez dias depois do pagamento (quando também já passou), a não ser que tenha pago direto
function lancamento(aeronave, categoria, data, descricao, valor, vencimento, hoje, extra = {}) {
  const pago = vencimento < hoje ? somarDias(vencimento, -((descricao.length + Math.round(valor)) % 4)) : null;
  const direto = Boolean(extra.pago_pelo_proprietario);
  const reembolso = pago && !direto && somarDias(pago, 10) < hoje ? somarDias(pago, 10) : null;
  return {
    id: null, organizacao_id: ORG, aeronave_id: aeronave.id, categoria, competencia: primeiroDoMes(data), descricao, valor: centavos(valor),
    vencimento, pago_em: pago, pago_pelo_proprietario: direto, reembolsado_em: reembolso, fornecedor_id: null, ordem_de_servico_id: null,
    viagem_id: null, ...extra
  };
}
