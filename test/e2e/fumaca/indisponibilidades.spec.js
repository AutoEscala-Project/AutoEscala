// Fumaça (C2, C3, C4): o que falta depois de a data ser aprovada, com o dia andando. Um avião vai para a manutenção (o
// "Disponível" desligado em Recursos): os voos dele ficam em conflito, no lugar, e "Trocar o avião" das Sugestões os põe em
// outro, um a um, sem mexer nos outros voos. Um INVA não vem mais (o "Vem" desligado): "Trocar o instrutor", sem repetir
// um INVA que já voa no horário; e o INVA que sai às 14:00 (Editar faixas): só os voos dele das 14:00 em diante ficam em
// conflito. A revisão de 50 horas para um avião: o voo que passaria dela fica em conflito, vai para outro avião, e
// "Revisão feita" tira o resto. As invariantes depois de cada passo, uma entrada no Histórico por ação
// O voo que já pousou e fica em conflito quando o avião ou o INVA deixa de estar disponível depois (B1) é um test.fixme
import { readFileSync } from 'node:fs';
import {
  test, expect, irPara, atualizarAEscala, abrirEscala, aprovar, alternarDisponivel, alternarVem, editarFaixas, horasDoRecurso, revisaoFeita, textosDaEscala, exportar
} from '../fixtures.js';
import { lerVoos, lerMapa, lerAvisos, mudarStatus, abrirSugestoesDoConflito, opcoesDasSugestoes, aplicarSugestao, cancelarPelasSugestoes, gavetaDasSugestoes } from '../telas/operacao.js';
import { CONTAS, mundo, pedido, pedidosDoDia, abrirLocal, fonteLocal, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, comHistorico, conferirInvariantes } from './mundo.js';
import { FROTA_POR_TIPO } from '../../helpers/estado.js';

test.describe.configure({ timeout: 60_000 });

// Quatro C152 na data (os outros indisponíveis; o PR-JPL, o acrobático, só voa Parafuso), com 45 h até a revisão cada um,
// e nove locais de 1 h, três em cada horário (06:30, 08:20 e 10:10): um dos quatro voa três vezes, e em cada horário um
// fica livre. O resto do dia nos outros tipos
const C152 = ['PP-LJV', 'PR-BTB', 'PR-IGU', 'PR-MLB'];
const frotaCurta = () => mundo({
  alunos: 40, extra: e => {
    for (const r of FROTA_POR_TIPO.C152) e.av[r] = C152.includes(r);
    e.horas = Object.fromEntries(C152.map(r => [r, 45]));
  }
});
const pedidosDaFrotaCurta = () => [
  ...pedidosDoDia(16).filter(p => p.recurso !== 'C152'),
  ...['06:30', '08:20', '10:10'].flatMap((horario, k) => Array.from({ length: 3 }, (_, i) => pedido(100 + 3 * k + i, 1030 + 3 * k + i, { horario })))
];
const foto = v => `${v.aluno} ${v.inicio} ${v.recurso} ${v.instrutor} ${v.fixo}`;
const comMaisVoos = (voos, campo) => {
  const conta = new Map();
  for (const v of voos.filter(x => !x.cancelado)) conta.set(v[campo], (conta.get(v[campo]) || 0) + 1);
  return [...conta].sort((x, y) => y[1] - x[1])[0];
};
// "Cancelar o voo" nas Sugestões abertas, com o motivo que veio marcado; devolve o motivo
async function comMotivo(page, fonte) {
  let motivo;
  await comHistorico(fonte, async () => { motivo = await cancelarPelasSugestoes(page); }, { entradas: 1 });
  return motivo;
}
const conflitosDe = async page => (await lerAvisos(page)).filter(a => a.grupo === 'conflitos');

// Aplica, no conflito de cada voo dado, a primeira Sugestão que começa com o texto, e confere que o voo ficou fixo, sem
// conflito; devolve os voos depois
async function resolverCom(page, fonte, voos, texto) {
  for (const v of voos) {
    await abrirSugestoesDoConflito(page, v.fKey);
    const primeira = opcoesDasSugestoes(page).filter({ hasText: texto }).first();
    await expect(primeira, `${v.aluno}: "${texto}…" nas Sugestões`).toBeVisible();
    const opcao = (await primeira.locator('span').first().textContent()).trim();
    await comHistorico(fonte, () => aplicarSugestao(page, texto), { entradas: 1 });
    const depois = (await lerVoos(page)).find(x => x.fKey === v.fKey);
    expect([depois.conflito, depois.fixo, depois.inicio], `${v.aluno} resolvido no mesmo horário: ${opcao}`).toEqual([false, true, v.inicio]);
    await conferirInvariantes(page, fonte, { mapa: false, pedidos: false });
  }
  return lerVoos(page);
}

