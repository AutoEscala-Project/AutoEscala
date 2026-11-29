// Planilha da escala no modelo do aeroclube: o Excel que a operadora preenchia à mão para lançar os voos no CAVOK
// (modelos/escala-cavok.xlsx, o arquivo dela sem os dados de 13/11/2026). Cada bloco do modelo tem uma linha por horário
// e, para cada avião, as colunas Aluno e Instrutor; o app preenche as células e devolve o mesmo arquivo, com a
// formatação do modelo. Uma aba por dia, com o nome DD-MM-AAAA.
//
// As linhas de cada bloco são os horários do dia (layoutDoDia):
// - Os horários de decolagem da categoria (Recursos › Horários, como o motor os lê), sem os fechados na data para ela, mais
//   a decolagem da escala de cada voo do bloco (o fixado fora da lista, o Voo Solo das 06:30, o fechamento posto depois):
//   a planilha mostra os horários em que os aviões de fato saem. O atraso nunca cria linha (a planilha é o plano do dia).
// - Os rótulos no formato do modelo: "06:30 às 07:30" na coluna A e, no PA-34, "06:30 ás 07:30" (como o modelo traz). A
//   linha do almoço do modelo vira a das 11:30 (o almoço é de cada INVA e muda: ROTULO_DO_ALMOCO a traz de volta).
// - Com menos horários que linhas, as do fim do bloco ficam vazias (sem rótulo e limpas: a operadora escreve nelas à
//   mão); o bloco sem horário e sem voo diz "FECHADO" na primeira. Se um fechamento da data tirou horários do bloco, a
//   primeira linha vazia diz quais ("FECHADO 12:40–17:30"), para não parecer uma linha livre. Com mais horários, as linhas
//   entram no meio da faixa (inserirLinhas: cópias da linha de cima da última, com a formatação dela), e tudo o que vem
//   abaixo desce.
// - As faixas do modelo: o C152 (linhas 6 a 12); o C172 (19 a 25, a NOTURNO e o lembrete "DECOLAR ATÉ 17:00"), as
//   OBSERVAÇÕES e o PA-34 (19 a 27); os simuladores e o Ground, que dividem os rótulos (a união dos horários dos dois), e
//   o quadro da data. As linhas a mais de uma faixa são as do bloco que mais precisa delas.
// - O PA-34 começa com os horários abertos da lista dele. Na lista padrão (de 30 em 30 min, 21 horários: mais que as
//   linhas do modelo), só os nove do modelo; aí a decolagem que a tabela não tem fica com uma linha vazia da faixa e, sem
//   linha vazia, com a linha mais próxima sem decolagem (como a operadora faz à mão); sem nenhuma, ganha uma linha. A
//   lista editada (Recursos › Horários) vale inteira, e a decolagem fora dela só soma uma linha.
//
// Como a escala cabe no modelo:
// - O voo vai na linha do horário dele; o atrasado, na última linha que começa até o horário novo, com o horário real ao
//   lado do nome. O horário real também aparece quando a duração não é a da linha (1 h; o Ground, 1h30).
// - O voo que ainda está no ar na linha seguinte continua nela ("Ana (cont.)" e o instrutor) quando fica nela pelo menos
//   30 min (ou metade dela, até a outra, se ela for mais curta): a planilha é a visão gráfica do dia, e o nome sem a marca
//   pareceria um segundo voo. O voo das 13:40 que pousa às 14:40 não aparece de novo na linha das 14:30.
// - A linha NOTURNO do C172 é a das 17:30: o Noturno vai nela, e o voo do dia que ainda está no ar às 17:30 também
//   (a linha "DECOLAR ATÉ 17:00" é só o lembrete do horário e fica vazia). O cancelado não entra.
// - O avião indisponível no dia fica com a matrícula em vermelho; o que para para a revisão de 50 horas fica com
//   "REVISÃO" nas linhas de horário depois da parada.
// - A frota é a do cadastro: os aviões do modelo ficam nas colunas deles, e um avião novo ocupa a coluna de um que saiu
//   (primeiro os que voam no dia). O bloco do voo é o do tipo do avião no cadastro. O que não couber (mais aviões que
//   colunas, Ground sem coluna) vai na última linha da planilha.
// - A linha com mais texto do que as 2 linhas que o modelo comporta fica mais alta (o Excel não aumenta sozinho uma
//   linha de altura fixa).
import { GROUND_REG, GROUND_EQ_TYPE } from './config.js';
import { HORARIO_DO_NOTURNO, DE_30_EM_30, horariosDoTipo } from './horarios.js';
import { horarioAberto, fechamentosDoEstado } from './fechamentos.js';
import { hm } from './format.js';
import { FROTA_INICIAL } from './frota.js';
import { intervaloEfetivo } from './status.js';
import { lerZip, montarZip } from './zip.js';

export const MODELO = 'modelos/escala-cavok.xlsx';
// O nome do arquivo baixado (js/planilha-temporaria.js, que o backend do servidor também usa)
export { nomeDaPlanilha } from './planilha-temporaria.js';

