// Fumaça (C13, C14): o servidor que recusa ou cai no meio do dia, e a página recarregada no meio de uma edição. Cada chamada
// dos pedidos (registrar, editar, cancelar) que falha diz ao operador e não grava nada pela metade; o segundo clique
// grava uma vez só. A resposta que se perde depois de o servidor gravar o pedido: a página acha o pedido gravado e o trata
// como registrado, e o mesmo pedido de novo pede a confirmação (não o duplica). A aprovação da data recusada pelo servidor
// não fica gravada, e a tela volta ao que está gravado, com a faixa de que algo deu errado; a mudança de status sem conexão espera e
// é gravada uma vez, com uma entrada no Histórico, quando a conexão volta. O editor do voo fechado por um recarregamento
// não muda nada; a página com uma gravação esperando pede confirmação antes de fechar
import {
  test, expect, irPara, registrarPedido, editarPedido, escolherPedido, campoDaAgenda, enviarDaAgenda, confirmar, atualizarAEscala, abrirEscala, aprovar,
  botaoAprovar, botaoReabrir, editarPelaLista, appPronto, refazer
} from '../fixtures.js';
import { avisosDoApp, lerVoos, mudarStatus, campoDoEditor, avisoDoConflito, textoDoConflito, ALGO_DEU_ERRADO } from '../telas/operacao.js';
import { DIA, CONTAS, mundo, pedido, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, fonteLocal, abrirLocal, comHistorico, conferirInvariantes } from './mundo.js';

test.describe.configure({ timeout: 60_000 });

const doAluno = (servidor, aluno) => servidor.solicitacoes.filter(p => p.aluno === aluno && !p.cancelada_em);

test('(C13) os pedidos com o servidor fora do ar: registrar, editar e cancelar dizem que não deu e não gravam nada; o segundo clique grava uma vez', async ({ browser }) => {
  // 14 do dia e dez simuladores às 06:30 (Aluno 1020 a 1029)
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: [...pedidosDoDia(14), ...Array.from({ length: 10 }, (_, i) => pedido(100 + i, 1020 + i, { horario: '06:30', missao: 'Simulador', recurso: 'Sim. Mono', horas: 2 }))] });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador, { statusEsperados: [503] });
  const o = operador.page;
  await comHistorico(fonte, () => atualizarAEscala(o));
  await irPara(o, 'age');

  // Registrar: o servidor fora do ar; nada gravado, e o formulário diz; o segundo clique registra um
  servidor.falhar('/rpc/registrar_solicitacao');
  await registrarPedido(o, { aluno: 'Aluno 1030', horario: '12:40', por: 'Coordenação' });
  await expect(campoDaAgenda(o, 'erro')).toContainText('Não foi possível registrar o pedido. Verifique a conexão e tente de novo.');
  expect(doAluno(servidor, 1030)).toEqual([]);
  await comHistorico(fonte, () => enviarDaAgenda(o).click());
  await expect(avisosDoApp(o)).toContainText(/Pedido registrado: Aluno 1030 na escala/);
  expect(doAluno(servidor, 1030)).toHaveLength(1);

  // "Salvar alterações" (o simulador do Aluno 1020 das 06:30 para as 11:30): fora do ar, nada muda, e o formulário diz que
  // não se sabe (a edição não tem chave: salvar de novo não cria outro pedido); de novo (ainda na edição), salvo uma vez,
  // com a entrada no Histórico
  servidor.falhar('/rpc/editar_solicitacao');
  await editarPedido(o, 100, { horario: '11:30', por: 'Coordenação' });
  await expect(campoDaAgenda(o, 'erro')).toContainText('Sem resposta do servidor: não se sabe se a edição foi salva. Confira o pedido na lista antes de salvar de novo.');
  expect(servidor.solicitacoes.find(p => p.id === 100)).toMatchObject({ horario: '06:30', editada_em: null });
  await expect(enviarDaAgenda(o)).toHaveText('Salvar alterações');
  await comHistorico(fonte, () => enviarDaAgenda(o).click());
  await expect(avisosDoApp(o)).toContainText(/Pedido editado: Aluno 1020 /);
  expect(servidor.solicitacoes.find(p => p.id === 100)).toMatchObject({ horario: '11:30', editada_por: 'Coordenação' });
  expect(servidor.requisicoes.filter(r => r.funcao === 'editar_solicitacao' && r.status === 200)).toHaveLength(1);

  // Cancelar: fora do ar, o pedido continua; de novo, cancelado uma vez
  await campoDaAgenda(o, 'por').fill('Coordenação');
  await escolherPedido(o, 1);
  servidor.falhar('/rpc/cancelar_solicitacao');
  await confirmar(o, '#det-age-cancelar');
  await expect(avisosDoApp(o)).toContainText('Não foi possível cancelar o pedido. Verifique a conexão e tente de novo.');
  expect(servidor.solicitacoes.find(p => p.id === 1).cancelada_em).toBeNull();
  await comHistorico(fonte, () => confirmar(o, '#det-age-cancelar'));
  await expect(avisosDoApp(o)).toContainText('Pedido cancelado.');
  expect(servidor.requisicoes.filter(r => r.funcao === 'cancelar_solicitacao' && r.status === 204)).toHaveLength(1);
  await conferirInvariantes(o, fonte);
  await fecharContas(operador);
});

