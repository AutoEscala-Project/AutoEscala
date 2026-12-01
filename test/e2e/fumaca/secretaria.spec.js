// Fumaça (C5, C6, C7): a Secretaria e o Operador ao longo do dia, no modo compartilhado (sem aprovação de pedidos: Pedro,
// 30/11). A Secretaria cancela os próprios pedidos: o que ainda não entrou na escala, o que voa antes da aprovação da data,
// o que voa depois do prazo com a data aprovada e o do voo que já decolou; a página do Operador vê cada um em até um minuto (a vigia) e aplica com "Atualizar a escala" (a lista de
// espera anda, nenhum outro voo muda). Depois do prazo, o formulário dela não oferece mais a data; o Operador registra pela
// Exceção da Coordenação, e o pedido entra na data aprovada em volta dos voos fixos. Mudar um pedido de data: cancelar e
// registrar de novo na quinta. As invariantes e os pedidos da data depois de cada passo
import {
  test, expect, irPara, registrarPedido, linhaDaLista, escolherPedido, campoDaAgenda, botaoDoFormulario, confirmar, atualizarAEscala, botaoAtualizarAEscala,
  situacaoNoProcessamento, abrirEscala, aprovar, contagemDoDia, diaSeguinte, dataAberta
} from '../fixtures.js';
import { avisosDoApp, lerVoos, mudarStatus, prazoDaAgenda, datasDoFormulario, registrarDeNovo } from '../telas/operacao.js';
import { DIA, CONTAS, mundo, pedido, presosAs, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, comHistorico, soNoPedido, conferirInvariantes } from './mundo.js';

test.describe.configure({ timeout: 60_000 });

const QUINTA = '2026-11-12';
const DEPOIS_DO_PRAZO = '2026-11-10T13:30:00-03:00';
// 14 pedidos do dia e oito locais às 08:20 (Aluno 1020 a 1027, que só podem nesse horário: as limitações deles): os dois
// últimos esperam
const PRESOS = presosAs('08:20', [1020, 1021, 1022, 1023, 1024, 1025, 1026, 1027]);
const PEDIDOS = () => [...pedidosDoDia(14), ...Array.from({ length: 8 }, (_, i) => pedido(100 + i, 1020 + i, { horario: '08:20' }))];
const foto = v => `${v.aluno} ${v.inicio} ${v.recurso} ${v.instrutor} ${v.status}`;
const idDe = (servidor, aluno) => servidor.solicitacoes.find(p => p.aluno === aluno && !p.cancelada_em).id;

// A Secretaria cancela o pedido (o "Por" do formulário diz quem); só o pedido é gravado
async function secretariaCancela(s, fonte, id) {
  await irPara(s, 'age');
  if (await campoDaAgenda(s, 'por').isVisible()) await campoDaAgenda(s, 'por').fill('Maria');
  await escolherPedido(s, id);
  await soNoPedido(fonte, () => confirmar(s, '#det-age-cancelar'), 'cancelar_solicitacao', { paginas: [s] });
}
// A página do Operador, um minuto depois (a vigia): o aviso do cancelamento
async function umMinutoDepois(o, texto) {
  await o.clock.runFor(60_000);
  await expect(avisosDoApp(o)).toContainText(texto);
}