test('(C2) um avião vai para a manutenção com a data aprovada e o dia andando: os voos dele ficam em conflito; "Trocar o avião" põe cada um em outro, e nenhum outro voo muda', async ({ page }) => {
  await abrirLocal(page, { estado: frotaCurta(), agenda: pedidosDaFrotaCurta() });
  const fonte = fonteLocal(page);
  await comHistorico(fonte, () => atualizarAEscala(page));
  await abrirEscala(page);
  await comHistorico(fonte, () => aprovar(page));
  await conferirInvariantes(page, fonte);
  const aprovada = await lerVoos(page);
  const [aviao, quantos] = comMaisVoos(aprovada.filter(v => C152.includes(v.recurso)), 'recurso');
  expect(quantos, `${aviao} voa três vezes`).toBeGreaterThanOrEqual(3);
  // O dia andando: o primeiro voo de outro avião decola e pousa
  const outro = aprovada.find(v => C152.includes(v.recurso) && v.recurso !== aviao);
  for (const status of ['Em Voo', 'Pousou']) await comHistorico(fonte, () => mudarStatus(page, outro.aluno, status), { entradas: 1 });

  // A manutenção: nenhum voo sai; os do avião ficam em conflito, cada um uma vez nos avisos, e o mapa diz "em manutenção"
  await comHistorico(fonte, () => alternarDisponivel(page, aviao, false), { entradas: 1 });
  await abrirEscala(page);
  const doAviao = aprovada.filter(v => v.recurso === aviao);
  const emConflito = (await lerVoos(page)).filter(v => v.conflito);
  expect(emConflito.map(v => v.fKey).sort()).toEqual(doAviao.map(v => v.fKey).sort());
  for (const v of emConflito) await expect(textosDaEscala(page, 'conflitos').filter({ hasText: v.aluno })).toContainText(['o avião está indisponível']);
  const linhaDoAviao = (await lerMapa(page, 'eq')).find(l => l.chave === aviao);
  expect(linhaDoAviao.manutencao).toBe(true);
  await conferirInvariantes(page, fonte);

  // "Trocar o avião" em cada um: no mesmo horário, outro C152 livre
  const depois = await resolverCom(page, fonte, emConflito, 'Trocar o avião: ');
  for (const v of emConflito) expect(depois.find(x => x.fKey === v.fKey).recurso).not.toBe(aviao);
  expect(await conflitosDe(page)).toEqual([]);
  // Nenhum outro voo mudou (o horário, o avião, o INVA, o pino); o que pousou continua pousado
  for (const v of aprovada.filter(x => x.recurso !== aviao)) expect(foto(depois.find(x => x.fKey === v.fKey)), v.aluno).toBe(foto(v));
  expect(depois.find(x => x.fKey === outro.fKey).status).toBe('Pousou');
  // O mapa: a linha do avião em manutenção sem voo
  expect((await lerMapa(page, 'eq')).find(l => l.chave === aviao).barras).toEqual([]);
  await conferirInvariantes(page, fonte);
});

// B1: em js/conferencia.js, só o Cancelado deixa de ser conferido de novo; o Pousou e o Em Voo continuam conferidos contra
// o "Disponível" do avião (a data toda) e o "Vem" do INVA, e js/reparo.js só tira o "Soltar" do voo em andamento
test.fixme('(B1) o avião que vai para a manutenção depois do almoço (ou o INVA que não vem mais) põe em conflito os voos que já pousaram de manhã, e as Sugestões oferecem trocar o avião de um voo pousado', async ({ page }) => {
  await abrirLocal(page, { estado: frotaCurta(), agenda: pedidosDaFrotaCurta() });
  const fonte = fonteLocal(page);
  await atualizarAEscala(page);
  await abrirEscala(page);
  await aprovar(page);
  const aprovada = await lerVoos(page);
  const [aviao] = comMaisVoos(aprovada.filter(v => C152.includes(v.recurso)), 'recurso');
  const primeiro = aprovada.filter(v => v.recurso === aviao).sort((x, y) => x.a - y.a)[0];
  for (const status of ['Em Voo', 'Pousou']) await comHistorico(fonte, () => mudarStatus(page, primeiro.aluno, status));
  await comHistorico(fonte, () => alternarDisponivel(page, aviao, false));
  await abrirEscala(page);
  const voos = await lerVoos(page);
  expect(voos.find(v => v.fKey === primeiro.fKey).conflito, 'o voo pousado não fica em conflito').toBe(false);
  expect((await conflitosDe(page)).map(a => a.reparo), 'nem tem as Sugestões').not.toContain(primeiro.fKey);
  // Os outros do avião, sim
  expect(voos.filter(v => v.recurso === aviao && v.fKey !== primeiro.fKey).every(v => v.conflito)).toBe(true);
  // E o INVA dele que não vem mais (depois do pouso) também não o põe em conflito
  await comHistorico(fonte, () => alternarVem(page, Number(primeiro.instrutor.slice(-2)), false));
  await abrirEscala(page);
  expect((await lerVoos(page)).find(v => v.fKey === primeiro.fKey).conflito).toBe(false);
});

