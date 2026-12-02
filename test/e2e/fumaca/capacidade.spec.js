// Fumaça (C17): o dia no limite. Quarenta Voos Locais pedidos para as 08:20 (sem aprovação: Pedro, 30/11) por alunos que
// só podem nesse horário (as limitações deles: sem elas, o motor poria cada um em outro horário), e "Atualizar a escala":
// seis voam (os seis primeiros registrados), e os outros 34 esperam, numerados de 1º a 34º na ordem do registro. Os C152 todos
// ocupados às 10:10 (dezesseis navegações de 2 h para doze aviões que voam navegação): os quatro que não couberam esperam
// pelo horário (presos a ele), na ordem do registro, e o "+ Agendar voo" na data aprovada não oferece nenhum C152 livre nesse horário. A
// frota curta (quatro C152 disponíveis, os outros indisponíveis) com seis locais às 08:20: quatro voam, só nos
// disponíveis, e dois esperam. Os pedidos de cada um conferidos (voa, espera ou o porquê)
import { test, expect, atualizarAEscala, abrirEscala, aprovar } from '../fixtures.js';
import { lerVoos, lerProcessamento, abrirAgendamento, campoDoAgendamento, dialogoDoAgendamento } from '../telas/operacao.js';
import { C152, mundo, frotaCurta, pedido, presosAs, abrirLocal, fonteLocal, comHistorico, semGravacoes, conferirInvariantes } from './mundo.js';
import { FROTA_POR_TIPO } from '../../helpers/estado.js';

test.describe.configure({ timeout: 60_000 });

test('(C17) quarenta Voos Locais para as 08:20 e "Atualizar a escala": seis voam (os primeiros registrados), 34 esperam de 1º a 34º na ordem do registro', async ({ page }) => {
  const agenda = Array.from({ length: 40 }, (_, i) => pedido(1 + i, 1000 + i, { horario: '08:20' }));
  await abrirLocal(page, { estado: mundo({ alunos: 44, presos: presosAs('08:20', Array.from({ length: 40 }, (_, i) => 1000 + i)) }), agenda });
  const fonte = fonteLocal(page);
  await comHistorico(fonte, () => atualizarAEscala(page));
  await expect.poll(async () => (await fonte.dia()).importadas.length).toBe(40);
  await abrirEscala(page);
  const das0820 = (await lerVoos(page)).filter(v => v.inicio === '08:20' && !v.cancelado);
  expect(das0820.map(v => v.aluno).sort()).toEqual(Array.from({ length: 6 }, (_, i) => `Aluno ${1000 + i}`));
  // A lista de espera: um lugar para cada um dos outros, na ordem do registro
  const linhas = await lerProcessamento(page);
  for (let i = 6; i < 40; i++) {
    expect(linhas.find(l => l.nome === `Aluno ${1000 + i}`).situacao, `Aluno ${1000 + i}`).toBe(`Em espera às 08:20 · ${i - 5}º`);
  }
  await conferirInvariantes(page, fonte);
});

test('(C17) os C152 todos ocupados às 10:10: os quatro que não couberam esperam, na ordem do registro; na data aprovada, "+ Agendar voo" não tem C152 livre nesse horário', async ({ page }) => {
  // Dezesseis navegações de 2 h às 10:10 no C152 (os doze que voam navegação: o PR-JPL só voa Parafuso)
  const agenda = Array.from({ length: 16 }, (_, i) => pedido(1 + i, 1006 + i, { missao: 'Navegação', horas: 2, horario: '10:10' }));
  await abrirLocal(page, { estado: mundo({ alunos: 40, presos: presosAs('10:10', Array.from({ length: 16 }, (_, i) => 1006 + i)) }), agenda });
  const fonte = fonteLocal(page);
  await comHistorico(fonte, () => atualizarAEscala(page));
  const voos = (await lerVoos(page)).filter(v => !v.cancelado);
  const voam = new Set(voos.map(v => v.aluno));
  expect(voos.filter(v => v.tipo === 'C152' && v.inicio === '10:10')).toHaveLength(FROTA_POR_TIPO.C152.length - 1);
  // Quem não coube espera pelo horário (numerado na ordem do registro), ou diz por que não coube, no Processamento e nos
  // avisos da escala
  const linhas = await lerProcessamento(page);
  const fora = agenda.filter(p => !voam.has(p.aluno_nome));
  expect(fora).toHaveLength(16 - (FROTA_POR_TIPO.C152.length - 1));
  let lugar = 0;
  // (os quatro esperam: nenhum tem outro motivo para ficar fora)
  for (const p of fora) expect(linhas.find(l => l.nome === p.aluno_nome).situacao, p.aluno_nome).toBe(`Em espera às 10:10 · ${++lugar}º`);
  await conferirInvariantes(page, fonte);

  // Na data aprovada, "+ Agendar voo" às 10:10: cada C152 diz por que não serve (o voo fixo dele), e fechar o diálogo não
  // grava nada
  await abrirEscala(page);
  await comHistorico(fonte, () => aprovar(page));
  await semGravacoes(fonte, async () => {
    await abrirAgendamento(page, 1030);
    await campoDoAgendamento(page, 'missao').selectOption('Navegação');
    await campoDoAgendamento(page, 'horario').selectOption('610');
    const opcoes = await campoDoAgendamento(page, 'recurso').locator('option').evaluateAll(os => os.map(o => ({ valor: o.value, texto: o.textContent.trim() })));
    const c152 = opcoes.filter(o => FROTA_POR_TIPO.C152.includes(o.valor));
    expect(c152.length).toBeGreaterThan(0);
    for (const o of c152) expect(o.texto, `${o.valor} às 10:10`).toMatch(/ — /);
    await page.keyboard.press('Escape');
    await expect(dialogoDoAgendamento(page)).toBeHidden();
  });
});

test('(C17) a frota curta: seis Voos Locais às 08:20 com quatro C152 disponíveis: quatro voam, só nos disponíveis, e os outros dois esperam, na ordem do registro', async ({ page }) => {
  const agenda = Array.from({ length: 6 }, (_, i) => pedido(300 + i, 1020 + i, { horario: '08:20' }));
  await abrirLocal(page, { estado: frotaCurta({ presos: presosAs('08:20', [1020, 1021, 1022, 1023, 1024, 1025]) }), agenda });
  const fonte = fonteLocal(page);
  await comHistorico(fonte, () => atualizarAEscala(page));
  // Os quatro primeiros registrados voam, um em cada C152 disponível; nenhum nos indisponíveis
  const voos = (await lerVoos(page)).filter(v => !v.cancelado);
  expect(voos.map(v => `${v.aluno} ${v.inicio} ${v.conflito}`).sort()).toEqual([1020, 1021, 1022, 1023].map(id => `Aluno ${id} 08:20 false`));
  expect(voos.map(v => v.recurso).sort()).toEqual([...C152].sort());
  // Os outros dois esperam o horário, na ordem do registro
  const linhas = await lerProcessamento(page);
  expect([1024, 1025].map(id => linhas.find(l => l.nome === `Aluno ${id}`).situacao)).toEqual(['Em espera às 08:20 · 1º', 'Em espera às 08:20 · 2º']);
  await conferirInvariantes(page, fonte);
});