test('(C5) a Secretaria cancela os próprios pedidos: o que ainda não entrou na escala, o que voa antes e depois de a data ser aprovada (depois do prazo) e o do voo em voo; o Operador vê em um minuto, e a lista de espera anda', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo({ presos: PRESOS }), solicitacoes: PEDIDOS() });
  const fonte = fonteDoServidor(servidor);
  const secretaria = await abrirConta(browser, servidor, CONTAS.secretaria);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const [s, o] = [secretaria.page, operador.page];
  await comHistorico(fonte, () => atualizarAEscala(o));
  for (const [aluno, lugar] of [[1026, 1], [1027, 2]]) await expect(situacaoNoProcessamento(o, `Aluno ${aluno}`)).toHaveText(`Em espera às 08:20 · ${lugar}º`);
  await conferirInvariantes(o, fonte);

  // 1. O que ainda não entrou na escala (ela registra; quem a atualiza é o Operador): ela cancela; a página do Operador o
  // mostra cancelado em um minuto, e a escala não muda
  await irPara(s, 'age');
  await registrarPedido(s, { aluno: 'Aluno 1030', horario: '12:40' });
  await expect(avisosDoApp(s)).toContainText('Pedido registrado');
  const aguardava = idDe(servidor, 1030);
  await secretariaCancela(s, fonte, aguardava);
  await expect(avisosDoApp(s)).toContainText('Pedido cancelado.');
  const antes = await lerVoos(o);
  await irPara(o, 'age');
  await o.clock.runFor(60_000);
  await expect(linhaDaLista(o, aguardava)).toHaveClass(/\bapagado\b/);
  expect((await lerVoos(o)).map(foto)).toEqual(antes.map(foto));

  // 2. O que voa, com a data ainda não aprovada: em um minuto, "1 cancelado"; o voo sai com "Atualizar a escala", e o 1º
  // da lista de espera (Aluno 1026) entra às 08:20
  await secretariaCancela(s, fonte, idDe(servidor, 1020));
  await umMinutoDepois(o, /1 cancelado/);
  await irPara(o, 'proc');
  await expect(situacaoNoProcessamento(o, 'Aluno 1020')).toHaveText(/sai com Atualizar a escala/);
  await conferirInvariantes(o, fonte);
  await comHistorico(fonte, () => atualizarAEscala(o));
  await expect(situacaoNoProcessamento(o, 'Aluno 1026')).toHaveText(/^Na escala 08:20/);
  await expect(situacaoNoProcessamento(o, 'Aluno 1027')).toHaveText('Em espera às 08:20 · 1º');
  expect((await lerVoos(o)).some(v => v.aluno === 'Aluno 1020' && !v.cancelado)).toBe(false);
  await conferirInvariantes(o, fonte);

  // 3. A data aprovada e o relógio depois do prazo (13:30): ela ainda cancela o que voa; em um minuto, o Operador aplica,
  // o voo sai, Aluno 1027 entra às 08:20 e nenhum outro voo muda
  await abrirEscala(o);
  await comHistorico(fonte, () => aprovar(o));
  const aprovada = await lerVoos(o);
  for (const conta of [secretaria, operador]) await conta.context.clock.setFixedTime(new Date(DEPOIS_DO_PRAZO));
  servidor.acertarRelogio(DEPOIS_DO_PRAZO);
  await secretariaCancela(s, fonte, idDe(servidor, 1021));
  await umMinutoDepois(o, /1 cancelado/);
  await comHistorico(fonte, () => atualizarAEscala(o));
  await expect(situacaoNoProcessamento(o, 'Aluno 1027')).toHaveText(/^Na escala 08:20/);
  const depois = await lerVoos(o);
  for (const v of aprovada.filter(x => x.aluno !== 'Aluno 1021')) expect(foto(depois.find(x => x.aluno === v.aluno)), `${v.aluno} não muda`).toBe(foto(v));
  expect(depois.some(v => v.aluno === 'Aluno 1021' && !v.cancelado)).toBe(false);
  await conferirInvariantes(o, fonte);

  // 4. O voo que já decolou: o Operador marca Em Voo; ela cancela o pedido, e o voo fica na escala
  await comHistorico(fonte, () => mudarStatus(o, 'Aluno 1022', 'Em Voo'), { entradas: 1 });
  await secretariaCancela(s, fonte, idDe(servidor, 1022));
  // (a página dela ainda não leu o Em Voo: o aviso é o do cancelamento)
  await expect(avisosDoApp(s)).toContainText('Pedido cancelado.');
  await o.clock.runFor(60_000);
  await irPara(o, 'proc');
  await expect(situacaoNoProcessamento(o, 'Aluno 1022')).toHaveText(/o voo fica na escala/);
  await expect(botaoAtualizarAEscala(o)).toBeHidden();
  expect((await lerVoos(o)).find(v => v.aluno === 'Aluno 1022').status).toBe('Em Voo');
  await conferirInvariantes(o, fonte);
  await fecharContas(secretaria, operador);
});

