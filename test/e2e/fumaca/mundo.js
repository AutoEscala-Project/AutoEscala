// O mundo dos testes de fumaça: um dia de operação de tamanho real (dezenas de alunos, a frota inteira, 40 INVAs, o PP
// com o programa), aberto no modo local (o localStorage deste navegador) ou no compartilhado (o servidor Supabase falso,
// com duas contas: a Secretaria que registra e edita os pedidos e o Operador que opera a escala), e as invariantes que valem depois de cada passo:
// nenhum aluno em dois voos ao mesmo tempo, nenhum recurso ou INVA em dois voos ao mesmo tempo (no intervalo efetivo: o
// atrasado no horário novo; o atraso que invade outro voo só com o aviso "Atraso: …"), nenhum voo fora das faixas do INVA ou tocando uma pausa, nenhum
// voo num avião (ou na Sala Ground) indisponível na data nem além da revisão de 50 horas sem o conflito marcado (conferidos nos
// dados gravados da data, sem a regra do app), os pinos no lugar, o mapa (Por recurso e Por instrutor) igual à Lista, cada
// conflito uma vez nos avisos e nenhum num voo cancelado, cada pedido voando, esperando ou fora com o porquê (e nenhum
// cancelado voando), e cada gravação do dia com a entrada dela no Histórico (contadas uma a uma:
// as gravações que o servidor falso recebe, ou as do localStorage)
// O relógio das páginas é o de test/e2e/fixtures.js: ter 10/11/2026 12:00; a data aberta é amanhã, qua 11/11
import { expect } from '@playwright/test';
import { AMANHA, prepararContexto, vigiarErros, entrar, appPronto, abrirEscala } from '../fixtures.js';
import { criarSupabaseFalso, documentosAtuais, CONTAS } from '../supabase-falso.js';
import { estadoSintetico, FROTA_POR_TIPO } from '../../helpers/estado.js';
import { aluno } from '../../helpers/montar.js';
import { cursosIniciais, novoCurso } from '../../../js/programa.js';
import { MODELOS } from '../../../js/modelos-de-curso.js';
import { lerVoos, lerMapa, lerProcessamento, lerAvisos } from '../telas/operacao.js';

export { CONTAS };
export const DIA = AMANHA;

// Os alunos: Aluno 1000 a Aluno 10NN, sem voo marcado (a demanda vem dos pedidos); os seis primeiros no PP, com o
// programa. Pesos variados (55 a 95 kg) para o envelope dos C152. presos: os alunos que só podem decolar num horário (as
// limitações deles, { 1026: '08:20' }): sem lugar nele, esperam na lista de espera dele; o outro aluno vai para outro
// horário (Pedro, 30/11: o horário do pedido é a 1ª preferência)
export function mundo({ alunos = 36, presos = {}, extra = () => {} } = {}) {
  const estado = estadoSintetico();
  const limitacoes = id => {
    if (!Object.hasOwn(presos, id)) return {};
    const [h, m] = presos[id].split(':').map(Number);
    return { limitacoes: { horarios: [{ de: h * 60 + m, ate: h * 60 + m + 10 }] } };
  };
  estado.stu = Array.from({ length: alunos }, (_, i) => aluno(1000 + i, { fly: false }, { kg: 55 + ((i * 13) % 41), ...(i < 6 ? { curso: 'PP' } : {}), ...limitacoes(1000 + i) }));
  estado.nid = 1000 + alunos;
  extra(estado);
  return estado;
}

// O PP com o programa do modelo da ACPM (ids determinísticos), no lugar do PP vazio com que o banco começa
export function cursosDoMundo() {
  let n = 0;
  const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const pp = { ...novoCurso([], { sigla: 'PP', nome: 'Piloto Privado', modelo: MODELOS['pp-acpm'] }, uuid).curso, versao: 1 };
  return cursosIniciais().map(c => (c.sigla === 'PP' ? pp : c));
}

// Um pedido como o servidor (e a agenda deste navegador) o guarda: um Voo Local no C152 às 08:20 de amanhã. Não há
// aprovação (Pedro, 30/11): as colunas dela ficam no banco, vazias, e todo pedido não cancelado vai para a escala
export function pedido(id, alunoId, { data = DIA, ...extra } = {}) {
  return {
    id, data, aluno: alunoId, aluno_nome: `Aluno ${alunoId}`, missao: 'Voo Local', janela: 'horario', horario: '08:20', horario2: null, horas: 1, recurso: 'C152',
    observacao: null, registrado_por: 'Maria', registrado_em: `2026-11-10T13:${String(id % 60).padStart(2, '0')}:00.000Z`, conta: 'Secretaria de Teste', excecao: false,
    cancelada_em: null, cancelada_por: null, missao_do_curso: null, usuario: null, limite_confirmado_por: null, limite_confirmado_em: null,
    aprovada_em: null, aprovada_por: null, aprovada_usuario: null, aprovacao_retirada_em: null, aprovacao_retirada_por: null, aprovacao_retirada_usuario: null,
    editada_em: null, editada_por: null, editada_usuario: null,
    ...extra
  };
}

