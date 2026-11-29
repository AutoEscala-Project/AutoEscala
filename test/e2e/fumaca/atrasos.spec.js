// Fumaça (C9): o atraso que invade o voo seguinte do mesmo avião. Na data aprovada, os horários da escala ficam, e o aviso
// "Atraso: …" diz que a nova decolagem se sobrepõe ao voo seguinte; o seguinte também atrasado, depois do pouso do primeiro,
// tira o aviso. Fora da escala aprovada, o voo seguinte sai do horário novo do atrasado (a escala é refeita em volta dele).
// As invariantes leem o intervalo efetivo (o do atraso): nenhum voo cobre outro dele sem o aviso
import { test, expect, atualizarAEscala, abrirEscala, aprovar, refazer, textosDaEscala } from '../fixtures.js';
import { lerVoos, lerMapa, mudarStatus, detalheDoStatus } from '../telas/operacao.js';
import { C152, frotaCurta, pedidosDaFrotaCurta, abrirLocal, fonteLocal, comHistorico, conferirInvariantes } from './mundo.js';

test.describe.configure({ timeout: 60_000 });

const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const foto = v => `${v.aluno} ${v.inicio} ${v.recurso} ${v.instrutor}`;
// Dois voos seguidos no mesmo C152 (o segundo depois do pouso do primeiro, com menos de uma hora entre eles)
function seguidos(voos) {
  const ativos = voos.filter(v => !v.cancelado && C152.includes(v.recurso)).sort((x, y) => x.a - y.a);
  for (const x of ativos) {
    const y = ativos.find(v => v.recurso === x.recurso && v.a >= x.b && v.a - x.b < 60);
    if (y) return [x, y];
  }
  return [];
}
const avisosDeAtraso = page => textosDaEscala(page, 'avisos').filter({ hasText: 'Atraso: a nova decolagem' });

test('(C9) na data aprovada, o atraso de 60 min invade o voo seguinte do mesmo avião: o aviso diz; o seguinte atrasado para depois do pouso tira o aviso; nenhum horário da escala muda', async ({ page }) => {
  await abrirLocal(page, { estado: frotaCurta(), agenda: pedidosDaFrotaCurta() });
  const fonte = fonteLocal(page);
  await comHistorico(fonte, () => atualizarAEscala(page));
  await abrirEscala(page);
  await comHistorico(fonte, () => aprovar(page));
  const aprovada = await lerVoos(page);
  const [x, y] = seguidos(aprovada);
  expect(x, 'dois voos seguidos no mesmo avião').toBeTruthy();

  // O primeiro atrasa 60 min: o aviso, uma vez, com o horário efetivo e o voo atingido; os horários da escala ficam
  const nova = x.a + 60;
  await comHistorico(fonte, () => mudarStatus(page, x.aluno, 'Atrasado', { decolagem: hm(nova) }), { entradas: 1 });
  await expect(detalheDoStatus(page, x.aluno)).toHaveText(`nova decolagem ${hm(nova)}`);
  await expect(avisosDeAtraso(page)).toHaveCount(1);
  await expect(avisosDeAtraso(page)).toContainText(`Atraso: a nova decolagem às ${hm(nova)} (pouso às ${hm(nova + x.b - x.a)}) se sobrepõe ao voo das ${y.inicio} de ${y.aluno}: mesmo recurso (${x.recurso})`);
  const atrasada = await lerVoos(page);
  expect(atrasada.map(foto)).toEqual(aprovada.map(foto));
  expect(atrasada.find(v => v.fKey === x.fKey)).toMatchObject({ ea: nova, eb: nova + x.b - x.a });
  await conferirInvariantes(page, fonte);

  // O seguinte também atrasa, para depois do pouso do primeiro: o aviso sai
  const depoisDoPouso = nova + x.b - x.a + 10;
  await comHistorico(fonte, () => mudarStatus(page, y.aluno, 'Atrasado', { decolagem: hm(depoisDoPouso) }), { entradas: 1 });
  await expect(avisosDeAtraso(page)).toHaveCount(0);
  expect((await lerVoos(page)).map(foto)).toEqual(aprovada.map(foto));
  await conferirInvariantes(page, fonte);
});

test('(C9) fora da escala aprovada, o voo seguinte sai do horário novo do atrasado: a escala é refeita em volta dele, sem aviso', async ({ page }) => {
  await abrirLocal(page, { estado: frotaCurta(), agenda: pedidosDaFrotaCurta() });
  const fonte = fonteLocal(page);
  await comHistorico(fonte, () => atualizarAEscala(page));
  const [x, y] = seguidos(await lerVoos(page));
  expect(x, 'dois voos seguidos no mesmo avião').toBeTruthy();
  const nova = x.a + 60;
  await comHistorico(fonte, async () => {
    await mudarStatus(page, x.aluno, 'Atrasado', { decolagem: hm(nova) });
    await refazer(page);
  }, { entradas: 1 });
  await expect(detalheDoStatus(page, x.aluno)).toHaveText(`nova decolagem ${hm(nova)}`);
  await expect(avisosDeAtraso(page)).toHaveCount(0);
  // O seguinte continua na escala, mas não mais no avião no horário novo do atrasado (outro avião, ou outro horário)
  const depois = await lerVoos(page);
  const seguinte = depois.find(v => v.aluno === y.aluno && !v.cancelado);
  expect(seguinte, `${y.aluno} continua na escala`).toBeTruthy();
  expect(seguinte.recurso === x.recurso && seguinte.a < nova + x.b - x.a && nova < seguinte.b, `${y.aluno} fora do horário novo de ${x.aluno}`).toBe(false);
  await conferirInvariantes(page, fonte);
});

// Fora da escala aprovada, o motor refaz a escala em volta do horário novo do atrasado e pode pôr outro voo no horário de
// antes dele: o mapa (Por recurso e Por instrutor) desenha o atrasado no horário novo (intervaloEfetivo), com a marca do
// atraso, como a Lista o diz, e nenhuma barra fica por cima da dele
test('(C9) fora da escala aprovada, o mapa desenha o voo atrasado no horário novo, nos dois eixos, com a marca do atraso, e nenhuma barra fica por cima da dele', async ({ page }) => {
  await abrirLocal(page, { estado: frotaCurta(), agenda: pedidosDaFrotaCurta() });
  const fonte = fonteLocal(page);
  await atualizarAEscala(page);
  const [x] = seguidos(await lerVoos(page));
  const nova = x.a + 60;
  await mudarStatus(page, x.aluno, 'Atrasado', { decolagem: hm(nova) });
  await refazer(page);
  for (const [vista, chave] of [['eq', x.recurso], ['ins', null]]) {
    const linha = (await lerMapa(page, vista)).find(l => (chave ? l.chave === chave : l.rotulo === x.instrutor));
    const barra = linha.barras.find(b => b.chave === x.fKey);
    expect([barra.inicio, barra.fim, barra.status], `${vista}: a barra do atrasado no horário novo, com a marca`).toEqual([hm(nova), hm(nova + x.b - x.a), 'Atrasado']);
    const juntas = linha.barras.filter(b => b !== barra && b.status !== 'Cancelado' && b.a < barra.b && barra.a < b.b);
    expect(juntas.map(b => b.t1), `${vista}: nenhuma barra por cima da dele`).toEqual([]);
  }
  await conferirInvariantes(page, fonte);
});
