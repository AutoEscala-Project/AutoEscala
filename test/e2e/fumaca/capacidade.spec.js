// Fumaça (C17): o dia no limite. Quarenta Voos Locais pedidos para as 08:20, todos aguardando, e "Aprovar todos": seis voam
// (os seis primeiros registrados), e os outros 34 esperam, numerados de 1º a 34º na ordem do registro. Os C152 todos
// ocupados às 10:10 (dezesseis navegações de 2 h para doze aviões que voam navegação): quem não coube espera pelo horário,
// na ordem do registro, ou diz por quê, e o
// "+ Agendar voo" na data aprovada não oferece nenhum C152 livre nesse horário. Os pedidos de cada um conferidos (voa,
// espera ou o porquê)
import { test, expect, irPara, atualizarAEscala, abrirEscala, aprovar, botaoDosPedidos, textosDaEscala } from '../fixtures.js';
import { lerVoos, lerProcessamento, abrirAgendamento, campoDoAgendamento, dialogoDoAgendamento } from '../telas/operacao.js';
import { mundo, pedido, abrirLocal, fonteLocal, comHistorico, semGravacoes, conferirInvariantes } from './mundo.js';
import { FROTA_POR_TIPO } from '../../helpers/estado.js';

test.describe.configure({ timeout: 60_000 });

test('(C17) quarenta Voos Locais para as 08:20 e "Aprovar todos": seis voam (os primeiros registrados), 34 esperam de 1º a 34º na ordem do registro', async ({ page }) => {
  const agenda = Array.from({ length: 40 }, (_, i) => pedido(1 + i, 1000 + i, { horario: '08:20', aprovado: false }));
  await abrirLocal(page, { estado: mundo({ alunos: 44 }), agenda });
  const fonte = fonteLocal(page);
  await irPara(page, 'age');
  await comHistorico(fonte, () => botaoDosPedidos(page, 'aprovar-todos').click());
  await expect.poll(async () => (await fonte.pedidos()).filter(p => p.aprovada_em).length).toBe(40);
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

test('(C17) os C152 todos ocupados às 10:10: quem não coube espera, na ordem, ou diz por quê; na data aprovada, "+ Agendar voo" não tem C152 livre nesse horário', async ({ page }) => {
  // Dezesseis navegações de 2 h às 10:10 no C152 (os doze que voam navegação: o PR-JPL só voa Parafuso)
  const agenda = Array.from({ length: 16 }, (_, i) => pedido(1 + i, 1006 + i, { missao: 'Navegação', horas: 2, horario: '10:10' }));
  await abrirLocal(page, { estado: mundo({ alunos: 40 }), agenda });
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
  for (const p of fora) {
    const situacao = linhas.find(l => l.nome === p.aluno_nome).situacao;
    if (/^Em espera/.test(situacao)) expect(situacao, p.aluno_nome).toBe(`Em espera às 10:10 · ${++lugar}º`);
    else {
      expect(situacao, p.aluno_nome).toMatch(/^Não coube na escala: .+/);
      await expect(textosDaEscala(page, 'erros').filter({ hasText: p.aluno_nome }), `${p.aluno_nome} nos avisos, com o porquê`).toHaveCount(1);
    }
  }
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