// Uma mistura realista de pedidos (os horários exatos da frota e das salas): locais e navegações nos C152, IFR nos C172,
// o Multimotor no PA-34 e o simulador, distribuídos pelos oito horários do dia. ids e alunos a partir dos dados
const MISTURA = [
  { missao: 'Voo Local', recurso: 'C152', horas: 1 },
  { missao: 'Navegação', recurso: 'C152', horas: 2 },
  { missao: 'Voo Local', recurso: 'C172', horas: 1 },
  { missao: 'IFR', recurso: 'C172', horas: 1.5 },
  { missao: 'Simulador', recurso: 'Sim. Mono', horas: 2 },
  { missao: 'Multimotor', recurso: 'PA-34', horas: 2 },
  { missao: 'Voo Local', recurso: 'C152', horas: 1.5 },
  { missao: 'Simulador', recurso: 'Sim. Multi', horas: 2 }
];
// Os horários de decolagem: os oito do dia (sem o das 16:20, para a navegação de 2 h pousar antes das 17:30) e, no
// PA-34, os de 30 em 30 minutos
const HORARIOS = ['06:30', '08:20', '10:10', '11:30', '12:40', '13:40', '14:30'];
const DO_PA34 = ['07:00', '08:30', '10:00', '11:30', '13:00', '14:00', '15:00'];
export function pedidosDoDia(n, { primeiroId = 1, primeiroAluno = 1000 } = {}) {
  return Array.from({ length: n }, (_, i) => {
    const m = MISTURA[i % MISTURA.length];
    const horario = (m.recurso === 'PA-34' ? DO_PA34 : HORARIOS)[(i * 3) % HORARIOS.length];
    return pedido(primeiroId + i, primeiroAluno + i, { ...m, horario });
  });
}

// A frota curta: quatro C152 na data (os outros indisponíveis; o PR-JPL, o acrobático, só voa Parafuso), com 45 h até a
// revisão cada um, e nove locais de 1 h, três em cada horário (06:30, 08:20 e 10:10; Aluno 1030 a 1038): um dos quatro voa
// três vezes, e em cada horário um fica livre. O resto do dia nos outros tipos
export const C152 = ['PP-LJV', 'PR-BTB', 'PR-IGU', 'PR-MLB'];
export const frotaCurta = ({ presos = {} } = {}) => mundo({
  alunos: 40, presos, extra: e => {
    for (const r of FROTA_POR_TIPO.C152) e.av[r] = C152.includes(r);
    e.horas = Object.fromEntries(C152.map(r => [r, 45]));
  }
});
export const pedidosDaFrotaCurta = () => [
  ...pedidosDoDia(16).filter(p => p.recurso !== 'C152'),
  ...['06:30', '08:20', '10:10'].flatMap((horario, k) => Array.from({ length: 3 }, (_, i) => pedido(100 + 3 * k + i, 1030 + 3 * k + i, { horario })))
];

// ———————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// O modo local: o cadastro, o dia, a agenda deste navegador e os cursos no localStorage antes do primeiro carregamento

export async function abrirLocal(page, { estado = mundo(), agenda = [], outrosDias = {}, url = './' } = {}) {
  const { documentos: { cadastro }, dias } = documentosAtuais(estado, DIA);
  const docs = {
    acpm4_cadastro: cadastro, [`acpm4_dia_${DIA}`]: dias[DIA], acpm4_agenda: agenda, acpm4_agenda_aprovacoes: '1', acpm4_agenda_aprovacoes_g: '1',
    acpm4_cursos: { cursos: cursosDoMundo(), alteracoes: [] }
  };
  for (const [data, outro] of Object.entries(outrosDias)) docs[`acpm4_dia_${data}`] = documentosAtuais(outro, data).dias[data];
  await page.addInitScript(json => {
    if (localStorage.getItem('acpm4_cadastro')) return;
    for (const [chave, valor] of Object.entries(JSON.parse(json))) localStorage.setItem(chave, typeof valor === 'string' ? valor : JSON.stringify(valor));
  }, JSON.stringify(docs));
  await page.addInitScript(registrarEscritasLocais);
  await page.goto(url);
  await appPronto(page);
}

// As gravações deste navegador contadas desde o primeiro carregamento (o teste que abre o app sem abrirLocal chama antes)
export const contarGravacoesLocais = page => page.addInitScript(registrarEscritasLocais);

