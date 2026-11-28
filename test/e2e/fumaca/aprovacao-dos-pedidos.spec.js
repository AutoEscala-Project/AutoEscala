// Fumaça (2): o pedido registrado sem aprovação fica fora da escala até ser aprovado, e entra quando é; retirada a
// aprovação, ele sai. No modo compartilhado (a Secretaria registra, o Operador aprova) e no local (o Operador registra
// com "Registrar sem aprovar"), num dia de tamanho real
import {
  test, expect, irPara, registrarPedido, linhaDaLista, grupoDosPedidos, aprovarNaLinha, escolherPedido, acaoDoPedido, campoDoDetalhe,
  atualizarAEscala, botaoAtualizarAEscala, situacaoNoProcessamento, avisosDaData
} from '../fixtures.js';
import { avisosDoApp, lerVoos, tarefaDaLinha } from '../telas/operacao.js';
import { DIA, CONTAS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, abrirLocal, fonteLocal, fonteDoServidor, comHistorico, conferirInvariantes } from './mundo.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

const voam = async page => new Set((await lerVoos(page)).filter(v => !v.cancelado).map(v => v.aluno));

// O caminho do pedido de Aluno 1030 (o Voo Local das 10:10), do registro sem aprovação à retirada, com o Operador na
// página o; idDoPedido: o id dele, depois de registrado
async function ciclo(o, fonte, idDoPedido) {
  const id = await idDoPedido();
  // Ele aguarda: o grupo, o "Aprovar" da linha, a tarefa do cartão de Pedidos e o aviso do trilho
  await irPara(o, 'age');
  await expect(linhaDaLista(o, id)).toBeVisible();
  await expect(grupoDosPedidos(o, 'aguardando')).toBeVisible();
  await expect(linhaDaLista(o, id)).toContainText(/aguardando aprovação/i);
  await expect(aprovarNaLinha(o, id)).toBeVisible();
  await expect(tarefaDaLinha(o, 'aguardando')).toHaveAttribute('data-estado', 'atencao');
  await expect(avisosDaData(o, '1 pedido aguardando aprovação')).toHaveCount(1);

  // "Atualizar a escala" não o conta (o botão só aparece com um aprovado fora da escala): o Processamento diz que ele
  // aguarda, e a Escala não o tem
  await irPara(o, 'proc');
  await expect(situacaoNoProcessamento(o, 'Aluno 1030')).toHaveText('Aguardando aprovação');
  await expect(botaoAtualizarAEscala(o)).toBeHidden();
  expect((await voam(o)).has('Aluno 1030')).toBe(false);
  await conferirInvariantes(o, fonte);

  // Aprovado, ele entra na escala na hora, com a entrada no Histórico
  await irPara(o, 'age');
  await comHistorico(fonte, () => aprovarNaLinha(o, id).click());
  await expect(avisosDoApp(o)).toContainText(/Pedido aprovado: Aluno 1030 na escala \d\d:\d\d/);
  await expect(tarefaDaLinha(o, 'aguardando')).not.toHaveAttribute('data-estado', 'atencao');
  expect((await voam(o)).has('Aluno 1030')).toBe(true);
  await conferirInvariantes(o, fonte);
  expect((await fonte.dia()).importadas).toContain(id);

  // Retirada a aprovação (o segundo clique confirma), ele sai da escala e volta a aguardar
  await irPara(o, 'age');
  await escolherPedido(o, id);
  await acaoDoPedido(o, 'retirar').click();
  await expect(acaoDoPedido(o, 'retirar')).toHaveText('Confirmar retirada');
  await comHistorico(fonte, () => acaoDoPedido(o, 'retirar').click());
  await expect(avisosDoApp(o)).toContainText('Aprovação retirada: o pedido volta a aguardar. Aluno 1030 saiu da escala.');
  await expect(campoDoDetalhe(o, 'Situação')).toHaveText('Aguardando aprovação');
  await expect(linhaDaLista(o, id)).toContainText('Aprovação retirada por');
  await expect(aprovarNaLinha(o, id)).toBeVisible();
  expect((await voam(o)).has('Aluno 1030')).toBe(false);
  await conferirInvariantes(o, fonte);
  // E "Atualizar a escala" não o traz de volta
  await irPara(o, 'proc');
  await expect(situacaoNoProcessamento(o, 'Aluno 1030')).toHaveText('Aguardando aprovação');
  await expect(botaoAtualizarAEscala(o)).toBeHidden();
}

test.describe('Fumaça: o pedido sem aprovação', () => {
  test('(2) compartilhado: o da Secretaria aguarda fora da escala; aprovado, entra; retirada a aprovação, sai', async ({ browser }) => {
    const servidor = servidorDoMundo({ estado: mundo({ alunos: 36 }), solicitacoes: pedidosDoDia(14) });
    const secretaria = await abrirConta(browser, servidor, CONTAS.secretaria);
    const operador = await abrirConta(browser, servidor, CONTAS.operador);
    const o = operador.page;
    await atualizarAEscala(o);
    await irPara(o, 'age');
    // A Secretaria registra; a página do Operador, aberta em Pedidos, vê o pedido em até um minuto (a vigia, D3)
    await registrarPedido(secretaria.page, { aluno: 'Aluno 1030', horario: '10:10' });
    await expect(avisosDoApp(secretaria.page)).toContainText('Pedido registrado: aguardando aprovação.');
    await o.clock.runFor(60_000);
    await expect(avisosDoApp(o)).toContainText(`Pedidos de qua 11/11: 1 novo.`);
    await ciclo(o, fonteDoServidor(servidor), () => servidor.solicitacoes.find(p => p.aluno === 1030).id);
    expect(servidor.solicitacoes.find(p => p.aluno === 1030)).toMatchObject({ aprovada_em: null, aprovacao_retirada_por: 'Operador de Teste' });
    await fecharContas(secretaria, operador);
  });

  test('(2) local: "Registrar sem aprovar" aguarda fora da escala; aprovado, entra; retirada a aprovação, sai', async ({ page }) => {
    await abrirLocal(page, { estado: mundo({ alunos: 36 }), agenda: pedidosDoDia(14) });
    const fonte = fonteLocal(page);
    await atualizarAEscala(page);
    await irPara(page, 'age');
    await registrarPedido(page, { aluno: 'Aluno 1030', horario: '10:10', botao: 'sem-aprovar' });
    await expect(avisosDoApp(page)).toContainText('Pedido registrado: aguardando aprovação.');
    const agenda = () => page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_agenda')));
    await ciclo(page, fonte, async () => (await agenda()).find(p => p.aluno === 1030).id);
    expect((await fonte.dia(DIA)).pedidos[1030].fly).toBe(false);
  });
});
