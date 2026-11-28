// Fumaça: dois Operadores gravando a mesma data ao mesmo tempo (modo compartilhado). O segundo a gravar não passa por cima
// do primeiro: a gravação dele é recusada (o 409 do servidor), a tela fica só para consulta com o aviso, e, recarregada,
// mostra a alteração do outro e volta a gravar. E as invariantes acham o que está errado (o pino que sumiu da escala)
import { test, expect, atualizarAEscala, abrirEscala, refazer, appPronto } from '../fixtures.js';
import { lerVoos, mudarStatus, avisoDoConflito, textoDoConflito } from '../telas/operacao.js';
import { DIA, CONTAS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, comHistorico, conferirInvariantes, abrirLocal, fonteLocal, violacoes } from './mundo.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

const statusDe = async (page, aluno) => (await lerVoos(page)).find(v => v.aluno === aluno).status;

test('dois Operadores na mesma data: o segundo a gravar fica só para consulta, sem apagar o que o primeiro gravou; recarregado, segue', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(16) });
  const fonte = fonteDoServidor(servidor);
  const primeiro = await abrirConta(browser, servidor, CONTAS.operador);
  await atualizarAEscala(primeiro.page);
  await abrirEscala(primeiro.page);
  // O segundo computador (a mesma conta, outro navegador) abre a mesma data já atualizada
  const segundo = await abrirConta(browser, servidor, CONTAS.operador, { statusEsperados: [409] });
  await abrirEscala(segundo.page);

  // O primeiro grava: Aluno 1002 Em Voo
  await comHistorico(fonte, async () => {
    await mudarStatus(primeiro.page, 'Aluno 1002', 'Em Voo');
    await refazer(primeiro.page);
  });
  await expect.poll(async () => (await fonte.dia()).fStatus['1002_0_1']).toBe('Em Voo');
  const versao = servidor.dias.get(DIA).versao;

  // O segundo, sem ter lido isso, muda Aluno 1000: a gravação é recusada, e a tela trava com o aviso
  await mudarStatus(segundo.page, 'Aluno 1000', 'Em Voo');
  await refazer(segundo.page);
  await expect(avisoDoConflito(segundo.page)).toBeVisible();
  await expect(textoDoConflito(segundo.page)).toContainText('Outra pessoa alterou a escala enquanto você editava. A tela ficou só para consulta');
  expect(servidor.dias.get(DIA).versao).toBe(versao);
  expect((await fonte.dia()).fStatus).toEqual({ '1002_0_1': 'Em Voo' });

  // Recarregado, o segundo vê o que o primeiro gravou e volta a gravar
  await segundo.page.reload();
  await appPronto(segundo.page);
  expect(await statusDe(segundo.page, 'Aluno 1002')).toBe('Em Voo');
  await comHistorico(fonte, async () => {
    await mudarStatus(segundo.page, 'Aluno 1000', 'Em Voo');
    await refazer(segundo.page);
  });
  await expect.poll(async () => (await fonte.dia()).fStatus).toEqual({ '1002_0_1': 'Em Voo', '1000_0_1': 'Em Voo' });
  await conferirInvariantes(segundo.page, fonte);
  await fecharContas(primeiro, segundo);
});

test('as invariantes acham a violação: o pino de um voo que não está na escala', async ({ page }) => {
  // Aluno 1035 não tem pedido, mas o dia guardado tem um pino dele: a escala não o mostra
  await abrirLocal(page, { estado: mundo({ extra: e => { e.fixos = { '1035_0_1': { a: 390, b: 450, r: 'PP-LJV', insId: 1 } }; } }), agenda: pedidosDoDia(8) });
  await atualizarAEscala(page);
  expect(await violacoes(page, fonteLocal(page))).toEqual(['o voo fixo 1035_0_1 sumiu da escala']);
});
