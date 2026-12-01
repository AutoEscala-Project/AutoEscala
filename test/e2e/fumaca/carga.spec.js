// Fumaça: a carga. Um dia com 60 pedidos no modo compartilhado (64 alunos, a frota inteira, 40 INVAs): o tempo do motor (na
// página: "Atualizar a escala" até a resposta; fora dela: runAllocationEngine no dia gravado) e a resposta da página (abrir
// cada tela, a tarefa mais longa do navegador). E um ano de escalas gravadas (C18: todos os dias de operação de 2026 antes
// de hoje, cada um com uma escala de tamanho real): abrir o app, mudar o mês do calendário, abrir uma data passada, INVAs
// (as horas da lei do ano inteiro, horas_dos_instrutores, conferidas no detalhe de um INVA) e a Análise (o antigo BI). Cada medida tem um orçamento com folga para a máquina do
// CI; as medidas vão para as anotações do teste (o relatório) e para a saída
import { performance } from 'node:perf_hooks';
import { test, expect, irPara, atualizarAEscala, aprovar, abrirEscala, escolherNoCalendario, trilho, mudarData, dataAberta, abrirInstrutor, secaoDoInstrutor } from '../fixtures.js';
import { lerVoos } from '../telas/operacao.js';
import { DIA, CONTAS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, conferirInvariantes } from './mundo.js';
import { documentosAtuais } from '../supabase-falso.js';
import { estadoSintetico } from '../../helpers/estado.js';
import { comExemplo } from '../../helpers/exemplo.js';
import { juntar } from '../../../js/dias.js';
import { montarComOAlmoco, runAllocationEngine } from '../../../js/engine.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

// Os orçamentos, em ms (as medidas locais ficam bem abaixo; ver o corpo do PR)
// No CI (o runner do GitHub, mais lento e dividido), as medidas do navegador têm o dobro de folga: a tarefa mais longa
// passou de 2134 ms numa rodada e de menos de 900 ms aqui (#131), e a fumaça também decide a publicação
const FOLGA_DO_CI = process.env.CI ? 2 : 1;
const ORCAMENTO = {
  atualizar: 4000 * FOLGA_DO_CI, motorFora: 1500 * FOLGA_DO_CI, tela: 2500 * FOLGA_DO_CI, aprovar: 3000 * FOLGA_DO_CI,
  tarefaMaisLonga: 2000 * FOLGA_DO_CI, abrir: 6000 * FOLGA_DO_CI
};

// As vezes que a busca do almoço monta a escala do dia de 60 pedidos: o trabalho do motor, que não depende da máquina (a
// folga do tempo no CI esconde o motor que trabalha o dobro). Eram 115 com o horário do pedido duro; com ele como a
// preferência (Pedro, 30/11), são 234: os 4 pedidos que antes esperavam na lista de espera voam em outro horário, e a busca
// do almoço arruma o dia com eles (um INVA a menos sem almoço). O orçamento fica perto do trabalho de agora
const MONTAGENS = 250;