// As gravações deste navegador, na ordem (window.__escritas, desde o carregamento da página): { tipo: 'dia', data } (o dia
// de uma data), { tipo: 'historico', data } (uma entrada do Histórico, a data dela) e { tipo: <a chave sem acpm4_> } (o
// cadastro, a agenda, os cursos…). Só as que o armazenamento aceitou
function registrarEscritasLocais() {
  if (window.__escritas) return;
  const escritas = [];
  Object.defineProperty(window, '__escritas', { value: escritas });
  const original = Storage.prototype.setItem;
  Storage.prototype.setItem = function (chave, valor) {
    original.call(this, chave, valor);
    if (this !== window.localStorage) return;
    const dia = /^acpm4_dia_(\d{4}-\d{2}-\d{2})$/.exec(chave);
    if (dia) escritas.push({ tipo: 'dia', data: dia[1] });
    else if (chave === 'acpm4_historico') {
      let data;
      try { data = JSON.parse(valor).at(-1).data; } catch { data = null; }
      escritas.push({ tipo: 'historico', data });
    } else if (chave.startsWith('acpm4_')) escritas.push({ tipo: chave.slice('acpm4_'.length) });
  };
}

// ———————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// O modo compartilhado: um servidor, um navegador (contexto) por conta

// agora: o relógio do servidor (o prazo da agenda; o padrão, o das páginas); servidor.acertarRelogio o muda depois
export function servidorDoMundo({ estado = mundo(), solicitacoes = [], outrosDias = {}, agora } = {}) {
  const docs = documentosAtuais(estado, DIA);
  for (const [data, outro] of Object.entries(outrosDias)) docs.dias[data] = documentosAtuais(outro, data).dias[data];
  const servidor = criarSupabaseFalso({ ...docs, cursos: cursosDoMundo(), ...(agora ? { agora: new Date(agora) } : {}) });
  servidor.solicitacoes.push(...solicitacoes);
  return servidor;
}

// Abre o app num navegador novo com a conta, no servidor dado. Devolve a página e os erros dela (a página não deve
// registrar nenhum: quem chama confere no fim, com fecharContas)
// agora: o relógio da página (o padrão, o de test/e2e/fixtures.js); statusEsperados e ignorar: os erros que o teste
// provoca de propósito (vigiarErros)
export async function abrirConta(browser, servidor, conta, { statusEsperados = [], ignorar = [], agora = null } = {}) {
  const context = await browser.newContext();
  await prepararContexto(context);
  if (agora) await context.clock.setFixedTime(new Date(agora));
  await servidor.instalar(context);
  const page = await context.newPage();
  const erros = vigiarErros(page, { statusEsperados, ignorar });
  await entrar(page, conta);
  return { context, page, erros };
}
export async function fecharContas(...contas) {
  for (const { context, erros } of contas) {
    expect(erros, 'a página não deve registrar erros').toEqual([]);
    await context.close();
  }
}

// ———————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// O que está gravado: o dia e o cadastro (no localStorage deste navegador, ou no servidor), os pedidos, o tamanho do
// Histórico e as gravações, na ordem (registro: { tipo: 'dia' | 'historico' | …, data }; no servidor, as chamadas que ele
// atendeu: 2xx)

export const fonteLocal = page => ({
  pagina: page,
  dia: (data = DIA) => page.evaluate(d => JSON.parse(localStorage.getItem(`acpm4_dia_${d}`) || 'null'), data),
  cadastro: () => page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_cadastro'))),
  historico: () => page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_historico') || '[]').length),
  pedidos: () => page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_agenda') || '[]')),
  registro: () => page.evaluate(() => (window.__escritas || []).slice()),
  emAndamento: async () => 0
});
// As funções do servidor que gravam alguma coisa (a vigia, as leituras, a contagem do calendário e o painel não)
export const FUNCOES_QUE_GRAVAM = ['salvar_dia', 'salvar_documento', 'registrar_historico', 'importar_historico', 'registrar_solicitacao', 'editar_solicitacao',
  'cancelar_solicitacao', 'registrar_resultado', 'salvar_curso', 'importar_cursos', 'salvar_dados_pessoais', 'criar_conta', 'excluir_conta'];
const TIPO_NO_REGISTRO = { salvar_dia: 'dia', registrar_historico: 'historico', salvar_documento: 'cadastro' };
// pagina: a do Operador (a que semGravacoes e soNoPedido deixam terminar o que começou), quando há uma
export const fonteDoServidor = (servidor, pagina = null) => ({
  pagina,
  dia: async (data = DIA) => (servidor.dias.get(data) || { conteudo: null }).conteudo,
  cadastro: async () => servidor.banco.get('cadastro').conteudo,
  historico: async () => servidor.historico.length,
  pedidos: async () => servidor.solicitacoes,
  registro: async () => servidor.requisicoes.filter(r => FUNCOES_QUE_GRAVAM.includes(r.funcao) && r.status >= 200 && r.status < 300)
    .map(r => ({ tipo: TIPO_NO_REGISTRO[r.funcao] || r.funcao, data: r.data })),
  // As chamadas que o servidor recebeu e ainda não respondeu
  emAndamento: async () => servidor.requisicoes.filter(r => r.status === null).length
});

