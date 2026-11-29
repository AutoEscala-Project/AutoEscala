// O valor das horas escaladas (o issue #116; docs/ANALISE-VALOR.md, seções 3 e 6), sem DOM: as unidades que entram na
// conta, o valor que vigia em cada data, o custo por recurso, por categoria e por INVA, a cobertura e o que fica fora.
// Dinheiro em centavos inteiros e duração em minutos inteiros (min = round(h × 60)); arredonda-se por unidade, e os
// totais somam inteiros: a soma das linhas é sempre o total.
//
// Só o custo, por enquanto (a decisão 1 do Pedro, 29/11): o custo por hora de cada recurso e o valor por hora do INVA por
// atividade (voo, simulador e ground). A receita e a "margem das horas escaladas" ficam para depois, e o modelo já as
// comporta: a tabela do servidor aceita o tipo 'receita' (por categoria; o Ground, por aluno: as unidades já trazem os
// alunos), que a gravação ainda recusa (TIPOS_GRAVADOS), e valorNaData lê qualquer tipo. O ponto de extensão é
// custoDaUnidade: a receita da unidade entra ao lado do custo, e a margem é receita − custo, com a mesma regra do "sem
// valor".
//
// O que entra na conta (a decisão 2): a unidade (o voo, ou a turma de Ground: unidadeDoVoo) de uma data que já passou (em
// São Paulo), de um dia que não é simulado, com alguma linha não cancelada, e de uma escala aprovada (ou com alguma linha
// já em andamento: Atrasado, Em Voo ou Pousou). Sem valor (falta o do recurso ou o do INVA, ou ele foi encerrado) a
// unidade fica fora de todos os totais em dinheiro: nunca vale zero (zero só quando alguém digitou zero).
import { GROUND_EQ_TYPE, GROUND_REG, MATRICULA, SIM_EQ_TYPES } from './config.js';
import { categoriaDoTipo } from './categorias.js';
import { dataIsoValida, numeroBr } from './format.js';
import { isGroundMission, migrateLegacyMissionName } from './rules.js';
import { STATUS_EM_ANDAMENTO } from './status.js';
import { statusDoVoo, unidadeDoVoo } from './voo.js';

// Os tipos que a tabela do servidor aceita (a coluna tipo) e os que a gravação aceita hoje: a receita está reservada
export const TIPOS_DE_VALOR = ['recurso', 'inva', 'receita'];
export const TIPOS_GRAVADOS = ['recurso', 'inva'];
export const ATIVIDADES = ['voo', 'simulador', 'ground'];
// O valor padrão da escola para o INVA (a linha própria de um INVA, pelo id, vence esta)
export const INVA_PADRAO = '*';
// R$ 100.000,00 por hora; as vigências de 2020 a 2100; até 200 valores numa gravação
export const LIMITE_DE_CENTAVOS = 10000000;
export const VALE_DE_MINIMO = '2020-01-01';
export const VALE_DE_MAXIMO = '2100-12-31';
export const VALORES_POR_GRAVACAO = 200;
// O id do INVA na tabela: o id do cadastro, em texto (o nome nunca: homônimos e quem muda de nome)
const ID_DO_INVA = /^[1-9][0-9]{0,8}$/;

