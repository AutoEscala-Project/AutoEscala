// Fumaça (12): outro computador muda os pedidos com a página aberta (a vigia, D3), no modo compartilhado. O relógio dos
// testes anda um minuto sem esperar (page.clock.runFor): a Secretaria registra um pedido na página dela, e o Administrador,
// em outro computador, edita pela tela o horário de um pedido que voa e cancela outro (as duas mudanças gravam a escala da
// data; sem aprovação de pedidos, Pedro, 30/11).
// A página do Operador mostra as novidades, pede "Atualizar" e não grava nada sozinha; atualizada, ela tem as mudanças
import { test, expect, irPara, registrarPedido, editarPedido, linhaDaLista, escolherPedido, campoDaAgenda, confirmar, avisoDosPedidos, botaoDosPedidos, atualizarAEscala, situacaoNoProcessamento } from '../fixtures.js';
import { avisosDoApp, lerVoos } from '../telas/operacao.js';
import { CONTAS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, comHistorico, conferirInvariantes } from './mundo.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

test('(12) outro computador muda os pedidos com a página aberta: em até um minuto, as novidades; nada gravado sozinho', async ({ browser }) => {
  // 16 pedidos: o 7 (Aluno 1006, sem curso) é um Voo Local de 1,5 h no C152 às 12:40
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(16) });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const o = operador.page;
  await comHistorico(fonte, () => atualizarAEscala(o));
  const antes = await lerVoos(o);
  expect(antes.some(v => v.aluno === 'Aluno 1000')).toBe(true);
  expect(antes.some(v => v.aluno === 'Aluno 1006')).toBe(true);
  await irPara(o, 'age');

  // Outro computador: a Secretaria registra; o Administrador edita pela tela o pedido 7 (Aluno 1006: das 12:40 para as
  // 13:40) e cancela o 1 (Aluno 1000): cada um grava a escala da data, com a entrada no Histórico
  const secretaria = await abrirConta(browser, servidor, CONTAS.secretaria);
  await registrarPedido(secretaria.page, { aluno: 'Aluno 1030', horario: '12:40' });
  await expect(avisosDoApp(secretaria.page)).toContainText('Pedido registrado');
  const administrador = await abrirConta(browser, servidor, CONTAS.administrador);
  const a = administrador.page;
  await irPara(a, 'age');
  await comHistorico(fonte, () => editarPedido(a, 7, { horario: '13:40', por: 'Coordenação' }));
  await expect(avisosDoApp(a)).toContainText(/Pedido editado: Aluno 1006 /);
  await campoDaAgenda(a, 'por').fill('Coordenação');
  await escolherPedido(a, 1);
  await comHistorico(fonte, () => confirmar(a, '#det-age-cancelar'));
  await expect(avisosDoApp(a)).toContainText('Pedido cancelado. Aluno 1000 saiu da escala.');
  const gravacoes = (await fonte.registro()).length;

  // A página aberta: nada antes do minuto; depois dele, as novidades, a escala que mudou em outro computador e nada gravado
  const novo = servidor.solicitacoes.find(p => p.aluno === 1030).id;
  await expect(linhaDaLista(o, novo)).toHaveCount(0);
  await o.clock.runFor(60_000);
  await expect(linhaDaLista(o, novo)).toBeVisible();
  await expect(linhaDaLista(o, novo)).toContainText('Registrado por Maria');
  await expect(linhaDaLista(o, 7)).toContainText('Editado por Coordenação');
  await expect(linhaDaLista(o, 7).locator('.lista-meta')).toHaveText('13:40');
  await expect(linhaDaLista(o, 1)).toHaveClass(/\bapagado\b/);
  await expect(avisosDoApp(o)).toContainText(/Pedidos de qua 11\/11: .*1 novo/);
  await expect(avisosDoApp(o)).toContainText(/1 editado/);
  await expect(avisosDoApp(o)).toContainText(/1 cancelado/);
  await expect(avisoDosPedidos(o)).toContainText('A escala desta data mudou em outro computador.');
  expect((await fonte.registro()).length, 'a vigia só lê').toBe(gravacoes);
  await botaoDosPedidos(o, 'atualizar-data').click();
  await expect(avisoDosPedidos(o)).not.toContainText('mudou em outro computador');
  expect((await fonte.registro()).length, '"Atualizar" só lê').toBe(gravacoes);

  // Atualizada: o editado em outro computador voa no horário novo, o cancelado não, e o da Secretaria (que não atualiza a
  // escala) entra com "Atualizar a escala"
  await expect.poll(async () => (await fonte.dia()).pedidos[1006].jan).toBe('h820');
  await expect(situacaoNoProcessamento(o, 'Aluno 1006')).toHaveText(/^Na escala/);
  await expect(situacaoNoProcessamento(o, 'Aluno 1030')).toHaveText('Entra com Atualizar a escala');
  const depois = await lerVoos(o);
  expect(depois.some(v => v.aluno === 'Aluno 1000' && !v.cancelado)).toBe(false);
  expect(depois.some(v => v.aluno === 'Aluno 1006')).toBe(true);
  expect(depois.some(v => v.aluno === 'Aluno 1030')).toBe(false);
  await conferirInvariantes(o, fonte);
  await fecharContas(secretaria, administrador, operador);
});