test('(C6) depois do prazo, o formulário da Secretaria não oferece a data; a Exceção da Coordenação do Operador registra marcado, e o pedido entra na data aprovada em volta dos voos fixos', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(18), agora: DEPOIS_DO_PRAZO });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador, { agora: DEPOIS_DO_PRAZO });
  const o = operador.page;
  await comHistorico(fonte, () => atualizarAEscala(o));
  await abrirEscala(o);
  await comHistorico(fonte, () => aprovar(o));
  const aprovada = await lerVoos(o);
  const fixos = (await fonte.dia()).fixos;

  // A Secretaria: a quarta não está entre as datas do formulário (a primeira é a quinta)
  const secretaria = await abrirConta(browser, servidor, CONTAS.secretaria, { agora: DEPOIS_DO_PRAZO });
  const s = secretaria.page;
  await irPara(s, 'age');
  const datas = await datasDoFormulario(s);
  expect(datas).not.toContain(DIA);
  expect(datas[0]).toBe(QUINTA);

  // O Operador: a quarta com o prazo encerrado; a Exceção da Coordenação registra marcado
  await irPara(o, 'age');
  await campoDaAgenda(o, 'data').selectOption(DIA);
  await expect(prazoDaAgenda(o)).toContainText('Prazo encerrado');
  await comHistorico(fonte, () => registrarPedido(o, { aluno: 'Aluno 1030', horario: '11:30', por: 'Coordenação', botao: 'excecao' }));
  await expect(avisosDoApp(o)).toContainText(/Pedido registrado.* pela Exceção da Coordenação/);
  const excecao = servidor.solicitacoes.find(p => p.aluno === 1030);
  expect(excecao).toMatchObject({ data: DIA, excecao: true });
  await expect(linhaDaLista(o, excecao.id)).toContainText('Exceção da Coordenação');
  // Na data aprovada, ele entra em volta dos voos fixos: nenhum muda, e os pinos são os mesmos
  await irPara(o, 'proc');
  await expect(situacaoNoProcessamento(o, 'Aluno 1030')).toHaveText(/^Na escala 11:30/);
  const depois = await lerVoos(o);
  for (const v of aprovada) expect(foto(depois.find(x => x.fKey === v.fKey)), `${v.aluno} não muda`).toBe(foto(v));
  expect((await fonte.dia()).fixos).toEqual(fixos);
  await conferirInvariantes(o, fonte);
  // O botão da exceção não é da Secretaria
  await expect(botaoDoFormulario(s, 'excecao')).toBeHidden();
  await fecharContas(secretaria, operador);
});

test('(C7) mudar o pedido de data: cancelado na quarta (o voo sai, a lista de espera anda) e registrado de novo na quinta, onde voa; o aluno nunca tem dois pedidos ao mesmo tempo', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo({ presos: PRESOS }), solicitacoes: PEDIDOS() });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const o = operador.page;
  await comHistorico(fonte, () => atualizarAEscala(o));
  await conferirInvariantes(o, fonte);
  const ativos = () => servidor.solicitacoes.filter(p => p.aluno === 1023 && !p.cancelada_em);
  expect(ativos()).toHaveLength(1);
  const id = ativos()[0].id;

  // Cancelado na quarta: o voo sai, e o 1º da lista de espera (Aluno 1026) entra às 08:20
  await irPara(o, 'age');
  await campoDaAgenda(o, 'por').fill('Coordenação');
  await escolherPedido(o, id);
  await comHistorico(fonte, () => confirmar(o, '#det-age-cancelar'));
  await expect(avisosDoApp(o)).toContainText('Pedido cancelado. Aluno 1023 saiu da escala.');
  expect(ativos()).toHaveLength(0);
  await irPara(o, 'proc');
  await expect(situacaoNoProcessamento(o, 'Aluno 1026')).toHaveText(/^Na escala 08:20/);
  await conferirInvariantes(o, fonte);

  // Registrado de novo na quinta ("Registrar de novo…"): o calendário conta, e a quarta não muda
  const quarta = await lerVoos(o);
  const naQuinta = await contagemDoDia(o, QUINTA).count() ? Number(await contagemDoDia(o, QUINTA).textContent()) : 0;
  await irPara(o, 'age');
  // (a quinta ainda não tem escala gravada: só o pedido é gravado, sem o dia e sem o Histórico)
  await soNoPedido(fonte, () => registrarDeNovo(o, id, QUINTA), 'registrar_solicitacao', { paginas: [o] });
  await expect(avisosDoApp(o)).toContainText('Pedido registrado para qui 12/11');
  expect(ativos().map(p => [p.data, p.horario])).toEqual([[QUINTA, '08:20']]);
  await expect(contagemDoDia(o, QUINTA)).toHaveText(String(naQuinta + 1));
  expect((await lerVoos(o)).map(foto)).toEqual(quarta.map(foto));

  // Na quinta, ele voa ("Atualizar a escala": a data ainda não tem escala gravada)
  await diaSeguinte(o);
  await expect(dataAberta(o)).toHaveAttribute('data-data', QUINTA);
  await comHistorico(fonte, () => atualizarAEscala(o));
  await expect(situacaoNoProcessamento(o, 'Aluno 1023')).toHaveText(/^Na escala 08:20/);
  await conferirInvariantes(o, fonte, { data: QUINTA });
  await fecharContas(operador);
});