// D5: o servidor grava o pedido, e a resposta se perde (a conexão cai). A página relê os pedidos da data, acha o pedido
// igual que esta conta acabou de registrar e o trata como registrado (o aviso diz), em vez de dizer que não deu e pedir o
// segundo clique que o repetiria. O mesmo pedido de novo pede a confirmação ("É mais um voo igual?") antes de registrar
// outro. A conexão que cai deixa no console o ERR_CONNECTION_RESET esperado
test('(C13) a resposta perdida do registro: o pedido que o servidor gravou é tratado como registrado, e o mesmo pedido de novo pede a confirmação (um pedido só do aluno na data)', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(14) });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador, { ignorar: [/ERR_CONNECTION_RESET/, /Failed to fetch/] });
  const o = operador.page;
  await comHistorico(fonte, () => atualizarAEscala(o));
  await irPara(o, 'age');
  servidor.perderRespostas('registrar_solicitacao');
  await registrarPedido(o, { aluno: 'Aluno 1031', horario: '14:30', por: 'Coordenação' });
  await expect(avisosDoApp(o)).toContainText('A resposta do servidor não chegou, mas o pedido foi registrado (conferido na lista de pedidos).');
  await expect(avisosDoApp(o)).toContainText('Aluno 1031');
  await expect(campoDaAgenda(o, 'erro')).toHaveText('');
  expect(doAluno(servidor, 1031)).toHaveLength(1);
  expect(servidor.requisicoes.filter(r => r.funcao === 'registrar_solicitacao').map(r => r.status)).toEqual(['perdida']);

  // O mesmo pedido de novo: o formulário diz que ele já está na data, e nada é registrado sem a confirmação
  await registrarPedido(o, { aluno: 'Aluno 1031', horario: '14:30', por: 'Coordenação' });
  await expect(campoDaAgenda(o, 'erro')).toContainText('Aluno 1031 já tem este mesmo pedido em 11/11: Voo Local · C152 às 14:30, registrado por Coordenação. É mais um voo igual?');
  expect(doAluno(servidor, 1031), 'o segundo clique não duplica o pedido').toHaveLength(1);
  expect(servidor.requisicoes.filter(r => r.funcao === 'registrar_solicitacao')).toHaveLength(1);
  await conferirInvariantes(o, fonte);
  await fecharContas(operador);
});

test('(C13) a aprovação da data recusada pelo servidor não fica gravada: o aviso diz, e recarregada, a data não está aprovada; a mudança de status sem conexão espera e é gravada uma vez, com uma entrada no Histórico', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(18) });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador, { statusEsperados: [400], ignorar: [/ERR_INTERNET_DISCONNECTED/] });
  const o = operador.page;
  await comHistorico(fonte, () => atualizarAEscala(o));
  await abrirEscala(o);
  const historico = servidor.historico.length;

  // A aprovação recusada (400): a faixa diz que algo deu errado no servidor, e a tela volta ao que está gravado; o servidor
  // e o Histórico não a têm; recarregada, a data não está aprovada, e a aprovação de novo vale
  servidor.falharGravacoes(1, 400);
  await aprovar(o, { voltar: false });
  await expect(avisoDoConflito(o)).toBeVisible();
  await expect(textoDoConflito(o)).toHaveText(ALGO_DEU_ERRADO);
  await expect(botaoAprovar(o)).toBeVisible();
  expect((await fonte.dia()).aprovacao).toBeNull();
  await expect.poll(() => servidor.historico.length).toBe(historico);
  await o.reload();
  await appPronto(o);
  await irPara(o, 'apr');
  await expect(botaoAprovar(o)).toBeVisible();
  await abrirEscala(o);
  await comHistorico(fonte, () => aprovar(o), { entradas: 1 });
  await expect.poll(async () => (await fonte.dia()).aprovacao?.por).toBe('Operador de Teste');

  // Sem conexão: o status espera (o aviso conta), e volta a conexão, é gravado uma vez, com uma entrada no Histórico
  const voo = (await lerVoos(o))[0];
  const antes = servidor.historico.length;
  servidor.desconectar();
  await operador.context.setOffline(true);
  await mudarStatus(o, voo.aluno, 'Em Voo');
  await expect(textoDoConflito(o)).toContainText('Sem conexão com o servidor: 1 alteração esperando para ser gravada.');
  servidor.reconectar();
  await operador.context.setOffline(false);
  await expect(avisoDoConflito(o)).toBeHidden();
  await expect.poll(async () => (await fonte.dia()).fStatus[voo.fKey]).toBe('Em Voo');
  await expect.poll(() => servidor.historico.length).toBe(antes + 1);
  expect(servidor.historico.at(-1).descricao).toContain(`Status de ${voo.aluno}`);
  await conferirInvariantes(o, fonte);
  await fecharContas(operador);
});