// As recusas da gravação (salvar_valores, na migração 20261202100000_valores_por_hora), pelo campo (a dica do servidor),
// com o texto do servidor
export const RECUSAS_DOS_VALORES = {
  valores: `grave de 1 a ${VALORES_POR_GRAVACAO} valores de cada vez`,
  tipo: 'tipo de valor inválido (recurso ou inva)',
  alvo: 'recurso ou INVA inválido',
  atividade: 'atividade inválida (voo, simulador ou ground só no INVA)',
  centavos: 'o valor vai de 0 a 100.000,00 reais por hora (vazio encerra)',
  vale_de: 'data de vigência inválida'
};
const recusa = campo => ({ code: '22023', campo, mensagem: RECUSAS_DOS_VALORES[campo] });
const objeto = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// A regra da gravação, a do servidor (os casos: test/helpers/casos-dos-valores.js), na ordem dele: a lista, e cada valor
// pelo tipo, o alvo, a atividade, os centavos e a data. A primeira recusa ({ code, campo, mensagem }) desfaz tudo; null:
// a lista inteira vale. Quem grava (o Administrador) é conferido antes, por quem chama
export function recusaDosValores(lista) {
  if (!Array.isArray(lista) || lista.length < 1 || lista.length > VALORES_POR_GRAVACAO) return recusa('valores');
  for (const v of lista) {
    if (!objeto(v)) return recusa('valores');
    if (typeof v.tipo !== 'string' || !TIPOS_GRAVADOS.includes(v.tipo)) return recusa('tipo');
    const alvo = typeof v.alvo === 'string' ? v.alvo : null;
    if (v.tipo === 'recurso' ? !(alvo && MATRICULA.test(alvo)) : !(alvo === INVA_PADRAO || (alvo && ID_DO_INVA.test(alvo)))) return recusa('alvo');
    if (v.tipo === 'inva' ? !(typeof v.atividade === 'string' && ATIVIDADES.includes(v.atividade)) : (v.atividade !== undefined && v.atividade !== null)) return recusa('atividade');
    if (!Object.hasOwn(v, 'centavos')) return recusa('centavos');
    if (v.centavos !== null && !(Number.isInteger(v.centavos) && v.centavos >= 0 && v.centavos <= LIMITE_DE_CENTAVOS)) return recusa('centavos');
    if (!dataIsoValida(v.vale_de) || v.vale_de < VALE_DE_MINIMO || v.vale_de > VALE_DE_MAXIMO) return recusa('vale_de');
  }
  return null;
}

// A linha que vigia na data, para um alvo ({ tipo, alvo, atividade }): a de maior vale_de até a data; no empate, a de
// maior id (a correção é outra linha). null: nenhuma
export function linhaVigente(tabela, { tipo, alvo, atividade = null }, data) {
  if (!TIPOS_DE_VALOR.includes(tipo)) throw new Error(`tipo de valor desconhecido: ${tipo}`);
  let vigente = null;
  for (const v of tabela) {
    if (v.tipo !== tipo || v.alvo !== alvo || (v.atividade ?? null) !== atividade || !(v.vale_de <= data)) continue;
    if (!vigente || v.vale_de > vigente.vale_de || (v.vale_de === vigente.vale_de && v.id > vigente.id)) vigente = v;
  }
  return vigente;
}

// Os centavos por hora que vigiam na data; null: sem valor (nenhuma linha, ou a que vigia encerra)
export function valorNaData(tabela, alvo, data) {
  const linha = linhaVigente(tabela, alvo, data);
  return linha && Number.isInteger(linha.centavos) ? linha.centavos : null;
}

// O valor do INVA na atividade: o próprio dele (pelo id) vence o padrão da escola; o próprio encerrado volta para o padrão
const valorDoInva = (tabela, insId, atividade, data) =>
  valorNaData(tabela, { tipo: 'inva', alvo: String(insId), atividade }, data) ?? valorNaData(tabela, { tipo: 'inva', alvo: INVA_PADRAO, atividade }, data);

// A atividade do INVA na unidade: a aula de Ground, o simulador ou o voo (o Voo Solo e a volta do Noturno também)
function atividadeDaLinha(o) {
  if (o.isGround || o.eqType === GROUND_EQ_TYPE || o.r === GROUND_REG || isGroundMission(migrateLegacyMissionName(o.mis))) return 'ground';
  if (SIM_EQ_TYPES.includes(o.eqType) || o.mis === 'Simulador') return 'simulador';
  return 'voo';
}

const horasValidas = h => typeof h === 'number' && Number.isFinite(h) && h > 0 && h <= 24;
const vazio = () => ({ unidades: 0, minutos: 0 });