// Dá às páginas a chance de gravar o que um passo deixou para depois: os timers dos próximos 2 s rodam (page.clock.runFor,
// sem esperar), cada página responde (o que já estava na fila do navegador roda antes), e as chamadas ao servidor que
// saíram terminam
async function deixarTerminar(fonte, paginas) {
  for (const p of paginas) {
    await p.clock.runFor(2000);
    await p.evaluate(() => new Promise(r => setTimeout(r, 0)));
  }
  await expect.poll(() => fonte.emAndamento(), { message: 'as chamadas ao servidor que saíram terminam' }).toBe(0);
}
const paginasDe = (fonte, paginas) => paginas || (fonte.pagina ? [fonte.pagina] : []);

// Cada gravação do dia nas gravações dadas tem a entrada dela no Histórico, da mesma data, depois dela (cada entrada conta
// para uma gravação só, a primeira que ainda não tem a sua): vazia, todas têm; senão, a frase do que falta
function gravacoesSemHistorico(eventos) {
  const usadas = new Set();
  const faltam = [];
  eventos.forEach((e, i) => {
    if (e.tipo !== 'dia') return;
    const j = eventos.findIndex((h, k) => k > i && !usadas.has(k) && h.tipo === 'historico' && h.data === e.data);
    if (j < 0) faltam.push(`a gravação nº ${i + 1} (o dia ${e.data}) sem a entrada no Histórico`);
    else usadas.add(j);
  });
  return faltam;
}

// Uma alteração do operador (acao): ela grava o dia ao menos uma vez, e cada gravação do dia deixa a entrada dela no
// Histórico (contadas uma a uma, nas gravações que o servidor recebeu ou o localStorage aceitou). entradas: quantas
// entradas a mais, exatamente (sem ela, ao menos uma por gravação)
export async function comHistorico(fonte, acao, { entradas = null } = {}) {
  const inicio = (await fonte.registro()).length;
  const antes = await fonte.historico();
  await acao();
  await expect.poll(async () => {
    const eventos = (await fonte.registro()).slice(inicio);
    if (!eventos.some(e => e.tipo === 'dia')) return ['nenhuma gravação do dia'];
    return gravacoesSemHistorico(eventos);
  }, { message: 'cada gravação do dia deve deixar a sua entrada no Histórico' }).toEqual([]);
  if (entradas !== null) await expect.poll(() => fonte.historico(), { message: `${entradas} entradas a mais no Histórico` }).toBe(antes + entradas);
}

// Uma gravação só no pedido (registrar ou editar numa data sem escala gravada, cancelar o pedido que ainda não estava no
// dia, registrar de novo para outra data): o pedido é gravado (no servidor, uma chamada da função dada que deu certo; neste
// navegador, a agenda), e o dia, não; nem o Histórico (o pedido guarda quem fez e quando: editada_por, cancelada_por). Conferido
// quando o pedido aparece e de novo depois de as páginas terem tido a chance de gravar o resto (deixarTerminar; paginas: as
// que fazem o passo, sem elas a da fonte)
export async function soNoPedido(fonte, acao, funcao, { paginas } = {}) {
  const inicio = (await fonte.registro()).length;
  const antes = await fonte.historico();
  await acao();
  await expect.poll(async () => (await fonte.registro()).slice(inicio).some(e => e.tipo === funcao || e.tipo === 'agenda'), { message: `o pedido gravado (${funcao})` }).toBe(true);
  for (const quando of ['quando o pedido é gravado', 'depois de as páginas terminarem']) {
    if (quando !== 'quando o pedido é gravado') await deixarTerminar(fonte, paginasDe(fonte, paginas));
    expect((await fonte.registro()).slice(inicio).filter(e => e.tipo === 'dia' || e.tipo === 'historico'), `o dia e o Histórico não mudam (${quando})`).toEqual([]);
    expect(await fonte.historico(), `nenhuma entrada no Histórico (${quando})`).toBe(antes);
  }
}