test('carga: 60 pedidos no modo compartilhado: o tempo do motor e a resposta da página cabem no orçamento', async ({ browser }) => {
  test.setTimeout(90_000);
  const servidor = servidorDoMundo({ estado: mundo({ alunos: 64 }), solicitacoes: pedidosDoDia(60) });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const o = operador.page;
  // As tarefas longas do navegador (mais de 50 ms), da página aberta em diante
  await o.evaluate(() => {
    window.__tarefas = [];
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__tarefas.push(e.duration); }).observe({ type: 'longtask', buffered: true });
  });
  const medidas = {};
  const medir = async (nome, passo) => { const t = performance.now(); await passo(); medidas[nome] = Math.round(performance.now() - t); };

  await medir('atualizar', () => atualizarAEscala(o));
  await medir('telaEscala', () => abrirEscala(o));
  const voos = await lerVoos(o);
  expect(voos.length).toBeGreaterThanOrEqual(50);
  // Antes de aprovar: na data aprovada, o motor só confere os fixos
  const paraAprovar = juntar(await fonte.cadastro(), await fonte.dia());
  const inicio = performance.now();
  const { montagens } = montarComOAlmoco(paraAprovar);
  Object.assign(medidas, { montagens, motorAntesDeAprovar: Math.round(performance.now() - inicio) });
  await conferirInvariantes(o, fonte);
  for (const tela of ['age', 'proc', 'ins', 'rec', 'alu']) await medir(`tela-${tela}`, () => irPara(o, tela));
  await abrirEscala(o);
  await medir('aprovar', () => aprovar(o));
  await conferirInvariantes(o, fonte);

  // O motor fora da página, no dia gravado (a média de cinco rodadas)
  const estado = juntar(await fonte.cadastro(), await fonte.dia());
  const t = performance.now();
  for (let i = 0; i < 5; i++) runAllocationEngine(estado);
  medidas.motorFora = Math.round((performance.now() - t) / 5);
  medidas.tarefaMaisLonga = Math.round(Math.max(0, ...await o.evaluate(() => window.__tarefas)));
  medidas.voos = voos.length;

  test.info().annotations.push({ type: 'medidas', description: JSON.stringify(medidas) });
  console.log('carga (60 pedidos):', JSON.stringify(medidas));
  expect(medidas.atualizar, '"Atualizar a escala" com 60 pedidos').toBeLessThan(ORCAMENTO.atualizar);
  expect(medidas.montagens, 'as montagens da busca do almoço').toBeLessThanOrEqual(MONTAGENS);
  expect(medidas.motorFora, 'o motor no dia de 60 pedidos').toBeLessThan(ORCAMENTO.motorFora);
  expect(medidas.aprovar, 'aprovar a data').toBeLessThan(ORCAMENTO.aprovar);
  for (const [nome, ms] of Object.entries(medidas).filter(([n]) => n.startsWith('tela'))) expect(ms, `abrir ${nome}`).toBeLessThan(ORCAMENTO.tela);
  expect(medidas.tarefaMaisLonga, 'a tarefa mais longa do navegador').toBeLessThan(ORCAMENTO.tarefaMaisLonga);
  await fecharContas(operador);
});

// Os dias de operação de 2026 antes de hoje (10/11; sem os domingos), cada um com a escala do dia de exemplo (a mesma, na
// data de cada um), como o app a grava
function umAnoDeEscalas() {
  const estado = comExemplo(estadoSintetico());
  // Sem o Noturno (ele faz a volta de BH no dia seguinte, e a escala de cada data teria de ter a volta da véspera)
  for (const s of estado.stu) {
    if (s.mis === 'Noturno') s.fly = false;
    s.extra = (s.extra || []).filter(x => x.mis !== 'Noturno');
  }
  // A escala como o app a faz: o motor no estado do cadastro e do dia gravados (juntar)
  const { documentos: { cadastro }, dias: { [DIA]: dia } } = documentosAtuais(estado, DIA);
  const escala = runAllocationEngine(juntar(cadastro, dia));
  const dias = {};
  for (let t = Date.parse('2026-01-02T12:00:00Z'); t < Date.parse('2026-11-10T12:00:00Z'); t += 864e5) {
    const data = new Date(t).toISOString().slice(0, 10);
    if (new Date(t).getUTCDay() === 0) continue;
    dias[data] = { ...documentosAtuais(estado, data).dias[data], resultado: { ...escala, data } };
  }
  return { estado, dias, escala };
}

// As horas de voo (só avião) de cada INVA numa escala, somadas aqui, sem a regra do app
const AVIOES = ['C152', 'C172', 'PA-34'];
function horasPorInstrutor(out) {
  const horas = {};
  for (const x of out.filter(o => AVIOES.includes(o.eqType))) horas[x.insId] = (horas[x.insId] || 0) + x.h;
  return horas;
}