// As unidades do período (dias: [{ data, conteudo }], o dia gravado de cada data) que entram na conta, e o que fica fora:
// as datas não aprovadas (e as unidades e os minutos delas), os dias simulados, as linhas antigas sem horas, recurso ou
// INVA, e os cancelados por motivo
function unidadesDoPeriodo(dias, { hoje }) {
  const entram = [];
  const fora = { datasNaoAprovadas: [], naoAprovadas: vazio(), simuladas: vazio(), semDados: 0, cancelados: {} };
  for (const { data, conteudo } of [...dias].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))) {
    if (!(data < hoje) || !conteudo || !conteudo.resultado || !Array.isArray(conteudo.resultado.out)) continue;
    const fStatus = conteudo.fStatus || {}, fObs = conteudo.fObs || {};
    const porUnidade = new Map();
    conteudo.resultado.out.forEach((o, i) => {
      const chave = (o && unidadeDoVoo(o)) || `sem-chave-${i}`;
      porUnidade.set(chave, [...(porUnidade.get(chave) || []), o || {}]);
    });
    for (const [chave, linhas] of porUnidade) {
      const ativas = linhas.filter(o => statusDoVoo(o, fStatus) !== 'Cancelado');
      const o = ativas[0];
      const minutos = o && horasValidas(o.h) ? Math.round(o.h * 60) : 0;
      if (conteudo.simulado) {
        if (o) { fora.simuladas.unidades++; fora.simuladas.minutos += minutos; }
        continue;
      }
      if (!o) {
        const motivo = (fObs[linhas[0].fKey] && fObs[linhas[0].fKey].motivo) || 'sem motivo';
        fora.cancelados[motivo] = (fora.cancelados[motivo] || 0) + 1;
        continue;
      }
      const status = ativas.map(l => statusDoVoo(l, fStatus));
      if (!conteudo.aprovacao && !status.some(s => STATUS_EM_ANDAMENTO.includes(s))) {
        fora.naoAprovadas.unidades++;
        fora.naoAprovadas.minutos += minutos;
        if (!fora.datasNaoAprovadas.includes(data)) fora.datasNaoAprovadas.push(data);
        continue;
      }
      if (!minutos || typeof o.r !== 'string' || !o.r || !Number.isInteger(o.insId)) {
        fora.semDados++;
        continue;
      }
      entram.push({
        data, chave, r: o.r, eqType: o.eqType || null, categoria: categoriaDoTipo(o.eqType) || (o.r === GROUND_REG ? 'ground' : null),
        insId: o.insId, ins: typeof o.ins === 'string' ? o.ins : '', atividade: atividadeDaLinha(o), minutos,
        alunos: ativas.length, pousou: status.every(s => s === 'Pousou')
      });
    }
  }
  return { entram, fora };
}

const proporcional = (minutos, centavosPorHora) => Math.round((minutos * centavosPorHora) / 60);

// O custo da unidade, pelos valores que vigiam na data dela: { recurso, inva, total } em centavos; null: sem valor. (A
// receita e a margem entram aqui, ao lado: veja o alto do arquivo)
function custoDaUnidade(u, tabela) {
  const doRecurso = valorNaData(tabela, { tipo: 'recurso', alvo: u.r }, u.data);
  const doInva = valorDoInva(tabela, u.insId, u.atividade, u.data);
  if (doRecurso === null || doInva === null) return null;
  const recurso = proporcional(u.minutos, doRecurso), inva = proporcional(u.minutos, doInva);
  return { recurso, inva, total: recurso + inva };
}