// Um passo que só lê (a vigia, a consulta do Gestor ou da TV, as exportações): nenhuma gravação, nenhuma entrada a mais no
// Histórico. A conferência roda no fim do passo e de novo depois de o app ter tido a chance de gravar (deixarTerminar: o
// que a página deixou num timer dos próximos 2 s, ou numa chamada ao servidor que ainda não voltou, já teria aparecido).
// paginas: as que fazem o passo (sem elas, a da fonte)
export async function semGravacoes(fonte, acao, { paginas } = {}) {
  const inicio = (await fonte.registro()).length;
  const antes = await fonte.historico();
  await acao();
  for (const quando of ['no fim do passo', 'depois de as páginas terminarem']) {
    if (quando !== 'no fim do passo') await deixarTerminar(fonte, paginasDe(fonte, paginas));
    expect((await fonte.registro()).slice(inicio), `um passo que só lê não grava nada (${quando})`).toEqual([]);
    expect(await fonte.historico(), `nem deixa entradas no Histórico (${quando})`).toBe(antes);
  }
}

// ———————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// As invariantes da escala à vista (a Lista e o mapa da Escala, os avisos da data) contra o que está gravado

const sobrepoe = (x, y) => x.a < y.b && y.a < x.b;
const minutos = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const INICIO_DAS_FAIXAS = 6 * 60 + 30;

// Por que o INVA (o que está gravado na data para ele: { on, faixas, pausas, aw }) não pode dar o voo [a, b): null, pode.
// A regra do C conferida nos dados, sem o código do app: ele vem; o voo começa numa faixa [de, ate) (o que começa antes das
// 06:30 começa às 06:30; o que termina até lá não pede faixa) e não toca nenhuma pausa. Sem as faixas gravadas, só o aw
// todo marcado (ou nenhum) vale o dia inteiro
function foraDasFaixas(gravado, a, b) {
  if (!gravado) return null;
  if (gravado.on === false) return 'o INVA não vem na data';
  const inicio = Math.max(a, INICIO_DAS_FAIXAS);
  if (b <= inicio) return null;
  let faixas = gravado.faixas;
  if (!Array.isArray(faixas)) {
    if (Array.isArray(gravado.aw) && !gravado.aw.every(v => v === true)) return 'a data não tem as faixas do INVA (só o aw)';
    faixas = [{ de: INICIO_DAS_FAIXAS, ate: 24 * 60 }];
  }
  const texto = l => l.map(f => `${hm(f.de)}–${hm(f.ate)}`).join(', ');
  if (!faixas.some(f => f.de <= inicio && inicio < f.ate)) return `começa fora das faixas (${texto(faixas)})`;
  const pausa = (gravado.pausas || []).find(p => a < p.ate && p.de < b);
  return pausa ? `toca a pausa ${texto([pausa])}` : null;
}

