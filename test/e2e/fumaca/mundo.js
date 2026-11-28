// O mundo dos testes de fumaça: um dia de operação de tamanho real (dezenas de alunos, a frota inteira, 40 INVAs, o PP
// com o programa), aberto no modo local (o localStorage deste navegador) ou no compartilhado (o servidor Supabase falso,
// com duas contas: a Secretaria que registra e o Operador que aprova), e as invariantes que valem depois de cada passo:
// nenhum aluno em dois voos ao mesmo tempo, nenhum recurso ou INVA em dois voos ao mesmo tempo, nenhum voo fora das faixas
// do INVA ou tocando uma pausa, os pinos no lugar, e o Histórico com uma entrada a mais para cada gravação.
// O relógio das páginas é o de test/e2e/fixtures.js: ter 10/11/2026 12:00; a data aberta é amanhã, qua 11/11
import { expect } from '@playwright/test';
import { AMANHA, prepararContexto, vigiarErros, entrar, appPronto, abrirEscala } from '../fixtures.js';
import { criarSupabaseFalso, documentosAtuais, CONTAS } from '../supabase-falso.js';
import { estadoSintetico } from '../../helpers/estado.js';
import { aluno } from '../../helpers/montar.js';
import { cursosIniciais, novoCurso } from '../../../js/programa.js';
import { MODELOS } from '../../../js/modelos-de-curso.js';
import { faixasDe, disponivelPara } from '../../../js/disponibilidade.js';
import { lerVoos } from '../telas/operacao.js';

export { CONTAS };
export const DIA = AMANHA;