test('(C3) um INVA não vem mais com a data aprovada: "Trocar o instrutor" em cada voo dele, sem repetir um INVA que já voa no horário; o INVA que sai às 14:00 só deixa em conflito os voos das 14:00 em diante, não o que já pousou', async ({ browser }) => {
  // Dez INVAs vêm (os quatro de nível A09, que voam tudo, entre eles); 24 pedidos: alguém voa três vezes
  const vem = [1, 2, 3, 4, 5, 6, 9, 18, 27, 36];
  const servidor = servidorDoMundo({ estado: mundo({ extra: e => { e.ins.forEach(x => { x.on = vem.includes(x.id); }); } }), solicitacoes: pedidosDoDia(24) });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const o = operador.page;
  await comHistorico(fonte, () => atualizarAEscala(o));
  await abrirEscala(o);
  await comHistorico(fonte, () => aprovar(o));
  await conferirInvariantes(o, fonte);
  const aprovada = await lerVoos(o);
  const [doente, quantos] = comMaisVoos(aprovada, 'instrutor');
  expect(quantos, `${doente} voa três vezes`).toBeGreaterThanOrEqual(3);
  const id = Number(doente.slice(-2));

  // O INVA não vem: os voos dele ficam em conflito, no lugar, com o porquê
  await comHistorico(fonte, () => alternarVem(o, id, false), { entradas: 1 });
  await abrirEscala(o);
  const emConflito = (await lerVoos(o)).filter(v => v.conflito);
  expect(emConflito.map(v => v.fKey).sort()).toEqual(aprovada.filter(v => v.instrutor === doente).map(v => v.fKey).sort());
  for (const v of emConflito) await expect(textosDaEscala(o, 'conflitos').filter({ hasText: v.aluno })).toContainText(['o instrutor não está disponível']);
  await conferirInvariantes(o, fonte, { mapa: false });

  // Cada um com outro INVA: nenhuma sugestão traz um INVA que já voa naquele horário (os que já receberam um voo dele também)
  for (const v of emConflito) {
    await abrirSugestoesDoConflito(o, v.fKey);
    const agora = await lerVoos(o);
    const nomes = (await opcoesDasSugestoes(o).allTextContents()).map(t => (t.match(/Trocar o instrutor: (Instrutor \d\d)/) || [])[1]).filter(Boolean);
    expect(nomes.length, `${v.aluno}: alguém para dar o voo`).toBeGreaterThan(0);
    for (const nome of nomes) {
      const ocupado = agora.find(x => !x.cancelado && x.instrutor === nome && x.fKey !== v.fKey && x.a < v.b && v.a < x.b);
      expect(ocupado, `${nome} sugerido para ${v.aluno} às ${v.inicio}, e já voa com ${ocupado && ocupado.aluno}`).toBeUndefined();
      expect(nome).not.toBe(doente);
    }
    await o.keyboard.press('Escape');
    await expect(gavetaDasSugestoes(o)).toBeHidden();
    await resolverCom(o, fonte, [v], 'Trocar o instrutor: ');
  }
  const trocados = await lerVoos(o);
  for (const v of emConflito) expect(trocados.find(x => x.fKey === v.fKey).instrutor).not.toBe(doente);
  expect(await conflitosDe(o)).toEqual([]);
  for (const v of aprovada.filter(x => x.instrutor !== doente)) expect(foto(trocados.find(x => x.fKey === v.fKey)), v.aluno).toBe(foto(v));
  await conferirInvariantes(o, fonte);

  // O INVA que sai às 14:00: o primeiro voo dele já pousou; Editar faixas 06:30–14:00 deixa em conflito só os voos dele
  // que começam das 14:00 em diante
  const sai = [...new Set(trocados.map(v => v.instrutor))].find(n => n !== doente
    && trocados.some(v => v.instrutor === n && v.a < 14 * 60) && trocados.some(v => v.instrutor === n && v.a >= 14 * 60));
  expect(sai, 'um INVA com voos antes e depois das 14:00').toBeTruthy();
  const dele = trocados.filter(v => v.instrutor === sai).sort((x, y) => x.a - y.a);
  for (const status of ['Em Voo', 'Pousou']) await comHistorico(fonte, () => mudarStatus(o, dele[0].aluno, status), { entradas: 1 });
  await comHistorico(fonte, () => editarFaixas(o, Number(sai.slice(-2)), { faixas: [{ de: '06:30', ate: '14:00' }] }), { entradas: 1 });
  await abrirEscala(o);
  const comFaixa = await lerVoos(o);
  expect(comFaixa.filter(v => v.conflito).map(v => v.fKey).sort()).toEqual(dele.filter(v => v.a >= 14 * 60).map(v => v.fKey).sort());
  expect(comFaixa.find(v => v.fKey === dele[0].fKey)).toMatchObject({ status: 'Pousou', conflito: false });
  await conferirInvariantes(o, fonte, { mapa: false });
  // Resolvidos: outro INVA no mesmo horário, quando há; senão, cancelado (o motivo do conflito já vem marcado)
  for (const v of comFaixa.filter(x => x.conflito)) {
    await abrirSugestoesDoConflito(o, v.fKey);
    if (await opcoesDasSugestoes(o).filter({ hasText: 'Trocar o instrutor: ' }).count()) {
      await o.keyboard.press('Escape');
      await resolverCom(o, fonte, [v], 'Trocar o instrutor: ');
    } else {
      expect(await comMotivo(o, fonte)).toBe('Instrutor indisponível');
      expect((await lerVoos(o)).find(x => x.fKey === v.fKey).cancelado).toBe(true);
    }
  }
  expect(await conflitosDe(o)).toEqual([]);
  await conferirInvariantes(o, fonte);
  await fecharContas(operador);
});