const minuto = h => +h.slice(0, 2) * 60 + +h.slice(3);
// Os horários que o modelo traz nos rótulos: os sete da coluna A e os nove do PA-34 (o preenchimento das linhas dele)
const JANELAS_DO_MODELO = ['06:30', '08:20', '10:10', '11:30', '12:40', '14:30', '16:20'].map(minuto);
const PA34_DO_MODELO = ['06:30', '07:30', '08:30', '10:00', '11:00', '12:00', '13:30', '14:30', '16:00'].map(minuto);
// O rótulo da linha das 11:30 na coluna A (null: "11:30 às 12:30", como as outras). Com um texto (o do modelo era
// "ALMOÇO (11:30 - 12:30)"), a linha das 11:30 volta a ter o rótulo do almoço
const ROTULO_DO_ALMOCO = null;
const ALMOCO = minuto('11:30');
// O modelo: as faixas, em linhas do modelo (a primeira linha de horário, a linha copiada para as linhas a mais, que é a de
// cima da última do dia, sem a borda grossa, e a linha antes da qual elas entram, a última do dia, com a borda grossa de
// baixo), e os horários dos rótulos de cada bloco
export const MODELO_DA_PLANILHA = {
  faixas: {
    c152: { primeira: 6, copiar: 11, antesDe: 12 },
    c172: { primeira: 19, copiar: 24, antesDe: 25 },
    simGround: { primeira: 34, copiar: 39, antesDe: 40 }
  },
  horarios: { c152: JANELAS_DO_MODELO, c172: JANELAS_DO_MODELO, pa34: PA34_DO_MODELO, sim: JANELAS_DO_MODELO }
};
const FAIXAS = MODELO_DA_PLANILHA.faixas;
// As linhas de cada faixa no modelo: sete na coluna A; nove no PA-34, que vai até a linha do lembrete
const LINHAS_DO_MODELO = JANELAS_DO_MODELO.length, LINHAS_DO_PA34 = PA34_DO_MODELO.length;
// No máximo 40 linhas de horário por bloco; o horário que passa disso vai na última linha, com o horário real
const LIMITE_DE_LINHAS = 40;
const NOTURNO = 26, DATA = { mes: 31, dia: 34, ano: 39 }, FORA_DO_MODELO = 41;
const MESES = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];

