// O que pede atenção, na linha (os antigos selos das abas): o estado e o valor de cada cartão e das tarefas dele (os avisos
// e as missões que não entraram na Escala; os pedidos que aguardam aprovação e os aprovados fora da escala, no Processamento) e o selo do link Recursos
// (aviões parados ou perto da revisão de 50 horas), que aparece também no botão da Disponibilidade do dia
import { test, expect, abrir, irPara, AMANHA, entrar, botaoDaTela, avisoDoProcessamento, recomecarPelosPedidos, atualizarAEscala, abrirRecursos, abrirRecurso, linhaDoRecurso, linhasDosRecursos, alternarDisponivel } from './fixtures.js';
import { razaoDeContraste } from '../helpers/contraste.js';
import { aluno, cenario, instrutor } from '../helpers/montar.js';
import { instalarSupabaseFalso, documentosAtuais, CONTAS } from './supabase-falso.js';
import { estadoSintetico } from '../helpers/estado.js';

const pedido = (id, data = AMANHA, extra = {}) => ({
  id, data, aluno: 1000, aluno_nome: 'Aluno 1000', missao: 'Voo Local', janela: 'manha', horario: null, observacao: null,
  registrado_por: 'Maria', registrado_em: '2026-11-10T14:00:00.000Z', conta: 'Secretaria de Teste', excecao: false, cancelada_em: null, cancelada_por: null, ...extra
});
// O pedido aprovado (D2: só o aprovado entra na escala)
// Aprovado antes (as colunas da aprovação ficam no banco, sem uso: todo pedido entra na escala)
const APROVADO = { aprovada_em: '2026-11-10T14:30:00.000Z', aprovada_por: 'Operador de Teste' };
const cartao = (page, id) => page.locator(`#linha li.estagio[data-estagio="${id}"]`);
const tarefa = (page, id) => page.locator(`#linha a.tarefa[data-tarefa="${id}"]`);
// O selo fica no link Recursos da navegação do topo (linha-fix-polimento-da-tela)
const seloDeRecursos = page => page.locator('#navegacao a[href="#/rec"] .nav-selo');
// A etiqueta amarela ao lado da matrícula, na linha do recurso
const alertaDoRecurso = (page, reg) => linhaDoRecurso(page, reg).locator('.lista-alerta');