test('(C4) a revisão de 50 horas para um avião na data aprovada: o voo que passaria dela fica em conflito e vai para outro avião; o CSV diz onde ele para; "Revisão feita" tira o resto', async ({ page }) => {
  await abrirLocal(page, { estado: frotaCurta(), agenda: pedidosDaFrotaCurta() });
  const fonte = fonteLocal(page);
  await comHistorico(fonte, () => atualizarAEscala(page));
  await abrirEscala(page);
  await comHistorico(fonte, () => aprovar(page));
  const aprovada = await lerVoos(page);
  const [aviao, quantos] = comMaisVoos(aprovada.filter(v => C152.includes(v.recurso)), 'recurso');
  expect(quantos).toBeGreaterThanOrEqual(3);
  const doAviao = aprovada.filter(v => v.recurso === aviao).sort((x, y) => x.a - y.a);

  // 1,5 h até a revisão: o primeiro voo de 1 h cabe; os seguintes passariam dela e ficam em conflito, no lugar
  await comHistorico(fonte, async () => {
    const campo = await horasDoRecurso(page, aviao);
    await campo.fill('1.5');
    await campo.press('Tab');
  }, { entradas: 1 });
  await abrirEscala(page);
  const passariam = (await lerVoos(page)).filter(v => v.conflito);
  expect(passariam.map(v => v.fKey).sort()).toEqual(doAviao.slice(1).map(v => v.fKey).sort());
  for (const v of passariam) await expect(textosDaEscala(page, 'conflitos').filter({ hasText: v.aluno })).toContainText(['o avião passaria da revisão de 50 horas']);
  await expect(textosDaEscala(page, 'avisos').filter({ hasText: 'Aeronave parou para revisão de 50 horas' })).toHaveCount(1);
  await conferirInvariantes(page, fonte, { mapa: false });
  // O CSV diz onde o avião para (a exportação não muda nada)
  const [download] = await exportar(page, 'csv');
  expect(readFileSync(await download.path(), 'utf8')).toContain('Avião para para a revisão de 50 horas');

  // O primeiro que passaria vai para outro avião, no mesmo horário
  const [primeiro, ...resto] = passariam;
  await resolverCom(page, fonte, [primeiro], 'Trocar o avião: ');
  expect((await lerVoos(page)).find(v => v.fKey === primeiro.fKey).recurso).not.toBe(aviao);

  // "Revisão feita": 50 h de novo, e o resto volta a caber no avião, sem conflito
  await comHistorico(fonte, () => revisaoFeita(page, aviao), { entradas: 1 });
  await expect(await horasDoRecurso(page, aviao)).toHaveValue('50');
  await abrirEscala(page);
  const depois = await lerVoos(page);
  for (const v of resto) expect(depois.find(x => x.fKey === v.fKey)).toMatchObject({ recurso: aviao, conflito: false });
  expect(await conflitosDe(page)).toEqual([]);
  await irPara(page, 'esc');
  await conferirInvariantes(page, fonte);
});