// As violações (uma frase cada; vazia: tudo certo). A escala é lida da Lista (abre a Escala na Lista) e do mapa (as duas
// vistas, de volta à Lista no fim; mapa: false não lê o mapa). Os voos cancelados não ocupam ninguém; o voo que o app marca
// "em conflito" é mostrado como tal ao operador e fica fora das conferências de sobreposição e das faixas (ele já avisa: o
// aviso dele é conferido). A volta do Noturno de ontem ocupa o aluno, o avião e o INVA até "livres às"
export async function violacoes(page, fonte, { data = DIA, mapa = true } = {}) {
  await abrirEscala(page);
  const voos = await lerVoos(page);
  const avisos = await lerAvisos(page);
  const [dia, cadastro] = [await fonte.dia(data), await fonte.cadastro()];
  const insPorNome = new Map(cadastro.ins.map(x => [x.nm, x]));
  const ativos = voos.filter(v => !v.cancelado).map(v => {
    const volta = v.missao.match(/volta de BH · livres às (\d\d:\d\d)/);
    return volta ? { ...v, b: minutos(volta[1]), eb: minutos(volta[1]), volta: true } : v;
  });
  const limpos = ativos.filter(v => !v.conflito);
  const erros = [];
  const nome = v => `${v.aluno} ${v.inicio}–${v.fim} ${v.recurso} ${v.instrutor}`;
  // O mesmo voo de turma (a turma de Ground repete o horário, a sala e o INVA) conta uma vez para o recurso e o INVA
  const unicos = [...new Map(limpos.map(v => [`${v.a}|${v.b}|${v.recurso}|${v.instrutor}|${v.missao}`, v])).values()];
  // Cada voo ocupa o intervalo efetivo (o atrasado, o horário novo; o horário da escala dele fica livre: fora da escala
  // aprovada, o motor põe outro voo ali). Dois voos do mesmo aluno, recurso ou INVA que se cobrem são uma violação; o
  // atraso que invade o voo seguinte só com o aviso dele ("Atraso: a nova decolagem às 10:40 (pouso às 11:40) se sobrepõe
  // ao voo das 11:30 de Aluno 1001: …")
  const efetivo = v => ({ a: v.ea, b: v.eb });
  const avisado = (x, y) => [[x, y], [y, x]].some(([atrasado, outro]) => atrasado.ea !== atrasado.a
    && avisos.some(av => av.texto.includes(`Atraso: a nova decolagem às ${hm(atrasado.ea)}`) && av.texto.includes(`de ${outro.aluno}`)));
  const pares = (lista, chave, oQue) => {
    for (let i = 0; i < lista.length; i++) {
      for (let j = i + 1; j < lista.length; j++) {
        const [x, y] = [lista[i], lista[j]];
        if (!chave(x) || chave(x) !== chave(y) || !sobrepoe(efetivo(x), efetivo(y))) continue;
        const atraso = x.ea !== x.a || y.ea !== y.a;
        if (!atraso) erros.push(`${oQue} ${chave(x)} em dois voos: ${nome(x)} e ${nome(y)}`);
        else if (!avisado(x, y)) erros.push(`o atraso põe o ${oQue} ${chave(x)} em dois voos sem o aviso: ${nome(x)} (efetivo ${hm(x.ea)}–${hm(x.eb)}) e ${nome(y)} (efetivo ${hm(y.ea)}–${hm(y.eb)})`);
      }
    }
  };
  pares(limpos, v => v.aluno, 'aluno');
  pares(unicos.filter(v => v.recurso !== 'Sala Ground'), v => v.recurso, 'recurso');
  pares(unicos, v => v.instrutor, 'INVA');
  // As faixas e as pausas do INVA gravadas na data (C), conferidas nos dados
  for (const v of unicos.filter(x => !x.volta)) {
    const x = insPorNome.get(v.instrutor);
    if (!x) { erros.push(`INVA fora do cadastro: ${nome(v)}`); continue; }
    const motivo = foraDasFaixas((dia.ins || {})[x.id], v.a, v.b);
    if (motivo) erros.push(`voo fora das faixas ou numa pausa de ${x.nm} (${motivo}): ${nome(v)}`);
  }
  // Os aviões (e a Sala Ground) da data, conferidos nos dados gravados: nenhum voo sem conflito num recurso indisponível
  // (dia.av[r] === false) nem além da revisão de 50 horas (dia.horas[r]: as horas desde a última revisão, no início do dia;
  // os voos sem conflito do avião somam no máximo o que falta para as 50 h). A volta do Noturno de ontem fica de fora (é o
  // voo de ontem)
  const av = dia.av || {};
  for (const v of unicos.filter(x => !x.volta)) {
    const r = v.recurso === 'Sala Ground' ? 'SALA-GROUND' : v.recurso;
    if (av[r] === false) erros.push(`voo sem conflito num recurso indisponível na data (${r}): ${nome(v)}`);
  }
  for (const [r, desde] of Object.entries(dia.horas || {})) {
    if (typeof desde !== 'number') continue;
    const doAviao = unicos.filter(v => !v.volta && v.recurso === r);
    const voadas = doAviao.reduce((total, v) => total + (v.b - v.a) / 60, 0);
    if (voadas > 50 - desde + 1e-9) erros.push(`o ${r} voa ${voadas} h sem conflito, e faltam ${Math.round((50 - desde) * 10) / 10} h para a revisão de 50 horas: ${doAviao.map(nome).join('; ')}`);
  }
  // Os pinos (os voos fixos) no lugar: o horário, o recurso (menos a sala de Ground) e o INVA do pino
  const porChave = new Map(voos.map(v => [v.fKey, v]));
  for (const [fKey, p] of Object.entries(dia.fixos || {})) {
    const v = porChave.get(fKey);
    if (!v) { erros.push(`o voo fixo ${fKey} sumiu da escala`); continue; }
    const x = insPorNome.get(v.instrutor);
    if (v.a !== p.a || (p.r !== 'SALA-GROUND' && v.recurso !== p.r) || (x && x.id !== p.insId)) erros.push(`o voo fixo ${fKey} saiu do pino (${p.a}, ${p.r}, ${p.insId}): ${nome(v)}`);
  }
  // Os conflitos nos avisos da data: cada voo em conflito uma vez (o item com as Sugestões dele), nenhum num voo cancelado
  // ou num que a Lista não marca
  const deConflito = avisos.filter(av => av.grupo === 'conflitos');
  for (const v of ativos.filter(x => x.conflito)) {
    const n = deConflito.filter(av => av.reparo === v.fKey).length;
    if (n !== 1) erros.push(`o conflito de ${nome(v)} aparece ${n} vezes nos avisos`);
  }
  for (const av of deConflito) {
    const v = porChave.get(av.reparo);
    if (!v) erros.push(`aviso de conflito sem o voo na escala: ${av.texto}`);
    else if (v.cancelado) erros.push(`aviso de conflito num voo cancelado: ${av.texto}`);
    else if (!v.conflito) erros.push(`aviso de conflito num voo que a Lista não marca: ${av.texto}`);
  }
  if (mapa) erros.push(...await violacoesDoMapa(page, voos, { aprovada: Boolean(dia.aprovacao) }));
  return erros;
}