test.describe('O que pede atenção, na linha', () => {
  test('Escala: um aviso deixa o cartão e a tarefa "conflitos e avisos" em atenção', async ({ page }) => {
    await abrir(page, { estado: cenario({ stu: [aluno(1000, {}, { kg: 0 })] }) });
    await expect(cartao(page, 'escala')).toHaveAttribute('data-estado', 'atencao');
    await expect(tarefa(page, 'conflitos')).toHaveAttribute('data-estado', 'atencao');
    await expect(tarefa(page, 'conflitos').locator('.tarefa-valor')).toHaveText('1');
    await expect(cartao(page, 'escala').locator('.estagio-valor')).toHaveText('1 de 1');
  });

  test('Escala: a missão que não entrou faz o cartão falhar; sem missões pedidas, ele fica pendente', async ({ page }) => {
    await abrir(page, { estado: cenario({ ins: [instrutor(1, 1)], stu: [aluno(1000, { mis: 'Multimotor', eq: 'PA-34' })] }) });
    await expect(cartao(page, 'escala')).toHaveAttribute('data-estado', 'falhou');
    await expect(tarefa(page, 'montada')).toHaveAttribute('data-estado', 'falhou');
    await expect(tarefa(page, 'montada').locator('.tarefa-valor')).toHaveText('0 de 1');
    await expect(cartao(page, 'escala').locator('.estagio-titulo .sr')).toHaveText(': 0 de 1 missão na escala, falhou: 0 de 1 escala montada');

    // Sem o voo (sem pedido, ele sai com "Recomeçar pelos pedidos", G2), nenhuma missão pedida: pendente
    await irPara(page, 'proc');
    await recomecarPelosPedidos(page);
    await expect(cartao(page, 'escala')).toHaveAttribute('data-estado', 'pendente');
  });

  // A tabela dos aviões fica na Disponibilidade do dia: o selo do link Recursos diz quantos, e aparece também no botão dela
  // (quem está no Cadastro vê onde olhar)
  // B: o número da Disponibilidade do dia vai para os pontos das linhas de Recursos (e o trilho)
  test('Recursos: aviões parados ou com menos de 5 h até a revisão de 50 horas, também no ponto da linha do avião', async ({ page }) => {
    await abrir(page, { estado: cenario({ horas: { 'PR-BTB': 47, 'PR-IGU': 10 } }) });
    await expect(seloDeRecursos(page)).toHaveText('1');
    await expect(seloDeRecursos(page)).toHaveClass(/\batencao\b/);
    await expect(botaoDaTela(page, 'rec')).toHaveAccessibleName(/^Recursos ?, 1 avião parado ou perto da revisão de 50 horas$/);
    await expect(tarefa(page, 'recursos')).toHaveAttribute('data-estado', 'atencao');
    await abrirRecursos(page);
    const ponto = linhaDoRecurso(page, 'PR-BTB').locator('.lista-ponto.aviso');
    await expect(ponto).toHaveAttribute('title', 'perto da revisão de 50 horas');
    await expect(linhaDoRecurso(page, 'PR-IGU').locator('.lista-ponto.aviso, .lista-ponto.erro')).toHaveCount(0);
    // A revisão feita: os dois somem
    await abrirRecurso(page, 'PR-BTB');
    await page.locator('#det-rec [data-act="revisao"]').click();
    await page.locator('#det-rec [data-act="revisao"]').click();
    await expect(seloDeRecursos(page)).toBeHidden();
    await expect(ponto).toHaveCount(0);
    await expect(tarefa(page, 'recursos')).toHaveAttribute('data-estado', 'feito');
  });

  // linha-fix-polimento-da-tela (Pedro, 28/11): o aviso do recurso é uma etiqueta amarela com o triângulo ao lado da matrícula,
  // com o texto curto à vista e o motivo inteiro para o leitor de tela; legível nos dois temas e nas cores forçadas
  test('Recursos: a etiqueta amarela com o triângulo ao lado da matrícula, com o motivo; legível no tema escuro e nas cores forçadas', async ({ page }) => {
    await abrir(page, { estado: cenario({ horas: { 'PR-BTB': 47, 'PR-IGU': 10 } }) });
    await abrirRecursos(page);
    const perto = alertaDoRecurso(page, 'PR-BTB');
    await expect(perto).toHaveText(/^Perto da revisão: perto da revisão de 50 horas: termina a data com \d+(,\d+)? h disponíveis$/);
    await expect(perto.locator('svg use')).toHaveAttribute('href', '#i-aviso');
    await expect(linhaDoRecurso(page, 'PR-BTB').locator('.lista-botao')).toHaveAccessibleName(/PR-BTB ?Perto da revisão ?: perto da revisão de 50 horas/);
    await expect(alertaDoRecurso(page, 'PR-IGU')).toHaveCount(0);
    // Ao lado da matrícula, na mesma linha
    const [titulo, alerta] = await Promise.all([linhaDoRecurso(page, 'PR-BTB').locator('.lista-titulo').boundingBox(), perto.boundingBox()]);
    expect(Math.abs((titulo.y + titulo.height / 2) - (alerta.y + alerta.height / 2))).toBeLessThanOrEqual(2);
    expect(alerta.x).toBeGreaterThan(titulo.x + titulo.width);
    // O recurso em manutenção nesta data
    await alternarDisponivel(page, 'PR-IGU', false);
    await expect(alertaDoRecurso(page, 'PR-IGU')).toHaveText('Manutenção: em manutenção nesta data');
    // O selo do link Recursos conta as etiquetas (revisão do polimento: dizia 1 com duas etiquetas à vista)
    await expect(linhasDosRecursos(page).locator('.lista-alerta')).toHaveCount(2);
    await expect(seloDeRecursos(page)).toHaveText('2');
    await expect(botaoDaTela(page, 'rec')).toHaveAccessibleName(/^Recursos ?, 1 avião parado ou perto da revisão de 50 horas; 1 recurso em manutenção ou indisponível$/);
    // O amarelo com o texto escuro, nos dois temas; nas cores forçadas, o contorno
    for (const tema of ['light', 'dark']) {
      await page.evaluate(t => { document.documentElement.dataset.theme = t; }, tema);
      const { fundo, texto } = await perto.evaluate(el => ({ fundo: getComputedStyle(el).backgroundColor, texto: getComputedStyle(el).color }));
      expect(razaoDeContraste(texto, fundo), tema).toBeGreaterThanOrEqual(4.5);
      expect(fundo, tema).toBe('rgb(242, 183, 5)');
    }
    await page.emulateMedia({ forcedColors: 'active' });
    expect(await perto.evaluate(el => getComputedStyle(el).borderTopStyle)).toBe('solid');
  });

  // Pedidos (D2): os pedidos fora da escala pedem atenção a quem opera a escala (G2: a tarefa leva ao Processamento, onde
  // "Atualizar a escala" os põe); sem a aprovação (Pedro, 30/11), nada aguarda
  test('Pedidos: os que ainda não estão na escala pedem atenção; com "Atualizar a escala", a tarefa fica feita', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000), aluno(1001)] }, AMANHA));
    servidor.solicitacoes.push(pedido(1, AMANHA, APROVADO), pedido(2, '2026-11-12', APROVADO));
    await entrar(page, CONTAS.operador);
    await expect(cartao(page, 'pedidos').locator('.estagio-valor')).toHaveText('1');
    await expect(tarefa(page, 'fora-da-escala')).toHaveAttribute('data-estado', 'atencao');
    await expect(tarefa(page, 'fora-da-escala').locator('.tarefa-valor')).toHaveText('1');
    await expect(tarefa(page, 'fora-da-escala')).toHaveAttribute('href', '#/proc');
    await expect(tarefa(page, 'aguardando')).toHaveCount(0);

    await irPara(page, 'proc');
    await expect(avisoDoProcessamento(page)).toContainText('1 pedido fora da escala.');
    await atualizarAEscala(page);
    await expect(tarefa(page, 'fora-da-escala')).toHaveAttribute('data-estado', 'feito');
    await expect(tarefa(page, 'fora-da-escala').locator('.tarefa-valor')).toHaveText('0');
    await expect(avisoDoProcessamento(page)).toBeHidden();
  });

  test('o Gestor não vê "fora da escala" (ele não atualiza a escala), e nada aguarda aprovação: o cartão não pede atenção a ele', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000)] }, AMANHA));
    servidor.solicitacoes.push(pedido(1));
    await entrar(page, CONTAS.gestor);
    await expect(botaoDaTela(page, 'esc')).toHaveAttribute('aria-current', 'page');
    await expect(tarefa(page, 'registrados')).toHaveCount(1);
    await expect(tarefa(page, 'fora-da-escala')).toHaveCount(0);
    await expect(tarefa(page, 'registrados').locator('.tarefa-valor')).toHaveText('1');
    await expect(tarefa(page, 'aguardando')).toHaveCount(0);
    await expect(cartao(page, 'pedidos')).not.toHaveAttribute('data-estado', 'atencao');
  });
});