// Os alunos: Aluno 1000 a Aluno 10NN, sem voo marcado (a demanda vem dos pedidos); os seis primeiros no PP, com o
// programa. Pesos variados (55 a 95 kg) para o envelope dos C152
export function mundo({ alunos = 36, extra = () => {} } = {}) {
  const estado = estadoSintetico();
  estado.stu = Array.from({ length: alunos }, (_, i) => aluno(1000 + i, { fly: false }, { kg: 55 + ((i * 13) % 41), ...(i < 6 ? { curso: 'PP' } : {}) }));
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

// Um pedido como o servidor (e a agenda deste navegador) o guarda: um Voo Local no C152 às 08:20 de amanhã, aprovado, por
// padrão. aprovado: false, aguardando a aprovação
export function pedido(id, alunoId, { aprovado = true, data = DIA, ...extra } = {}) {
  return {
    id, data, aluno: alunoId, aluno_nome: `Aluno ${alunoId}`, missao: 'Voo Local', janela: 'horario', horario: '08:20', horario2: null, horas: 1, recurso: 'C152',
    observacao: null, registrado_por: 'Maria', registrado_em: `2026-11-10T13:${String(id % 60).padStart(2, '0')}:00.000Z`, conta: 'Secretaria de Teste', excecao: false,
    cancelada_em: null, cancelada_por: null, missao_do_curso: null, usuario: null, limite_confirmado_por: null, limite_confirmado_em: null,
    aprovada_em: aprovado ? '2026-11-10T14:30:00.000Z' : null, aprovada_por: aprovado ? 'Operador de Teste' : null, aprovada_usuario: null,
    aprovacao_retirada_em: null, aprovacao_retirada_por: null, aprovacao_retirada_usuario: null,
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
export function pedidosDoDia(n, { primeiroId = 1, primeiroAluno = 1000, aprovado = () => true } = {}) {
  return Array.from({ length: n }, (_, i) => {
    const m = MISTURA[i % MISTURA.length];
    const horario = (m.recurso === 'PA-34' ? DO_PA34 : HORARIOS)[(i * 3) % HORARIOS.length];
    return pedido(primeiroId + i, primeiroAluno + i, { ...m, horario, aprovado: aprovado(i) });
  });
}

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
  await page.goto(url);
  await appPronto(page);
}

// ———————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// O modo compartilhado: um servidor, um navegador (contexto) por conta

export function servidorDoMundo({ estado = mundo(), solicitacoes = [], outrosDias = {} } = {}) {
  const docs = documentosAtuais(estado, DIA);
  for (const [data, outro] of Object.entries(outrosDias)) docs.dias[data] = documentosAtuais(outro, data).dias[data];
  const servidor = criarSupabaseFalso({ ...docs, cursos: cursosDoMundo() });
  servidor.solicitacoes.push(...solicitacoes);
  return servidor;
}

// Abre o app num navegador novo com a conta, no servidor dado. Devolve a página e os erros dela (a página não deve
// registrar nenhum: quem chama confere no fim, com fecharContas)
export async function abrirConta(browser, servidor, conta, { statusEsperados = [] } = {}) {
  const context = await browser.newContext();
  await prepararContexto(context);
  await servidor.instalar(context);
  const page = await context.newPage();
  const erros = vigiarErros(page, { statusEsperados });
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
// O que está gravado: o dia e o cadastro (no localStorage deste navegador, ou no servidor) e o tamanho do Histórico

export const fonteLocal = page => ({
  dia: (data = DIA) => page.evaluate(d => JSON.parse(localStorage.getItem(`acpm4_dia_${d}`) || 'null'), data),
  cadastro: () => page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_cadastro'))),
  historico: () => page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_historico') || '[]').length)
});
export const fonteDoServidor = servidor => ({
  dia: async (data = DIA) => (servidor.dias.get(data) || { conteudo: null }).conteudo,
  cadastro: async () => servidor.banco.get('cadastro').conteudo,
  historico: async () => servidor.historico.length
});

// Uma gravação: o passo (acao) e o Histórico com pelo menos uma entrada a mais depois dele
export async function comHistorico(fonte, acao) {
  const antes = await fonte.historico();
  await acao();
  await expect.poll(() => fonte.historico(), { message: 'a gravação deve deixar uma entrada no Histórico' }).toBeGreaterThan(antes);
}

// ———————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// As invariantes da escala à vista (a Lista da Escala) contra o que está gravado

const sobrepoe = (x, y) => x.a < y.b && y.a < x.b;
const minutos = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

// As violações (uma frase cada; vazia: tudo certo). A escala é lida da Lista (abre a Escala na Lista). Os voos cancelados
// não ocupam ninguém; o voo que o app marca "em conflito" é mostrado como tal ao operador e fica fora das conferências de
// sobreposição e das faixas (ele já avisa). A volta do Noturno de ontem ocupa o aluno, o avião e o INVA até "livres às"
export async function violacoes(page, fonte, { data = DIA } = {}) {
  await abrirEscala(page);
  const voos = await lerVoos(page);
  const [dia, cadastro] = [await fonte.dia(data), await fonte.cadastro()];
  const insPorNome = new Map(cadastro.ins.map(x => [x.nm, x]));
  const ativos = voos.filter(v => !v.cancelado).map(v => {
    const volta = v.missao.match(/volta de BH · livres às (\d\d:\d\d)/);
    return volta ? { ...v, b: minutos(volta[1]), volta: true } : v;
  });
  const limpos = ativos.filter(v => !v.conflito);
  const erros = [];
  const nome = v => `${v.aluno} ${v.inicio}–${v.fim} ${v.recurso} ${v.instrutor}`;
  // O mesmo voo de turma (a turma de Ground repete o horário, a sala e o INVA) conta uma vez para o recurso e o INVA
  const unicos = [...new Map(limpos.map(v => [`${v.a}|${v.b}|${v.recurso}|${v.instrutor}|${v.missao}`, v])).values()];
  const pares = (lista, chave, oQue) => {
    for (let i = 0; i < lista.length; i++) {
      for (let j = i + 1; j < lista.length; j++) {
        const [x, y] = [lista[i], lista[j]];
        if (chave(x) && chave(x) === chave(y) && sobrepoe(x, y)) erros.push(`${oQue} ${chave(x)} em dois voos: ${nome(x)} e ${nome(y)}`);
      }
    }
  };
  pares(limpos, v => v.aluno, 'aluno');
  pares(unicos.filter(v => v.recurso !== 'Sala Ground'), v => v.recurso, 'recurso');
  pares(unicos, v => v.instrutor, 'INVA');
  // As faixas e as pausas do INVA na data (C): o voo começa numa faixa e não toca nenhuma pausa
  for (const v of unicos.filter(x => !x.volta)) {
    const x = insPorNome.get(v.instrutor);
    if (!x) { erros.push(`INVA fora do cadastro: ${nome(v)}`); continue; }
    const d = (dia.ins || {})[x.id];
    const disponibilidade = { on: d ? d.on !== false : true, ...faixasDe(d) };
    if (!disponivelPara(disponibilidade, v.a, v.b)) erros.push(`voo fora das faixas ou numa pausa de ${x.nm}: ${nome(v)}`);
  }
  // Os pinos (os voos fixos) no lugar: o horário, o recurso (menos a sala de Ground) e o INVA do pino
  const porChave = new Map(voos.map(v => [v.fKey, v]));
  for (const [fKey, p] of Object.entries(dia.fixos || {})) {
    const v = porChave.get(fKey);
    if (!v) { erros.push(`o voo fixo ${fKey} sumiu da escala`); continue; }
    const x = insPorNome.get(v.instrutor);
    if (v.a !== p.a || (p.r !== 'SALA-GROUND' && v.recurso !== p.r) || (x && x.id !== p.insId)) erros.push(`o voo fixo ${fKey} saiu do pino (${p.a}, ${p.r}, ${p.insId}): ${nome(v)}`);
  }
  return erros;
}
export async function conferirInvariantes(page, fonte, opcoes) {
  expect(await violacoes(page, fonte, opcoes), 'as invariantes da escala').toEqual([]);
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
  return { o: conta.page, servidor, fonte: fonteDoServidor(servidor), fechar: () => fecharContas(conta), pedidos: async () => servidor.solicitacoes };
}
// O id do pedido (não cancelado) do aluno
export const idDoPedido = async (operador, alunoId) => (await operador.pedidos()).find(p => p.aluno === alunoId && !p.cancelada_em).id;