// Os blocos do modelo: as colunas de Aluno (a de Instrutor é a seguinte), a matrícula que o modelo traz em cada uma, a
// linha das matrículas (no modelo) e a faixa das linhas. Os simuladores do modelo são A, (B), C, (D) e E: a coluna de cada
// um é a da letra
export const BLOCOS = [
  {
    id: 'c152', tipos: ['C152'], linhaDaMatricula: 4, faixa: 'c152',
    colunas: ['B', 'D', 'F', 'H', 'J', 'L', 'N', 'P', 'R', 'T', 'V', 'X', 'Z'],
    modelo: ['PP-LJV', 'PR-BTB', 'PR-IGU', 'PR-VOB', 'PR-VOC', 'PR-VOI', 'PR-VOP', 'PR-VOZ', 'PR-VOW', 'PR-TBT', 'PR-THI', 'PR-MLB', 'PR-JPL']
  },
  {
    id: 'c172', tipos: ['C172'], linhaDaMatricula: 17, faixa: 'c172',
    colunas: ['B', 'D', 'F', 'H', 'J', 'L'],
    modelo: ['PP-ABP', 'PP-AJS', 'PR-BUL', 'PR-CPL', 'PR-HAR', 'PR-VOY']
  },
  {
    id: 'pa34', tipos: ['PA-34'], linhaDaMatricula: 17, faixa: 'c172', colunaDosHorarios: 'T',
    colunas: ['V', 'X', 'Z'],
    modelo: ['PT-JOB', 'PT-KIW', 'PR-VOM']
  },
  {
    id: 'sim', tipos: ['Sim. Mono', 'Sim. Multi'], linhaDaMatricula: 32, faixa: 'simGround',
    colunas: ['B', 'D', 'F', 'H', 'J'],
    modelo: ['SIM-MONO-A', 'SIM-MONO-B', 'SIM-MONO-C', 'SIM-MLTE-D', 'SIM-MLTE-E']
  }
];
// Ground School: uma coluna por tema (a de Convalidação, T, o app não usa), nas linhas dos simuladores
export const GROUND = {
  duracao: 90,
  colunas: { 'Ground C152': 'L', 'Ground C172': 'N', 'Ground PA-34': 'P', 'Ground Navegação': 'R' }
};
const proximaColuna = c => {
  const n = [...c].reduce((t, l) => t * 26 + l.charCodeAt(0) - 64, 0) + 1;
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

// O nome do recurso no cabeçalho: os simuladores como no modelo ("SIM A - MNTE"), os aviões pela matrícula
export const rotuloDoRecurso = r => {
  const sim = /^SIM-(MONO|MLTE)-(\w+)$/.exec(r);
  return sim ? `SIM ${sim[2]} - ${sim[1] === 'MONO' ? 'MNTE' : 'MLTE'}` : r;
};

// A coluna de cada recurso do bloco: a do modelo, se ele está nela; os outros, nas colunas que sobraram, primeiro os que
// voam no dia (o que não voa não tira a coluna de quem voa), cada grupo pela matrícula
function colunasDoBloco(bloco, recursos, voam) {
  const coluna = new Map();
  bloco.modelo.forEach((r, i) => { if (recursos.includes(r)) coluna.set(r, bloco.colunas[i]); });
  const livres = bloco.colunas.filter((_, i) => !recursos.includes(bloco.modelo[i]));
  recursos.filter(r => !coluna.has(r))
    .sort((x, y) => Number(voam.has(y)) - Number(voam.has(x)) || (x < y ? -1 : x > y ? 1 : 0))
    .forEach(r => { if (livres.length) coluna.set(r, livres.shift()); });
  return coluna;
}

// As linhas do PA-34: o preenchimento (os horários abertos na data: na lista padrão, só os do modelo) e as decolagens da
// escala. Cada decolagem que o preenchimento não tem ganha uma linha enquanto a faixa tem linha vazia (vagas: as linhas
// que o PA-34 tem sem inserir nenhuma); depois, com trocar (a lista padrão), fica com a linha mais próxima que não tem
// decolagem (no empate, a mais cedo); sem linha livre, ou sem trocar, ganha uma linha nova. Em minutos, em ordem
export function horariosDoPa34(preenchimento, partidas, { vagas = preenchimento.length, trocar = true } = {}) {
  const lista = [...preenchimento];
  const ocupadas = new Set(partidas.filter(p => lista.includes(p)));
  for (const p of [...new Set(partidas)].sort((a, b) => a - b).filter(p => !lista.includes(p))) {
    const livres = trocar && lista.length >= vagas ? lista.map((_, i) => i).filter(i => !ocupadas.has(lista[i])) : [];
    if (livres.length) lista[livres.reduce((melhor, j) => (Math.abs(lista[j] - p) < Math.abs(lista[melhor] - p) ? j : melhor))] = p;
    else lista.push(p);
    ocupadas.add(p);
  }
  return lista.sort((a, b) => a - b);
}

const mesmaLista = (x, y) => x.length === y.length && x.every((m, i) => m === y[i]);

// Os fechamentos da data que tiraram horários do bloco: os que fecham, para uma das categorias, um horário da lista que
// não virou linha. [{ de, ate }], em ordem
function fechadosNoBloco(fechamentos, listas, linhas) {
  const tiraram = f => listas.some(({ lista, categoria }) => (!f.categorias || f.categorias.includes(categoria))
    && lista.some(m => m >= f.de && m < f.ate && !linhas.includes(m)));
  return (fechamentos || []).filter(tiraram).sort((a, b) => a.de - b.de || a.ate - b.ate);
}

const emOrdem = lista => [...new Set(lista)].sort((a, b) => a - b);
const ehGround = o => Boolean(o.isGround) || o.r === GROUND_REG;
// A categoria do voo na planilha (o tipo do avião no cadastro; a sala de Ground é sempre do Ground)
const GRUPOS = { C152: 'c152', C172: 'c172', 'PA-34': 'pa34', 'Sim. Mono': 'sim', 'Sim. Multi': 'sim' };
const grupoDoVoo = (o, tipoNoCadastro) => (ehGround(o) ? 'ground' : GRUPOS[tipoNoCadastro.get(o.r) || o.eqType] || null);

// As linhas do dia, em linhas do modelo: os horários de cada bloco (o C152, o C172 do dia, o PA-34 e a faixa dos
// simuladores com o Ground) e as linhas a inserir em cada faixa ({ antesDe, copiar, n }, só as que têm linhas a mais).
// voos: os que voam (planejado: a decolagem da escala; sem ela, a); horarios: os do cadastro (sem eles, os iniciais);
// fechamentos: os da data
export function layoutDoDia(voos, frota, { horarios, fechamentos = [] } = {}) {
  const tipoNoCadastro = new Map((Array.isArray(frota) ? frota : FROTA_INICIAL).map(f => [f.reg, f.tipo]));
  const decolagens = grupo => voos.filter(o => grupoDoVoo(o, tipoNoCadastro) === grupo).map(o => o.planejado ?? o.a);
  const abertos = (tipo, categoria) => horariosDoTipo(horarios, tipo).filter(m => horarioAberto(fechamentos, m, categoria));
  const c152 = emOrdem([...abertos('C152', 'C152'), ...decolagens('c152')]).slice(0, LIMITE_DE_LINHAS);
  // O Noturno tem a linha NOTURNO: as linhas do C172 são as do dia
  const c172 = emOrdem([...abertos('C172', 'C172'), ...decolagens('c172')]).filter(m => m < HORARIO_DO_NOTURNO).slice(0, LIMITE_DE_LINHAS);
  const simGround = emOrdem([...abertos('Sim. Mono', 'sim'), ...decolagens('sim'), ...abertos(GROUND_EQ_TYPE, 'ground'), ...decolagens('ground')])
    .slice(0, LIMITE_DE_LINHAS);
  // O PA-34: a lista padrão (de 30 em 30 min) fica nos nove horários do modelo; a editada vale inteira
  const listaDoPa34 = horariosDoTipo(horarios, 'PA-34');
  const padraoDoPa34 = mesmaLista(listaDoPa34, DE_30_EM_30);
  const baseDoPa34 = padraoDoPa34 ? PA34_DO_MODELO.filter(m => listaDoPa34.includes(m)) : listaDoPa34;
  const preenchimento = baseDoPa34.filter(m => horarioAberto(fechamentos, m, 'PA-34'));
  const mais = n => Math.min(LIMITE_DE_LINHAS - LINHAS_DO_MODELO, Math.max(0, n));
  const vagas = LINHAS_DO_PA34 + mais(c172.length - LINHAS_DO_MODELO);
  const pa34Inteiro = horariosDoPa34(preenchimento, decolagens('pa34'), { vagas, trocar: padraoDoPa34 });
  const n = { c152: mais(c152.length - LINHAS_DO_MODELO), c172: mais(Math.max(c172.length - LINHAS_DO_MODELO, pa34Inteiro.length - LINHAS_DO_PA34)),
    simGround: mais(simGround.length - LINHAS_DO_MODELO) };
  const pa34 = pa34Inteiro.slice(0, LINHAS_DO_PA34 + n.c172);
  const inserir = Object.entries(FAIXAS).filter(([faixa]) => n[faixa] > 0).map(([faixa, { antesDe, copiar }]) => ({ antesDe, copiar, n: n[faixa] }));
  const lista = (tipo, categoria) => ({ lista: horariosDoTipo(horarios, tipo), categoria });
  const fechados = {
    c152: fechadosNoBloco(fechamentos, [lista('C152', 'C152')], c152),
    c172: fechadosNoBloco(fechamentos, [{ ...lista('C172', 'C172'), lista: horariosDoTipo(horarios, 'C172').filter(m => m < HORARIO_DO_NOTURNO) }], c172),
    pa34: fechadosNoBloco(fechamentos, [{ lista: baseDoPa34, categoria: 'PA-34' }], pa34),
    simGround: fechadosNoBloco(fechamentos, [lista('Sim. Mono', 'sim'), lista(GROUND_EQ_TYPE, 'ground')], simGround)
  };
  return { c152, c172, pa34, simGround, inserir, fechados };
}

// A linha da planilha montada de uma linha do modelo: desce o que foi inserido antes dela
const linhaNaSaida = (inserir, linha) => linha + inserir.filter(i => i.antesDe <= linha).reduce((t, i) => t + i.n, 0);

// As linhas de horário de um bloco na planilha montada ([{ linha, inicio }], só as que têm rótulo; no C172, com a NOTURNO
// das 17:30) e todas as linhas do dia dele (as vazias do fim também)
function linhasDoBloco(bloco, layout) {
  const primeira = linhaNaSaida(layout.inserir, FAIXAS[bloco.faixa].primeira);
  const horarios = bloco.id === 'c152' ? layout.c152 : bloco.id === 'c172' ? layout.c172 : bloco.id === 'pa34' ? layout.pa34 : layout.simGround;
  const daFaixa = (bloco.id === 'pa34' ? LINHAS_DO_PA34 : LINHAS_DO_MODELO) + (layout.inserir.find(i => i.antesDe === FAIXAS[bloco.faixa].antesDe)?.n || 0);
  const linhas = horarios.map((inicio, i) => ({ linha: primeira + i, inicio }));
  const noturno = bloco.id === 'c172' ? [{ linha: linhaNaSaida(layout.inserir, NOTURNO), inicio: HORARIO_DO_NOTURNO, noturno: true }] : [];
  const fechados = (layout.fechados || {})[bloco.id === 'sim' ? 'simGround' : bloco.id] || [];
  return { linhas: [...linhas, ...noturno], todas: [...Array.from({ length: daFaixa }, (_, i) => primeira + i), ...noturno.map(l => l.linha)], horarios, primeira, daFaixa, fechados };
}

// O rótulo de uma linha no formato do modelo ("06:30 às 07:30"; no PA-34, "06:30 ás 07:30"); a linha sem horário fica
// vazia, a primeira do bloco sem nenhum horário diz "FECHADO", e a primeira vazia depois dos horários, os fechamentos que
// tiraram horários do bloco ("FECHADO 12:40–17:30")
const AVISO_DE_FECHADO = /^FECHADO /;
function rotulosDaFaixa({ horarios, primeira, daFaixa, fechados }, pa34) {
  return Array.from({ length: daFaixa }, (_, i) => {
    const m = horarios[i];
    if (m === undefined && !horarios.length) return [primeira + i, i === 0 ? 'FECHADO' : ''];
    if (m === undefined) return [primeira + i, i === horarios.length && fechados.length ? `FECHADO ${fechados.map(f => `${hm(f.de)}–${hm(f.ate)}`).join(', ')}` : ''];
    if (!pa34 && m === ALMOCO && ROTULO_DO_ALMOCO) return [primeira + i, ROTULO_DO_ALMOCO];
    return [primeira + i, `${hm(m)} ${pa34 ? 'ás' : 'às'} ${hm(m + 60)}`];
  });
}

// A altura das linhas de horário: o modelo comporta 2 linhas de texto (30,75 pt; Calibri 10 negrito, uns 13 caracteres
// por linha na largura das colunas); cada linha a mais soma 12,75 pt. A última linha da planilha (o que não coube no
// modelo, Calibri 14 em A41:Y41 no modelo) tem 18,75 pt por linha
const CARACTERES_POR_LINHA = 13, PONTOS_POR_LINHA = 12.75, MARGEM = 5.25;
const CARACTERES_NA_A41 = 180, PONTOS_NA_A41 = 18.75;

// Quantas linhas o texto ocupa numa célula com quebra de linha: a palavra vai inteira para a linha seguinte; só a maior
// que a linha se parte (como no Excel)
export function linhasDoTexto(texto, largura) {
  return String(texto).split('\n').reduce((total, paragrafo) => {
    let linhas = 1, atual = 0;
    for (const palavra of paragrafo.split(' ')) {
      const n = [...palavra].length;
      if (atual > 0 && atual + 1 + n > largura) { linhas++; atual = n; } else atual += (atual > 0 ? 1 : 0) + n;
      while (atual > largura) { linhas++; atual -= largura; }
    }
    return total + linhas;
  }, 0);
}

// O voo que pousa em b continua na linha j (depois da dele): a NOTURNO, se ele ainda está no ar às 17:30; as outras, se
// ele fica nela pelo menos 30 min, ou metade dela (até a linha seguinte; a última vale 1 h), se ela for mais curta
const NA_LINHA_SEGUINTE = 30;
function continuaNaLinha(linhasDoBloco, j, b) {
  const l = linhasDoBloco[j];
  if (l.inicio >= b) return false;
  if (l.noturno) return true;
  const ate = j + 1 < linhasDoBloco.length ? linhasDoBloco[j + 1].inicio : l.inicio + 60;
  return b - l.inicio >= Math.min(NA_LINHA_SEGUINTE, (ate - l.inicio) / 2);
}

// A linha do voo: a última que começa até a decolagem (antes da primeira, a primeira)
function linhaDoVoo(linhasDoBloco, a) {
  let i = 0;
  linhasDoBloco.forEach((l, j) => { if (l.inicio <= a) i = j; });
  return i;
}

// As células da escala no modelo: { aba, celulas: { A1: texto }, vermelhas: [células], quebrar: [células], alturas:
// { linha: pontos }, foraDoModelo: [textos], inserir: [{ antesDe, copiar, n }] }, nas linhas da planilha montada (inserir
// em linhas do modelo). estado: frota, av (disponibilidade), fStatus e fObs do dia, os horários do cadastro e os
// fechamentos da data (fechamentosDoEstado); data: AAAA-MM-DD
export function planilhaDaEscala(res, estado, data) {
  const fStatus = estado.fStatus || {}, fObs = estado.fObs || {};
  const frota = Array.isArray(estado.frota) ? estado.frota : FROTA_INICIAL;
  // O bloco do voo é o do tipo do avião no cadastro (o tipo do pedido pode ter mudado depois que o voo foi fixado); a
  // sala de Ground é sempre do Ground
  const tipoNoCadastro = new Map(frota.map(f => [f.reg, f.tipo]));
  const tipoDoVoo = o => tipoNoCadastro.get(o.r) || o.eqType;
  // A decolagem da escala (planejado) desenha as linhas; o horário efetivo (o novo do atraso) põe o voo nelas
  const voos = res.out
    .filter(o => (fStatus[o.fKey] || o.status || 'Confirmado') !== 'Cancelado')
    .map(o => ({ ...o, planejado: o.a, ...intervaloEfetivo(o, fStatus[o.fKey] || o.status || 'Confirmado', fObs[o.fKey]), instrutor: o.ins }));
  const layout = layoutDoDia(voos, frota, { horarios: estado.horarios, fechamentos: fechamentosDoEstado(estado) });
  const linha = l => linhaNaSaida(layout.inserir, l);

  const [ano, mes, dia] = data.split('-');
  const celulas = { [`V${linha(DATA.mes)}`]: MESES[+mes - 1], [`V${linha(DATA.dia)}`]: dia, [`V${linha(DATA.ano)}`]: ano };
  const vermelhas = [];
  const foraDoModelo = [];
  // Entradas por célula de Aluno: { aluno, instrutor }; a de Instrutor é a coluna seguinte
  const entradas = new Map();
  const anotar = (col, l, aluno, instrutor) => {
    const chave = `${col}${l}`;
    if (!entradas.has(chave)) entradas.set(chave, []);
    entradas.get(chave).push({ aluno, instrutor });
  };
  // Põe o voo (ou a turma) nas linhas do bloco; nominal: a duração que a linha representa. As linhas em que ele continua
  // levam "(cont.)" no aluno
  const colocar = (col, linhasDoBloco, { a, b, alunos, instrutor, nominal }) => {
    const i = linhaDoVoo(linhasDoBloco, a);
    const foraDaLinha = a !== linhasDoBloco[i].inicio || b - a !== nominal;
    anotar(col, linhasDoBloco[i].linha, foraDaLinha ? `${alunos} (${hm(a)}–${hm(b)})` : alunos, instrutor);
    linhasDoBloco.forEach((l, j) => { if (j > i && continuaNaLinha(linhasDoBloco, j, b)) anotar(col, l.linha, `${alunos} (cont.)`, instrutor); });
  };
  const descricao = (v, alunos) => `${v.r === GROUND_REG ? v.mis : v.r} ${hm(v.a)}–${hm(v.b)} ${alunos} (${v.instrutor})`;

  // Os rótulos de todas as linhas do dia de cada faixa (a coluna A; no PA-34, a T). O aviso do fechamento quebra a linha
  // na célula (e a linha cresce se ele passar das 2 linhas do modelo)
  const deHorario = [];
  const quebrar = [];
  const alturas = {};
  for (const bloco of BLOCOS) {
    const doBloco = linhasDoBloco(bloco, layout);
    for (const [l, rotulo] of rotulosDaFaixa(doBloco, Boolean(bloco.colunaDosHorarios))) {
      const ref = `${bloco.colunaDosHorarios || 'A'}${l}`;
      celulas[ref] = rotulo;
      if (!AVISO_DE_FECHADO.test(rotulo)) continue;
      quebrar.push(ref);
      const n = linhasDoTexto(rotulo, CARACTERES_POR_LINHA);
      if (n > 2) alturas[l] = Math.max(alturas[l] || 0, PONTOS_POR_LINHA * n + MARGEM);
    }
    deHorario.push(...doBloco.linhas.map(l => l.linha));
  }

  for (const bloco of BLOCOS) {
    const { linhas: linhasDoDia, todas } = linhasDoBloco(bloco, layout);
    const matricula = linha(bloco.linhaDaMatricula);
    const doBloco = voos.filter(o => !ehGround(o) && bloco.tipos.includes(tipoDoVoo(o)));
    const recursos = [...new Set([...frota.filter(f => bloco.tipos.includes(f.tipo)).map(f => f.reg), ...doBloco.map(o => o.r)])];
    const colunas = colunasDoBloco(bloco, recursos, new Set(doBloco.map(o => o.r)));
    // A coluna com recurso leva o nome dele e as linhas do dia limpas (o modelo traz "-" nos simuladores que não existem);
    // a coluna sem recurso, "-" no nome (nos simuladores, também em todas as linhas do dia, as inseridas inclusive)
    bloco.colunas.forEach(col => {
      const r = [...colunas].find(([, c]) => c === col)?.[0];
      celulas[`${col}${matricula}`] = r ? rotuloDoRecurso(r) : '-';
      const vazio = r ? '' : bloco.id === 'sim' ? '-' : null;
      if (vazio !== null) todas.forEach(l => { celulas[`${col}${l}`] = vazio; celulas[`${proximaColuna(col)}${l}`] = vazio; });
      if (r && estado.av && estado.av[r] === false) vermelhas.push(`${col}${matricula}`, `${proximaColuna(col)}${matricula}`);
    });
    for (const o of doBloco) {
      const col = colunas.get(o.r);
      if (!col || !linhasDoDia.length) { foraDoModelo.push(descricao(o, o.s)); continue; }
      colocar(col, linhasDoDia, { a: o.a, b: o.b, alunos: o.s, instrutor: o.instrutor, nominal: 60 });
    }
    // Revisão de 50 horas: as linhas de horário a partir da parada (as livres)
    for (const [r, col] of colunas) {
      const paraAs = res.revisao && res.revisao[r] ? res.revisao[r].paraAs : null;
      if (paraAs === null || paraAs === undefined) continue;
      linhasDoDia
        .filter(l => l.inicio >= paraAs && !entradas.has(`${col}${l.linha}`))
        .forEach(l => anotar(col, l.linha, 'REVISÃO', 'REVISÃO'));
    }
  }

  // Ground: a turma (os alunos na mesma sala e horário) numa célula só, nas linhas dos simuladores. O status é de cada
  // aluno: o atrasado sai da turma e vai no horário novo dele
  const linhasDoGround = linhasDoBloco(BLOCOS.find(b => b.id === 'sim'), layout).linhas;
  const turmas = new Map();
  voos.filter(ehGround).forEach(o => {
    const chave = `${o.classKey || o.fKey}|${o.a}|${o.b}`;
    if (!turmas.has(chave)) turmas.set(chave, { ...o, alunos: [] });
    turmas.get(chave).alunos.push(o.s);
  });
  for (const t of turmas.values()) {
    const col = GROUND.colunas[t.mis];
    const alunos = t.alunos.join(', ');
    if (!col || !linhasDoGround.length) { foraDoModelo.push(descricao(t, alunos)); continue; }
    colocar(col, linhasDoGround, { a: t.a, b: t.b, alunos, instrutor: t.instrutor, nominal: GROUND.duracao });
  }

  for (const [chave, lista] of entradas) {
    const [, col, l] = /^([A-Z]+)(\d+)$/.exec(chave);
    celulas[chave] = lista.map(e => e.aluno).join(' / ');
    // O instrutor de cada entrada, na ordem dos alunos; o mesmo instrutor em todas aparece uma vez
    const instrutores = lista.map(e => e.instrutor);
    celulas[`${proximaColuna(col)}${l}`] = (new Set(instrutores).size === 1 ? instrutores.slice(0, 1) : instrutores).join(' / ');
  }

  // A linha de horário com mais texto do que as 2 linhas do modelo fica mais alta
  const linhasDeHorario = new Set(deHorario);
  for (const [ref, texto] of Object.entries(celulas)) {
    const [, col, l] = /^([A-Z]+)(\d+)$/.exec(ref);
    if (col === 'A' || !texto || !linhasDeHorario.has(+l)) continue;
    const n = linhasDoTexto(texto, CARACTERES_POR_LINHA);
    if (n > 2) alturas[l] = Math.max(alturas[l] || 0, PONTOS_POR_LINHA * n + MARGEM);
  }
  if (foraDoModelo.length) {
    const ref = `A${linha(FORA_DO_MODELO)}`;
    celulas[ref] = `Fora do modelo (sem coluna na planilha): ${foraDoModelo.join('; ')}`;
    quebrar.push(ref);
    const n = linhasDoTexto(celulas[ref], CARACTERES_NA_A41);
    if (n > 1) alturas[linha(FORA_DO_MODELO)] = PONTOS_NA_A41 * n;
  }
  return { aba: `${dia}-${mes}-${ano}`, celulas, vermelhas, quebrar, alturas, foraDoModelo, inserir: layout.inserir };
}

// O que o modelo não pode ter para as linhas inseridas não estragarem o arquivo: fórmulas, nomes (a área de impressão),
// formatação condicional, validação, links, desenhos, tabelas, quebras de página e filtros apontam para linhas que a
// inserção não acompanha. O modelo que mudou e passou a ter um deles para a montagem
const NAO_SUPORTADO = ['f', 'conditionalFormatting', 'dataValidations', 'hyperlinks', 'drawing', 'legacyDrawing', 'tableParts', 'rowBreaks', 'autoFilter'];
export function conferirModeloSuportado(folha, workbook) {
  const achado = NAO_SUPORTADO.find(marca => new RegExp(`<${marca}[\\s>/]`).test(folha)) || (/<definedName[\s>/]/.test(workbook || '') ? 'definedName' : null);
  if (achado) throw new Error(`O modelo da planilha mudou: tem <${achado}>, que a inserção de linhas não acompanha.`);
}

// Insere n linhas antes da linha antesDe (em linhas da folha como ela está): tudo o que está de antesDe em diante desce n
// linhas (as linhas, as células e as mesclagens que começam ali; a que começa antes e termina ali estica), e no lugar
// entram n cópias da linha copiar (os mesmos atributos e estilos, sem nada escrito), com as mesclagens de uma linha só
// dela. A contagem das mesclagens e o tamanho da folha (dimension) acompanham
export function inserirLinhas(folha, { antesDe, copiar, n }) {
  if (!n) return folha;
  const copiada = new RegExp(`<row r="${copiar}"[^>]*>[\\s\\S]*?</row>`).exec(folha);
  if (!copiada) throw new Error(`A linha ${copiar} não existe no modelo da planilha.`);
  const desce = r => (+r >= antesDe ? +r + n : +r);
  const MESCLAGEM = /<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g;
  const deUmaLinha = [...folha.matchAll(MESCLAGEM)].filter(m => +m[2] === copiar && +m[4] === copiar);
  let saida = folha
    .replace(/<row r="(\d+)"/g, (_, r) => `<row r="${desce(r)}"`)
    .replace(/<c r="([A-Z]+)(\d+)"/g, (_, c, r) => `<c r="${c}${desce(r)}"`)
    .replace(MESCLAGEM, (_, c1, l1, c2, l2) => {
      const [inicio, fim] = +l1 >= antesDe ? [+l1 + n, +l2 + n] : [+l1, desce(l2)];
      return `<mergeCell ref="${c1}${inicio}:${c2}${fim}"/>`;
    })
    .replace(/(<dimension ref="[A-Z]+\d+:[A-Z]+)(\d+)"/, (_, antes, r) => `${antes}${desce(r)}"`);
  const copias = Array.from({ length: n }, (_, i) => copiada[0]
    .replace(/^<row r="\d+"/, `<row r="${antesDe + i}"`)
    .replace(/<c r="([A-Z]+)\d+"((?:\s+[a-zA-Z:]+="[^"]*")*)\s*(?:\/>|>[\s\S]*?<\/c>)/g, (_, col, atributos) => {
      const estilo = / s="(\d+)"/.exec(atributos);
      return `<c r="${col}${antesDe + i}"${estilo ? ` s="${estilo[1]}"` : ''}/>`;
    })).join('');
  const depois = `<row r="${antesDe + n}"`;
  if (!saida.includes(depois)) throw new Error(`A linha ${antesDe} não existe no modelo da planilha.`);
  saida = saida.replace(depois, () => `${copias}${depois}`);
  const novas = Array.from({ length: n }, (_, i) => deUmaLinha.map(m => `<mergeCell ref="${m[1]}${antesDe + i}:${m[3]}${antesDe + i}"/>`).join('')).join('');
  if (novas) saida = saida.replace('</mergeCells>', () => `${novas}</mergeCells>`);
  return saida.replace(/<mergeCells count="\d+">/, () => `<mergeCells count="${(saida.match(/<mergeCell /g) || []).length}">`);
}

// O texto vai como string na própria célula (inlineStr), com o estilo que a célula tem no modelo; o texto vazio limpa a
// célula. Os caracteres que o XML não aceita (de controle, U+FFFE, U+FFFF e a metade de um par substituto) saem. Uma
// string nunca vira fórmula no Excel: o texto que começa com "=" fica como está. O Excel lê "_x0041_" num texto como o
// caractere U+0041: todo "_" que abre uma sequência dessas vai escapado ("_x005F_"), mesmo quando ela se sobrepõe a outra
const FORA_DO_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;
const escaparXml = t => String(t).replace(FORA_DO_XML, '')
  .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function trocarCelula(xml, ref, troca) {
  const padrao = new RegExp(`<c r="${ref}"((?: [a-zA-Z:]+="[^"]*")*)\\s*(?:/>|>.*?</c>)`, 's');
  const achada = padrao.exec(xml);
  if (!achada) throw new Error(`A célula ${ref} não existe no modelo da planilha.`);
  const estilo = (/ s="(\d+)"/.exec(achada[1]) || [])[1];
  return xml.slice(0, achada.index) + troca(estilo, achada[0]) + xml.slice(achada.index + achada[0].length);
}

// O estilo com quebra de linha (o texto longo da última linha), no lugar certo do <xf>: o <alignment> vem antes do
// <protection>
function comQuebra(xf) {
  const aplica = xf.replace(/<xf (?![^>]*applyAlignment)/, '<xf applyAlignment="1" ');
  if (/<alignment\b[^>]*\bwrapText=/.test(aplica)) return aplica.replace(/(<alignment\b[^>]*\bwrapText=)"[^"]*"/, '$1"1"');
  if (/<alignment\b/.test(aplica)) return aplica.replace(/<alignment\b/, '<alignment wrapText="1"');
  return /\/>$/.test(aplica) ? aplica.replace(/\s*\/>$/, '><alignment wrapText="1"/></xf>') : aplica.replace(/^(<xf [^>]*>)/, '$1<alignment wrapText="1"/>');
}

// Um estilo derivado do da célula: 'vermelho' (o avião indisponível) ou 'quebra' (com quebra de linha). O fundo
// vermelho e os estilos novos vão no fim das listas do styles.xml, cada um uma vez só
function derivarEstilo(styles, estilo, tipo, criados) {
  const chave = `${tipo}:${estilo}`;
  if (criados.has(chave)) return { styles, id: criados.get(chave) };
  // As trocas usam função: no texto de troca de uma string, "$&" e "$1" seriam especiais
  if (tipo === 'vermelho' && !criados.has('fundo')) {
    const fills = /<fills count="(\d+)">/.exec(styles);
    styles = styles.replace(/<fills count="\d+">/, () => `<fills count="${+fills[1] + 1}">`)
      .replace('</fills>', () => '<fill><patternFill patternType="solid"><fgColor rgb="FFFF0000"/><bgColor indexed="64"/></patternFill></fill></fills>');
    criados.set('fundo', +fills[1]);
  }
  const lista = /<cellXfs count="(\d+)">(.*?)<\/cellXfs>/s.exec(styles);
  const xf = lista[2].match(/<xf [^>]*?(?:\/>|>.*?<\/xf>)/gs)[+estilo];
  const novo = tipo === 'vermelho'
    ? xf.replace(/fillId="\d+"/, `fillId="${criados.get('fundo')}"`).replace(/<xf (?![^>]*applyFill)/, '<xf applyFill="1" ')
    : comQuebra(xf);
  const id = +lista[1];
  styles = styles.replace(lista[0], () => `<cellXfs count="${id + 1}">${lista[2]}${novo}</cellXfs>`);
  criados.set(chave, id);
  return { styles, id };
}

// Os arquivos do modelo ({ caminho: texto }) com a planilha do dia: as linhas inseridas (de baixo para cima, em linhas do
// modelo), as células, os estilos e as alturas
export function preencherModelo(arquivos, { aba, celulas, vermelhas = [], quebrar = [], alturas = {}, inserir = [] }) {
  const saida = { ...arquivos };
  let folha = arquivos['xl/worksheets/sheet1.xml'];
  conferirModeloSuportado(folha, arquivos['xl/workbook.xml']);
  for (const i of [...inserir].sort((a, b) => b.antesDe - a.antesDe)) folha = inserirLinhas(folha, i);
  for (const [ref, texto] of Object.entries(celulas)) {
    folha = trocarCelula(folha, ref, estilo => {
      const s = estilo === undefined ? '' : ` s="${estilo}"`;
      return texto === '' ? `<c r="${ref}"${s}/>` : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escaparXml(texto)}</t></is></c>`;
    });
  }
  let styles = arquivos['xl/styles.xml'];
  const criados = new Map();
  for (const [tipo, refs] of [['vermelho', vermelhas], ['quebra', quebrar]]) {
    for (const ref of refs) {
      folha = trocarCelula(folha, ref, (estilo, celula) => {
        const derivado = derivarEstilo(styles, estilo || '0', tipo, criados);
        styles = derivado.styles;
        return estilo === undefined
          ? celula.replace(`<c r="${ref}"`, `<c r="${ref}" s="${derivado.id}"`)
          : celula.replace(` s="${estilo}"`, ` s="${derivado.id}"`);
      });
    }
  }
  // A linha que precisa de mais altura (nunca menos que a do modelo), com altura fixa
  for (const [linha, altura] of Object.entries(alturas)) {
    const padrao = new RegExp(`<row r="${linha}"([^>]*)>`);
    if (!padrao.test(folha)) throw new Error(`A linha ${linha} não existe no modelo da planilha.`);
    folha = folha.replace(padrao, (tag, atributos) => {
      const atual = +((/\sht="([\d.]+)"/.exec(atributos) || [])[1] || 0);
      if (altura <= atual) return tag;
      let novos = /\sht="/.test(atributos) ? atributos.replace(/\sht="[\d.]+"/, ` ht="${altura}"`) : `${atributos} ht="${altura}"`;
      if (!/\scustomHeight="1"/.test(novos)) novos = `${novos.replace(/\scustomHeight="[^"]*"/, '')} customHeight="1"`;
      return `<row r="${linha}"${novos}>`;
    });
  }
  saida['xl/worksheets/sheet1.xml'] = folha;
  saida['xl/styles.xml'] = styles;
  // As células de texto compartilhado que viraram texto na célula saem da contagem de referências do sharedStrings
  if (arquivos['xl/sharedStrings.xml']) {
    const referencias = (folha.match(/<c [^>]*?\bt="s"/g) || []).length;
    saida['xl/sharedStrings.xml'] = arquivos['xl/sharedStrings.xml'].replace(/(<sst\b[^>]*?\bcount=")\d+"/, (_, antes) => `${antes}${referencias}"`);
  }
  saida['xl/workbook.xml'] = arquivos['xl/workbook.xml'].replace(/<sheet name="[^"]*"/, () => `<sheet name="${escaparXml(aba)}"`);
  if (arquivos['docProps/app.xml']) {
    saida['docProps/app.xml'] = arquivos['docProps/app.xml']
      .replace(/(<TitlesOfParts><vt:vector [^>]*><vt:lpstr>)[^<]*/, (_, antes) => `${antes}${escaparXml(aba)}`);
  }
  return saida;
}

const XML = /\.(xml|rels)$/;

// A planilha pronta (os bytes do .xlsx) e os voos que não couberam no modelo. modelo: os bytes do modelos/escala-cavok.xlsx
export async function montarPlanilha(modelo, res, estado, data) {
  const arquivos = await lerZip(modelo);
  const textos = new TextDecoder(), bytes = new TextEncoder();
  const comoTexto = Object.fromEntries(Object.entries(arquivos).filter(([n]) => XML.test(n)).map(([n, b]) => [n, textos.decode(b)]));
  const planilha = planilhaDaEscala(res, estado, data);
  const preenchidos = preencherModelo(comoTexto, planilha);
  const saida = Object.fromEntries(Object.entries(arquivos).map(([n, b]) => [n, XML.test(n) ? bytes.encode(preenchidos[n]) : b]));
  return { bytes: await montarZip(saida), foraDoModelo: planilha.foraDoModelo };
}
