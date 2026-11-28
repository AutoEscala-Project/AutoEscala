// Fumaça (12): outro computador muda os pedidos com a página aberta (a vigia, D3), no modo compartilhado. O relógio dos
// testes anda um minuto sem esperar (page.clock.runFor): a Secretaria registra um pedido na página dela, e outro Operador
// aprova um que aguardava, cancela um aprovado e grava a escala da data. A página do Operador mostra as novidades, pede
// "Atualizar" e não grava nada sozinha; "Atualizar a escala" aplica as mudanças
import { test, expect, irPara, registrarPedido, linhaDaLista, aprovarNaLinha, avisoDosPedidos, botaoDosPedidos, atualizarAEscala, situacaoNoProcessamento } from '../fixtures.js';
import { avisosDoApp, lerVoos } from '../telas/operacao.js';
import { DIA, CONTAS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, conferirInvariantes } from './mundo.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

test('(12) outro computador muda os pedidos com a página aberta: em até um minuto, as novidades; nada gravado sozinho', async ({ browser }) => {
  // 16 pedidos: os de índice 3, 7, 11 e 15 aguardam a aprovação
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(16, { aprovado: i => i % 4 !== 3 }) });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const o = operador.page;
  await atualizarAEscala(o);
  await irPara(o, 'age');
  const antes = await lerVoos(o);
  expect(antes.some(v => v.aluno === 'Aluno 1000')).toBe(true);
  await irPara(o, 'age');

  // Outro computador: a Secretaria registra; outro Operador aprova o pedido 4 (Aluno 1003), cancela o 1 (Aluno 1000) e
  // grava a escala da data
  const secretaria = await abrirConta(browser, servidor, CONTAS.secretaria);
  await registrarPedido(secretaria.page, { aluno: 'Aluno 1030', horario: '12:40' });
  await expect(avisosDoApp(secretaria.page)).toContainText('Pedido registrado: aguardando aprovação.');
  Object.assign(servidor.solicitacoes.find(p => p.id === 4), { aprovada_em: '2026-11-10T15:00:00.000Z', aprovada_por: 'Outro Operador' });
  Object.assign(servidor.solicitacoes.find(p => p.id === 1), { cancelada_em: '2026-11-10T15:00:00.000Z', cancelada_por: 'Outro Operador' });
  servidor.dias.get(DIA).versao++;
  const gravacoes = servidor.gravacoes.length;

  // A página aberta: nada antes do minuto; depois dele, as novidades, a escala que mudou em outro computador e nada gravado
  const novo = servidor.solicitacoes.find(p => p.aluno === 1030).id;
  await expect(linhaDaLista(o, novo)).toHaveCount(0);
  await o.clock.runFor(60_000);
  await expect(linhaDaLista(o, novo)).toBeVisible();
  await expect(aprovarNaLinha(o, novo)).toBeVisible();
  await expect(linhaDaLista(o, 4)).toContainText('Aprovado por Outro Operador');
  await expect(linhaDaLista(o, 1)).toHaveClass(/\bapagado\b/);
  await expect(avisosDoApp(o)).toContainText(/Pedidos de qua 11\/11: .*1 novo/);
  await expect(avisosDoApp(o)).toContainText(/1 aprovado/);
  await expect(avisosDoApp(o)).toContainText(/1 cancelado/);
  await expect(avisoDosPedidos(o)).toContainText('A escala desta data mudou em outro computador.');
  expect(servidor.gravacoes.length, 'a vigia só lê').toBe(gravacoes);
  await botaoDosPedidos(o, 'atualizar-data').click();
  await expect(avisoDosPedidos(o)).not.toContainText('mudou em outro computador');

  // "Atualizar a escala": o aprovado em outro computador entra, o cancelado sai, o que aguarda fica de fora
  await atualizarAEscala(o);
  await expect(situacaoNoProcessamento(o, 'Aluno 1003')).toHaveText(/^Na escala/);
  await expect(situacaoNoProcessamento(o, 'Aluno 1030')).toHaveText('Aguardando aprovação');
  const depois = await lerVoos(o);
  expect(depois.some(v => v.aluno === 'Aluno 1000' && !v.cancelado)).toBe(false);
  expect(depois.some(v => v.aluno === 'Aluno 1003')).toBe(true);
  expect(depois.some(v => v.aluno === 'Aluno 1030')).toBe(false);
  await conferirInvariantes(o, fonte);
  await fecharContas(secretaria, operador);
});