// O mapa contra a Lista: cada voo que não foi cancelado é uma barra na linha do recurso dele (Por recurso) e na do INVA dele
// (Por instrutor), no mesmo horário (fora da escala aprovada, o atrasado no horário novo: C9); cada barra é um voo da Lista;
// e, em cada linha do mapa, nenhuma barra de voo sem conflito cobre outra (lido do mapa, sem a Lista). aprovada: a data
// está aprovada (o atrasado fica no horário da escala: ninguém vai para o horário que ele deixou)
async function violacoesDoMapa(page, voos, { aprovada }) {
  const erros = [];
  const porRecurso = await lerMapa(page, 'eq');
  const porInstrutor = await lerMapa(page, 'ins');
  await abrirEscala(page);
  const porChave = new Map(voos.map(v => [v.fKey, v]));
  // A volta do Noturno de ontem: a barra dela tem a chave do voo de ontem
  const voltas = voos.filter(v => /volta de BH/.test(v.missao));
  // A barra do voo: a da chave dele, ou a da turma de Ground (a chave da turma; os alunos no texto da barra)
  const temOAluno = (b, aluno) => new RegExp(`(^|[ ,·:])${aluno}($|[ ,·])`).test(`${b.t1} · ${b.t2}`);
  const barraDe = (linhas, linha, v) => linhas.filter(linha).flatMap(l => l.barras).find(b => b.chave === v.fKey || (b.a === v.a && temOAluno(b, v.aluno)));
  for (const v of voos.filter(x => !x.cancelado && x.fKey && !/volta de BH/.test(x.missao))) {
    const r = barraDe(porRecurso, l => l.chave === v.recurso || l.rotulo === v.recurso, v);
    if (!r) erros.push(`o mapa Por recurso não tem ${v.aluno} (${v.fKey}) na linha de ${v.recurso}`);
    else if (aprovada ? r.a !== v.a || r.b !== v.b : r.a !== v.ea || r.b !== v.eb) erros.push(`o mapa Por recurso tem ${v.aluno} às ${r.inicio}–${r.fim}, e a Lista, às ${aprovada ? `${v.inicio}–${v.fim}` : `${v.ea}–${v.eb} (minutos)`}`);
    if (!barraDe(porInstrutor, l => l.rotulo === v.instrutor, v)) erros.push(`o mapa Por instrutor não tem ${v.aluno} (${v.fKey}) na linha de ${v.instrutor}`);
  }
  for (const [vista, linhas] of [['Por recurso', porRecurso], ['Por instrutor', porInstrutor]]) {
    for (const l of linhas) {
      for (const b of l.barras) {
        if (/^\d+_\d+_\d+$/.test(b.chave) && !porChave.has(b.chave) && !voltas.some(v => `${b.t1} ${b.t2}`.includes(v.aluno))) erros.push(`o mapa ${vista} tem um voo que a Lista não tem: ${b.t1} ${b.t2}`);
      }
      const ativas = l.barras.filter(b => b.status !== 'Cancelado' && !(porChave.get(b.chave) || {}).conflito);
      for (let i = 0; i < ativas.length; i++) {
        for (let j = i + 1; j < ativas.length; j++) {
          const [x, y] = [ativas[i], ativas[j]];
          if (x.a < y.b && y.a < x.b && l.chave !== 'SALA-GROUND') erros.push(`o mapa ${vista} põe dois voos juntos na linha de ${l.rotulo}: ${x.t1} e ${y.t1}`);
        }
      }
    }
  }
  return erros;
}