// A gravação recusada (o 400 de salvar_dia) deixa a tela como estava depois do clique até recarregar: o aviso do alto diz
// que a aprovação não foi gravada, mas a Escala mostra "Reabrir a escala" no lugar de "Aprovar" e os voos com o pino, como
// se a data estivesse aprovada. Se a tela deve voltar ao que está gravado é a pergunta para o Pedro (o mesmo jeito vale
// para toda gravação recusada: a tela fica como estava, só para consulta, até recarregar)
// C13 (Pedro, 29/11: "show an error saying something is wrong with the server and to try again later"): a aprovação
// recusada pelo servidor não fica na tela como feita: a faixa do alto diz que algo deu errado no servidor e para tentar de
// novo mais tarde, e a data é lida de novo (sem "Reabrir a escala" nem os pinos); aprovar de novo, com o servidor de volta,
// grava
test('(C13) a aprovação recusada pelo servidor: a faixa diz que algo deu errado e para tentar mais tarde, e a tela volta ao que está gravado (o "Aprovar" de volta, sem pinos); de novo, aprova', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(18) });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador, { statusEsperados: [400] });
  const o = operador.page;
  await atualizarAEscala(o);
  await abrirEscala(o);
  const antes = await lerVoos(o);
  servidor.falharGravacoes(1, 400);
  await aprovar(o, { voltar: false });
  await expect(textoDoConflito(o)).toHaveText(ALGO_DEU_ERRADO);
  expect((servidor.dias.get(DIA).conteudo || {}).aprovacao ?? null).toBeNull();
  await expect(botaoAprovar(o), 'a data não aprovada: o "Aprovar" de volta').toBeVisible();
  await expect(botaoReabrir(o)).toBeHidden();
  expect((await lerVoos(o)).filter(v => v.fixo), 'nenhum voo com o pino da aprovação').toEqual([]);
  expect(await lerVoos(o)).toEqual(antes);
  await conferirInvariantes(o, fonte);
  // Com o servidor de volta, aprovar grava
  await comHistorico(fonte, () => aprovar(o, { voltar: false }));
  expect((servidor.dias.get(DIA).conteudo || {}).aprovacao).toBeTruthy();
  await expect(botaoReabrir(o)).toBeVisible();
  await fecharContas(operador);
});

test('(C14) recarregar a página no meio de uma edição: o editor do voo aberto e mudado, sem salvar, não muda nada; com uma gravação esperando, fechar a página pede confirmação', async ({ page, browser }) => {
  // O editor aberto e mudado, sem salvar, e a página recarregada: o voo e o dia gravado como estavam
  await abrirLocal(page, { estado: mundo(), agenda: pedidosDoDia(16) });
  const fonte = fonteLocal(page);
  await atualizarAEscala(page);
  await abrirEscala(page);
  const antes = { voos: await lerVoos(page), dia: await fonte.dia(), historico: await fonte.historico() };
  await editarPelaLista(page, antes.voos[0].fKey);
  await campoDoEditor(page, 'horario').selectOption({ index: 1 });
  await page.reload();
  await appPronto(page);
  await abrirEscala(page);
  expect(await lerVoos(page)).toEqual(antes.voos);
  expect(await fonte.dia()).toEqual(antes.dia);
  expect(await fonte.historico()).toBe(antes.historico);

  // No modo compartilhado, com a gravação segura no servidor: fechar a página pede confirmação; quem desiste continua, e a
  // gravação termina
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(16) });
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const o = operador.page;
  await atualizarAEscala(o);
  await abrirEscala(o);
  const voo = (await lerVoos(o))[0];
  const liberar = servidor.segurar('/rpc/salvar_dia');
  await mudarStatus(o, voo.aluno, 'Em Voo');
  await refazer(o);
  const dialogo = o.waitForEvent('dialog', { timeout: 5000 }).then(async d => { const tipo = d.type(); await d.dismiss(); return tipo; });
  await o.close({ runBeforeUnload: true });
  expect(await dialogo, 'fechar com a gravação esperando pede confirmação').toBe('beforeunload');
  expect(o.isClosed()).toBe(false);
  liberar();
  await expect.poll(async () => (servidor.dias.get(DIA).conteudo.fStatus || {})[voo.fKey]).toBe('Em Voo');
  await fecharContas(operador);
});