test('carga (C18): um ano de escalas gravadas: abrir o app, mudar o mês, abrir uma data passada, INVAs com as horas do ano e a Análise cabem no orçamento', async ({ browser }) => {
  test.setTimeout(90_000);
  // O cadastro e a demanda de hoje são os do dia de exemplo (o mesmo das datas gravadas)
  const { estado, dias, escala } = umAnoDeEscalas();
  const voos = escala.out.length;
  const servidor = servidorDoMundo({ estado });
  for (const [data, conteudo] of Object.entries(dias)) servidor.dias.set(data, { conteudo, versao: 1 });
  const fonte = fonteDoServidor(servidor);
  const medidas = { dias: Object.keys(dias).length, voosPorDia: voos };
  const medir = async (nome, passo) => { const t = performance.now(); await passo(); medidas[nome] = Math.round(performance.now() - t); };

  let operador;
  await medir('abrir', async () => { operador = await abrirConta(browser, servidor, CONTAS.operador); });
  const o = operador.page;
  await conferirInvariantes(o, fonte);
  // O calendário: dois meses para trás, e a data passada aberta (a escala gravada dela)
  await medir('mes', async () => {
    await escolherNoCalendario(o, '2026-09-15');
    await expect(trilho(o)).toHaveAttribute('data-mes', '2026-09');
  });
  await medir('dataPassada', () => mudarData(o, '2026-09-15'));
  await abrirEscala(o);
  // A escala gravada dela, como foi gravada
  const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  expect((await lerVoos(o)).map(v => `${v.aluno} ${v.inicio}`).sort()).toEqual(dias['2026-09-15'].resultado.out.map(x => `${x.s} ${hm(x.a)}`).sort());
  // INVAs: as horas da lei somam o ano gravado (a função do servidor). No INVA que mais voa: as dos dias gravados do mês, do
  // semestre e do ano (a mesma escala em cada um, somada aqui) mais as da escala de hoje
  await mudarData(o, DIA);
  await expect(dataAberta(o)).toHaveAttribute('data-data', DIA);
  await abrirEscala(o);
  const deHoje = await lerVoos(o);
  await medir('instrutores', () => irPara(o, 'ins'));
  expect(servidor.requisicoes.some(r => r.funcao === 'horas_dos_instrutores' && r.status === 200)).toBe(true);
  const porDia = horasPorInstrutor(escala.out);
  const [id, h] = Object.entries(porDia).sort((x, y) => y[1] - x[1])[0];
  const x = estado.ins.find(i => String(i.id) === id);
  const hoje = deHoje.filter(v => !v.cancelado && v.instrutor === x.nm && AVIOES.includes(v.tipo)).reduce((t, v) => t + (v.b - v.a) / 60, 0);
  const datas = Object.keys(dias);
  const total = n => String(Math.round((n * h + hoje) * 10) / 10).replace('.', ',');
  await abrirInstrutor(o, Number(id));
  const secao = secaoDoInstrutor(o, 'horas');
  await expect(secao).toContainText(`No mês: ${total(datas.filter(d => d.startsWith('2026-11')).length)} h`);
  await expect(secao).toContainText(`No semestre: ${total(datas.filter(d => d >= '2026-07').length)} h`);
  await expect(secao).toContainText(`No ano: ${total(datas.length)} h`);
  await medir('analise', () => irPara(o, 'analise'));

  test.info().annotations.push({ type: 'medidas', description: JSON.stringify(medidas) });
  console.log('carga (um ano):', JSON.stringify(medidas));
  expect(medidas.abrir, 'abrir o app com um ano gravado').toBeLessThan(ORCAMENTO.abrir);
  for (const nome of ['mes', 'dataPassada', 'instrutores', 'analise']) expect(medidas[nome], nome).toBeLessThan(ORCAMENTO.tela);
  await fecharContas(operador);
});
