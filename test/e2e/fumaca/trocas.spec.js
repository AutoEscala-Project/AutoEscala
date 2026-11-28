// Fumaça (C8): trocar os horários de dois alunos na data aprovada, pelo editor do voo. O primeiro vai para o horário do
// outro no mesmo avião: o editor avisa, e "Salvar mesmo assim" deixa os dois em conflito; o segundo vai para o horário de
// antes do primeiro, e os conflitos saem. Os dois ficam fixos nos lugares novos, com uma entrada no Histórico cada; o ↶ de
// cada entrada desfaz a troca, passo a passo, até a escala aprovada de antes. Nenhum outro voo muda
import { test, expect, atualizarAEscala, abrirEscala, aprovar, editarPelaLista, perguntaDoRefazer, abrirHistorico, entradasDoHistorico } from '../fixtures.js';
import { lerVoos, lerAvisos, campoDoEditor, salvarNoEditor, reverterNoHistorico, fecharHistorico } from '../telas/operacao.js';
import { C152, frotaCurta, pedidosDaFrotaCurta, abrirLocal, fonteLocal, comHistorico, conferirInvariantes } from './mundo.js';

test.describe.configure({ timeout: 60_000 });

const foto = v => `${v.aluno} ${v.inicio} ${v.recurso} ${v.instrutor} ${v.fixo} ${v.conflito}`;
// Dois voos de 1 h no mesmo C152, em horários diferentes, cujos INVAs estão livres no horário do outro
function parParaTrocar(voos) {
  const livre = (nome, v, exceto) => !voos.some(x => !x.cancelado && x.instrutor === nome && x !== exceto && x.a < v.b && v.a < x.b);
  for (const x of voos.filter(v => C152.includes(v.recurso))) {
    const y = voos.find(v => v !== x && v.recurso === x.recurso && v.a > x.a && v.b - v.a === x.b - x.a && livre(x.instrutor, v, x) && livre(v.instrutor, x, v));
    if (y) return [x, y];
  }
  return [];
}

test('(C8) trocar os horários de dois alunos na data aprovada: o primeiro em conflito até o segundo sair; os dois fixos nos lugares novos; o ↶ desfaz cada passo', async ({ page }) => {
  await abrirLocal(page, { estado: frotaCurta(), agenda: pedidosDaFrotaCurta() });
  const fonte = fonteLocal(page);
  await comHistorico(fonte, () => atualizarAEscala(page));
  await abrirEscala(page);
  await comHistorico(fonte, () => aprovar(page));
  const aprovada = await lerVoos(page);
  const [a, b] = parParaTrocar(aprovada);
  expect(a, 'dois voos no mesmo avião para trocar').toBeTruthy();

  // A no horário de B: o editor avisa; "Salvar mesmo assim" grava, e A e B ficam em conflito (o avião nos dois)
  await comHistorico(fonte, async () => {
    await editarPelaLista(page, a.fKey);
    await campoDoEditor(page, 'horario').selectOption(String(b.a));
    expect((await salvarNoEditor(page)).length, 'o editor avisa antes de salvar').toBeGreaterThan(0);
  }, { entradas: 1 });
  await expect(perguntaDoRefazer(page)).toBeHidden();
  let voos = await lerVoos(page);
  expect(voos.find(v => v.fKey === a.fKey)).toMatchObject({ inicio: b.inicio, fixo: true, conflito: true });
  expect((await lerAvisos(page)).filter(x => x.grupo === 'conflitos').length).toBeGreaterThan(0);
  await conferirInvariantes(page, fonte, { mapa: false });

  // B no horário de antes de A: os conflitos saem; os dois fixos nos lugares novos, e nenhum outro voo muda
  await comHistorico(fonte, async () => {
    await editarPelaLista(page, b.fKey);
    await campoDoEditor(page, 'horario').selectOption(String(a.a));
    await salvarNoEditor(page);
  }, { entradas: 1 });
  voos = await lerVoos(page);
  expect(voos.find(v => v.fKey === a.fKey)).toMatchObject({ inicio: b.inicio, recurso: a.recurso, fixo: true, conflito: false });
  expect(voos.find(v => v.fKey === b.fKey)).toMatchObject({ inicio: a.inicio, recurso: b.recurso, fixo: true, conflito: false });
  expect((await lerAvisos(page)).filter(x => x.grupo === 'conflitos')).toEqual([]);
  for (const v of aprovada.filter(x => ![a.fKey, b.fKey].includes(x.fKey))) expect(foto(voos.find(x => x.fKey === v.fKey)), v.aluno).toBe(foto(v));
  expect([(await fonte.dia()).fixos[a.fKey].a, (await fonte.dia()).fixos[b.fKey].a]).toEqual([b.a, a.a]);
  await abrirHistorico(page);
  await expect(entradasDoHistorico(page, `Voo editado: ${a.aluno}`)).toHaveCount(1);
  await expect(entradasDoHistorico(page, `Voo editado: ${b.aluno}`)).toHaveCount(1);
  await fecharHistorico(page);
  await conferirInvariantes(page, fonte);

  // O ↶ de B: B volta ao horário dele, e o conflito volta (os dois no mesmo avião e horário); o ↶ de A: a escala aprovada de antes
  await comHistorico(fonte, () => reverterNoHistorico(page, `Voo editado: ${b.aluno}`));
  voos = await lerVoos(page);
  expect(voos.find(v => v.fKey === b.fKey).inicio).toBe(b.inicio);
  expect([a, b].some(x => voos.find(v => v.fKey === x.fKey).conflito), 'A e B no mesmo avião e horário: o conflito').toBe(true);
  await conferirInvariantes(page, fonte, { mapa: false });
  await comHistorico(fonte, () => reverterNoHistorico(page, `Voo editado: ${a.aluno}`));
  expect((await lerVoos(page)).map(foto)).toEqual(aprovada.map(foto));
  expect((await lerAvisos(page)).filter(x => x.grupo === 'conflitos')).toEqual([]);
  await conferirInvariantes(page, fonte);
});
