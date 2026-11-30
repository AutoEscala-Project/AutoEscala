// Fumaça: dois Operadores gravando a mesma data ao mesmo tempo (modo compartilhado). O segundo a gravar não passa por cima
// do primeiro: a gravação dele é recusada (o 409 do servidor), a tela fica só para consulta com o aviso, e, recarregada,
// mostra a alteração do outro e volta a gravar; também com duas abas do mesmo Operador, na mesma sessão (C15). No modo
// local, duas abas do mesmo navegador, do mesmo jeito: a segunda a gravar fica só para consulta, com o aviso de que foi
// outra aba deste navegador, sem apagar a mudança da primeira (B2). E as invariantes acham o que está errado (o pino que
// sumiu da escala)
import { test, expect, atualizarAEscala, abrirEscala, refazer, appPronto, vigiarErros, URL_APP, perguntaDoRefazer, mudarData } from '../fixtures.js';
import { lerVoos, mudarStatus, avisoDoConflito, textoDoConflito } from '../telas/operacao.js';
import { DIA, CONTAS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, comHistorico, conferirInvariantes, abrirLocal, fonteLocal, contarGravacoesLocais, violacoes } from './mundo.js';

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

test('(C15) compartilhado: duas abas do mesmo Operador (a mesma sessão): a segunda a gravar fica só para consulta, sem apagar a primeira; recarregada, segue', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(16) });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const a = operador.page;
  await comHistorico(fonte, () => atualizarAEscala(a));
  await abrirEscala(a);
  // A outra aba, no mesmo navegador (a sessão é a mesma), aberta antes da mudança
  const b = await operador.context.newPage();
  const errosDeB = vigiarErros(b, { statusEsperados: [409] });
  await b.goto(URL_APP);
  await appPronto(b);
  await abrirEscala(b);

  await comHistorico(fonte, async () => {
    await mudarStatus(a, 'Aluno 1002', 'Em Voo');
    await refazer(a);
  });
  await mudarStatus(b, 'Aluno 1000', 'Em Voo');
  await refazer(b);
  await expect(avisoDoConflito(b)).toBeVisible();
  await expect(textoDoConflito(b)).toContainText('Outra pessoa alterou a escala enquanto você editava. A tela ficou só para consulta');
  expect((await fonte.dia()).fStatus).toEqual({ '1002_0_1': 'Em Voo' });

  await b.reload();
  await appPronto(b);
  expect(await statusDe(b, 'Aluno 1002')).toBe('Em Voo');
  await comHistorico(fonte, async () => {
    await mudarStatus(b, 'Aluno 1000', 'Em Voo');
    await refazer(b);
  });
  await expect.poll(async () => (await fonte.dia()).fStatus).toEqual({ '1002_0_1': 'Em Voo', '1000_0_1': 'Em Voo' });
  await conferirInvariantes(b, fonte);
  expect(errosDeB, 'a outra aba não deve registrar erros').toEqual([]);
  await fecharContas(operador);
});

// B2: no modo local, a gravação (js/backends/local.js, gravar) confere a versão como o servidor (o 409): a aba que grava a
// data sem ter lido a mudança da outra aba deste navegador tem a gravação recusada, a tela fica só para consulta com o aviso,
// e nada é gravado por cima; recarregada, ela mostra a mudança da outra e volta a gravar
test('(C15) local: duas abas do mesmo navegador na mesma data: a segunda a gravar fica só para consulta, sem apagar a mudança da primeira; recarregada, segue', async ({ page, context }) => {
  await abrirLocal(page, { estado: mundo(), agenda: pedidosDoDia(16) });
  const fonte = fonteLocal(page);
  await comHistorico(fonte, () => atualizarAEscala(page));
  await abrirEscala(page);
  const b = await context.newPage();
  const errosDeB = vigiarErros(b);
  await contarGravacoesLocais(b);
  await b.goto('./');
  await appPronto(b);
  await abrirEscala(b);
  await comHistorico(fonte, async () => {
    await mudarStatus(page, 'Aluno 1002', 'Em Voo');
    await refazer(page);
  });
  await expect.poll(async () => (await fonte.dia()).fStatus['1002_0_1']).toBe('Em Voo');

  // A outra aba, sem ter lido isso, muda Aluno 1000: a gravação é recusada, e a tela trava com o aviso
  await mudarStatus(b, 'Aluno 1000', 'Em Voo');
  if (await perguntaDoRefazer(b).isVisible()) await refazer(b);
  await expect(avisoDoConflito(b)).toBeVisible();
  await expect(textoDoConflito(b)).toContainText('Outra aba deste navegador alterou a escala enquanto você editava. A tela ficou só para consulta');
  expect((await fonte.dia()).fStatus, 'a mudança da primeira aba continua gravada, e a da segunda, não').toEqual({ '1002_0_1': 'Em Voo' });

  // Recarregada, a outra aba vê o que a primeira gravou e volta a gravar
  await b.reload();
  await appPronto(b);
  await abrirEscala(b);
  expect(await statusDe(b, 'Aluno 1002')).toBe('Em Voo');
  await comHistorico(fonteLocal(b), async () => {
    await mudarStatus(b, 'Aluno 1000', 'Em Voo');
    if (await perguntaDoRefazer(b).isVisible()) await refazer(b);
  });
  await expect.poll(async () => (await fonte.dia()).fStatus).toEqual({ '1002_0_1': 'Em Voo', '1000_0_1': 'Em Voo' });
  await conferirInvariantes(b, fonteLocal(b));
  expect(errosDeB, 'a outra aba não deve registrar erros').toEqual([]);
  await b.close();
});

// O cadastro que o servidor devolve tem as chaves noutra ordem (o jsonb): a primeira gravação de cada computador não o
// regrava, e quem trabalha noutra data, sem mexer no cadastro, não é recusado
test('dois Operadores em datas diferentes, sem mudar o cadastro: as duas gravações valem, e ninguém recebe o aviso de conflito', async ({ browser }) => {
  const OUTRA = '2026-11-12';
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(16) });
  const primeiro = await abrirConta(browser, servidor, CONTAS.operador);
  const segundo = await abrirConta(browser, servidor, CONTAS.operador);
  await mudarData(segundo.page, OUTRA);
  await atualizarAEscala(primeiro.page);
  await expect.poll(() => servidor.gravacoes.some(g => g.chave === `dia:${DIA}`)).toBe(true);
  await segundo.page.evaluate(async () => {
    const { S } = await import('./js/state.js');
    const { gravarAlteracao } = await import('./js/actions.js');
    S.av['PR-BTB'] = !S.av['PR-BTB'];
    gravarAlteracao('mod', 'PR-BTB: mudou');
  });
  await expect.poll(() => servidor.dias.has(OUTRA)).toBe(true);
  await expect(avisoDoConflito(segundo.page)).toBeHidden();
  expect(servidor.gravacoes.filter(g => g.chave === 'cadastro')).toEqual([]);
  await fecharContas(primeiro, segundo);
});