const grupo = base => ({ ...base, unidades: 0, minutos: 0, recurso: 0, inva: 0, total: 0, unidadesSemValor: 0, minutosSemValor: 0 });
function somar(g, u, custo) {
  if (!custo) {
    g.unidadesSemValor++;
    g.minutosSemValor += u.minutos;
    return;
  }
  g.unidades++;
  g.minutos += u.minutos;
  g.recurso += custo.recurso;
  g.inva += custo.inva;
  g.total += custo.total;
}
// Os grupos na ordem do custo; os só sem valor no fim, pelas horas
const naOrdem = (mapa, nome) => [...mapa.values()].sort((a, b) => b.total - a.total || b.minutos - a.minutos || b.minutosSemValor - a.minutosSemValor || String(nome(a)).localeCompare(String(nome(b))));

// O custo por hora (centavos por hora) de um grupo; sem horas com valor, null (nunca zero)
export const custoPorHoraDe = g => (g.minutos ? Math.round((g.total * 60) / g.minutos) : null);

// A análise do período: os totais, por recurso, por categoria e por INVA (pelo insId; o nome é o da última unidade), as
// unidades sem valor, o que fica fora, e quantas das unidades que entram estão marcadas Pousou (a confiança do realizado)
export function analiseDoValor(dias, tabela, { hoje }) {
  const { entram, fora } = unidadesDoPeriodo(dias, { hoje });
  const total = grupo({});
  const porRecurso = new Map(), porCategoria = new Map(), porInva = new Map();
  const semValor = [];
  for (const u of entram) {
    const custo = custoDaUnidade(u, tabela);
    if (!custo) semValor.push(u);
    somar(total, u, custo);
    if (!porRecurso.has(u.r)) porRecurso.set(u.r, grupo({ r: u.r, eqType: u.eqType }));
    if (!porCategoria.has(u.categoria)) porCategoria.set(u.categoria, grupo({ categoria: u.categoria }));
    if (!porInva.has(u.insId)) porInva.set(u.insId, grupo({ insId: u.insId, nome: u.ins }));
    porInva.get(u.insId).nome = u.ins || porInva.get(u.insId).nome;
    for (const g of [porRecurso.get(u.r), porCategoria.get(u.categoria), porInva.get(u.insId)]) somar(g, u, custo);
  }
  const { unidades, minutos, recurso, inva, unidadesSemValor, minutosSemValor } = total;
  return {
    total: { unidades, minutos, recurso, inva, total: total.total, unidadesSemValor, minutosSemValor },
    custoPorHora: custoPorHoraDe(total),
    unidades: entram.length,
    pousou: entram.filter(u => u.pousou).length,
    porRecurso: naOrdem(porRecurso, g => g.r),
    porCategoria: naOrdem(porCategoria, g => g.categoria),
    porInva: naOrdem(porInva, g => g.insId),
    semValor,
    fora
  };
}

// O valor digitado em reais (com a vírgula decimal e o ponto dos milhares: "300", "300,50", "1.234,56", "R$ 80"), em
// centavos; o que não é um valor (ou passa do limite), null
export function centavosDoTexto(texto) {
  const r = /^\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?\s*$/.exec(String(texto ?? ''));
  if (!r) return null;
  const centavos = Number(r[1].replace(/\./g, '')) * 100 + Number((r[2] || '0').padEnd(2, '0'));
  return Number.isSafeInteger(centavos) && centavos <= LIMITE_DE_CENTAVOS ? centavos : null;
}

const milhares = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
// Reais na tela: "R$ 1.325" (sem os centavos quando são zero), "R$ 55,71"
export function reais(centavos) {
  const inteiros = Math.trunc(centavos / 100), resto = Math.abs(centavos % 100);
  return `${centavos < 0 ? '−' : ''}R$ ${milhares(Math.abs(inteiros))}${resto ? `,${String(resto).padStart(2, '0')}` : ''}`;
}
// Horas com um decimal: "10,0 h"
export const horasDoValor = minutos => `${numeroBr((minutos / 60).toFixed(1))} h`;
// A parte do todo, com um decimal: "90,9%"; sem o todo, null
export const porcentagem = (parte, todo) => (todo ? `${numeroBr(((parte / todo) * 100).toFixed(1))}%` : null);