// Os pedidos da data (os gravados) contra o que o operador vê: cada pedido não cancelado voa (uma linha da Lista,
// também a cancelada pelo status, com o motivo), espera ("Em espera às 08:20 · 1º" no Processamento) ou ficou fora com o
// porquê ("Não coube na escala: …", ou tirado pelo operador); o "Na escala" do Processamento é o horário da Lista; nenhum
// pedido cancelado voa (fora o voo em andamento, que fica), a não ser que o aluno tenha outro pedido. O que o Processamento já diz que espera "Atualizar a escala" vale (a mudança feita em outro
// computador). Abre o Processamento e volta à Escala
export async function violacoesDosPedidos(page, fonte, { data = DIA } = {}) {
  const pedidos = (await fonte.pedidos()).filter(p => p.data === data);
  await abrirEscala(page);
  const voos = await lerVoos(page);
  const linhas = await lerProcessamento(page);
  await abrirEscala(page);
  const erros = [];
  const ativo = p => !p.cancelada_em;
  const vale = new Set(pedidos.filter(ativo).map(p => p.aluno_nome));
  for (const p of pedidos) {
    const doAluno = voos.filter(v => v.aluno === p.aluno_nome);
    const linha = linhas.find(l => l.nome === p.aluno_nome && !l.apagado) || linhas.find(l => l.nome === p.aluno_nome);
    const situacao = linha ? linha.situacao : '(sem linha no Processamento)';
    // O que o app já diz ao operador que falta fazer ("sai com Atualizar a escala", "Entra com Atualizar a escala") ou que
    // fica de propósito (o voo em andamento, "o voo fica na escala: …")
    const avisado = /sai com Atualizar a escala|^Entra com Atualizar a escala$|o voo fica na escala|marque Pousou ou Cancelado/.test(situacao);
    if (!ativo(p)) {
      const voa = doAluno.filter(v => !v.cancelado && !['Atrasado', 'Em Voo', 'Pousou'].includes(v.status));
      if (voa.length && !vale.has(p.aluno_nome) && !avisado) erros.push(`${p.aluno_nome} (pedido ${p.id}, cancelado) voa às ${voa[0].inicio}`);
      continue;
    }
    if (doAluno.length) {
      const [, inicio] = situacao.match(/^Na escala (\d\d:\d\d)/) || [];
      if (inicio && !doAluno.some(v => v.inicio === inicio)) erros.push(`${p.aluno_nome}: o Processamento diz "${situacao}", e a Lista, ${doAluno.map(v => v.inicio).join(', ')}`);
      if (doAluno.every(v => v.cancelado) && !doAluno.some(v => v.detalhe)) erros.push(`${p.aluno_nome}: o voo cancelado sem o motivo`);
      continue;
    }
    if (!avisado && !/^(Em espera às \d\d:\d\d · \d+º|Não coube na escala: .+|Tirado da escala( nesta data)?|Tirado desta data antes: Trazer de volta)$/.test(situacao)) {
      erros.push(`${p.aluno_nome} (pedido ${p.id}) não voa, não espera e não diz por quê: ${situacao}`);
    }
  }
  return erros;
}

// As invariantes da escala e, com pedidos (o padrão), as dos pedidos da data
export async function conferirInvariantes(page, fonte, { pedidos = true, ...opcoes } = {}) {
  expect(await violacoes(page, fonte, opcoes), 'as invariantes da escala').toEqual([]);
  if (pedidos) expect(await violacoesDosPedidos(page, fonte, opcoes), 'os pedidos da data').toEqual([]);
}
export async function conferirPedidos(page, fonte, opcoes) {
  expect(await violacoesDosPedidos(page, fonte, opcoes), 'os pedidos da data').toEqual([]);
}

// Logo depois de aprovar a data: cada voo da escala (a Lista, também o cancelado; sem a volta do Noturno de ontem) é um voo
// fixo gravado, e nenhum outro, e a Lista marca cada um que não foi cancelado com o pino
export async function conferirPinosDaAprovacao(page, fonte, { data = DIA } = {}) {
  await abrirEscala(page);
  const voos = (await lerVoos(page)).filter(v => v.fKey && !/volta de BH/.test(v.missao));
  expect(Object.keys((await fonte.dia(data)).fixos || {}).sort(), 'aprovada a data, cada voo da escala é um voo fixo').toEqual([...new Set(voos.map(v => v.fKey))].sort());
  expect(voos.filter(v => !v.cancelado && !v.fixo).map(v => v.aluno), 'e a Lista marca cada um com o pino').toEqual([]);
}

// ———————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// O Operador num dos dois modos, com o mesmo jeito de ler: { o: a página, fonte, pedidos(): os pedidos guardados (no
// servidor, ou na agenda deste navegador), fechar() }. No compartilhado, servidor também

export const MODOS = ['local', 'compartilhado'];
export async function abrirOperador({ modo, browser, page, estado = mundo(), pedidos = [], outrosDias = {} }) {
  if (modo === 'local') {
    await abrirLocal(page, { estado, agenda: pedidos, outrosDias });
    return {
      o: page, fonte: fonteLocal(page), fechar: async () => {},
      pedidos: () => page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_agenda') || '[]'))
    };
  }
  const servidor = servidorDoMundo({ estado, solicitacoes: pedidos, outrosDias });
  const conta = await abrirConta(browser, servidor, CONTAS.operador);
  return { o: conta.page, servidor, fonte: fonteDoServidor(servidor, conta.page), fechar: () => fecharContas(conta), pedidos: async () => servidor.solicitacoes };
}
// O id do pedido (não cancelado) do aluno
export const idDoPedido = async (operador, alunoId) => (await operador.pedidos()).find(p => p.aluno === alunoId && !p.cancelada_em).id;

// Os alunos (ids) presos ao mesmo horário ('08:20'): { 1026: '08:20', … }
export const presosAs = (horario, ids) => Object.fromEntries(ids.map(id => [id, horario]));
