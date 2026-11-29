// A escala acompanha os dados: é refeita a cada alteração do operador e já está pronta ao abrir a aba Escala.
import { test, expect, abrirSintetico, abrirComExemplo, irPara, lerEscala, AMANHA, entrar, alternarDisponivel, exportar, botaoExportar, escolherNoCalendario, dataAberta, tabelaDaPlanilha } from './fixtures.js';
import { instalarSupabaseFalso, documentosAtuais, CONTAS } from './supabase-falso.js';
import { estadoSintetico } from '../helpers/estado.js';
import { comExemplo } from '../helpers/exemplo.js';

const MATRICULA = /\b(P[PRT]-[A-Z]{3})\b/;

test.describe('Escala automática', () => {
  test('cada alteração refaz a escala na hora: o avião em manutenção sai e, religado, volta', async ({ page }) => {
    await abrirComExemplo(page);
    await irPara(page, 'esc');
    const antes = await lerEscala(page);
    const matricula = antes.linhas.map(l => (l.match(MATRICULA) || [])[1]).find(Boolean);
    expect(matricula).toBeTruthy();

    await irPara(page, 'rec');
    await alternarDisponivel(page, matricula, false);
    await irPara(page, 'esc');
    expect((await lerEscala(page)).linhas.some(l => l.includes(matricula))).toBe(false);

    // Para voltar atrás, basta alterar de novo
    await irPara(page, 'rec');
    await alternarDisponivel(page, matricula, true);
    await irPara(page, 'esc');
    expect(await lerEscala(page)).toEqual(antes);
  });

  test('sem ninguém para voar, a aba Escala explica que a escala se monta sozinha', async ({ page }) => {
    await abrirSintetico(page);
    await irPara(page, 'esc');
    await expect(page.locator('#out')).toContainText('Nenhum voo nesta data');
    await expect(page.locator('#out')).toContainText('automaticamente');
  });

  test('data sem escala gravada: a escala calculada aparece na hora e é gravada junto com a primeira alteração', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'esc');
    expect((await lerEscala(page)).linhas.length).toBeGreaterThan(20);
    expect(servidor.gravacoes).toEqual([]);

    await irPara(page, 'rec');
    await alternarDisponivel(page, 'PR-BTB', false);
    await expect.poll(() => servidor.dias.get(AMANHA).conteudo.av['PR-BTB']).toBe(false);
    const { resultado } = servidor.dias.get(AMANHA).conteudo;
    expect(resultado.data).toBe(AMANHA);
    expect(resultado.out.length).toBeGreaterThan(20);
    expect(resultado.out.some(o => o.r === 'PR-BTB')).toBe(false);
    expect(servidor.gravacoes.filter(g => g.chave === `dia:${AMANHA}`)).toHaveLength(1);
  });

  // H (d32): cada exportação do Operador fica registrada no dia, uma gravação por tipo; a mesma escala baixada de novo no
  // mesmo tipo não grava outra vez
  test('exportar uma escala só calculada a grava (BI e dia seguinte); cada tipo registra a sua; o mesmo tipo de novo não grava outra vez', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'esc');
    await exportar(page, 'csv');
    await expect.poll(() => (servidor.dias.get(AMANHA).conteudo.resultado || { out: [] }).out.length).toBeGreaterThan(20);
    await exportar(page, 'pdf');
    await expect.poll(() => Object.keys(servidor.dias.get(AMANHA).conteudo.exportacoes || {}).sort()).toEqual(['csv', 'pdf']);
    await exportar(page, 'csv');
    await exportar(page, 'xlsx');
    await expect.poll(() => Object.keys(servidor.dias.get(AMANHA).conteudo.exportacoes || {}).sort()).toEqual(['csv', 'pdf', 'xlsx']);
    expect(servidor.gravacoes.filter(g => g.chave === `dia:${AMANHA}`)).toHaveLength(3);
  });

  test('exportar o Excel também grava a escala só calculada', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'esc');
    await exportar(page, 'xlsx');
    await expect.poll(() => (servidor.dias.get(AMANHA).conteudo.resultado || { out: [] }).out.length).toBeGreaterThan(20);
    // Duas: a escala só calculada, na data do clique (a data pode mudar antes de o modelo chegar), e o registro da exportação
    await expect.poll(() => Object.keys(servidor.dias.get(AMANHA).conteudo.exportacoes || {})).toEqual(['xlsx']);
    expect(servidor.gravacoes.filter(g => g.chave === `dia:${AMANHA}`)).toHaveLength(2);
  });

  // A escala da tela não é refeita por uma exportação: sem "Atualizada às"
  for (const tipo of ['csv', 'pdf', 'xlsx']) test(`exportar (${tipo}) uma escala só calculada não mostra "Atualizada às"`, async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'esc');
    await exportar(page, tipo);
    await expect.poll(() => Object.keys((servidor.dias.get(AMANHA).conteudo || {}).exportacoes || {})).toEqual([tipo]);
    await irPara(page, 'esc');
    await expect(page.locator('#escala-atualizada')).toBeHidden();
  });

  for (const [caso, aviso] of [['não carregou', 'A biblioteca de PDF não carregou'], ['falha no meio', 'Não foi possível montar o arquivo']]) test(`o PDF com o AutoTable que ${caso}: avisa, não registra, e a escala só calculada fica gravada`, async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    await page.evaluate(caso => {
      const { API } = window.jspdf.jsPDF;
      if (caso === 'não carregou') delete API.autoTable;
      else API.autoTable = () => { throw new Error('tabela'); };
    }, caso);
    await botaoExportar(page, 'pdf').click();
    await expect(page.locator('#toast-box .toast', { hasText: aviso })).toBeVisible();
    await expect.poll(() => (servidor.dias.get(AMANHA).conteudo.resultado || { out: [] }).out.length).toBeGreaterThan(20);
    expect(servidor.dias.get(AMANHA).conteudo.exportacoes || {}).toEqual({});
  });

  test('a data trocada enquanto o Excel é montado: grava a escala da data do clique, e nada na data aberta depois', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'esc');
    let liberar;
    const segurado = new Promise(resolve => { liberar = resolve; });
    await page.route('**/modelos/escala-cavok.xlsx', async rota => { await segurado; await rota.continue(); });
    await irPara(page, 'apr');
    const [aba] = await Promise.all([context.waitForEvent('page'), botaoExportar(page, 'xlsx').click()]);
    await escolherNoCalendario(page, '2026-11-12');
    await expect(dataAberta(page)).toHaveAttribute('data-data', '2026-11-12');
    liberar();
    await expect(tabelaDaPlanilha(aba)).toBeVisible();
    await expect(page.locator('#toast-box .toast', { hasText: 'Planilha aberta numa aba nova' })).toBeVisible();
    expect(servidor.gravacoes.map(g => g.chave).filter(c => c.startsWith('dia:'))).toEqual([`dia:${AMANHA}`]);
    expect(servidor.dias.get(AMANHA).conteudo.resultado.out.length).toBeGreaterThan(20);
  });

  test('o gestor exporta sem gravar', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.gestor);
    await irPara(page, 'esc');
    await exportar(page, 'csv');
    const [planilha] = await exportar(page, 'xlsx');
    expect(planilha.suggestedFilename()).toBe(`escala-acpm-${AMANHA}.xlsx`);
    expect(servidor.gravacoes).toEqual([]);
  });

  test('o gestor também vê a escala calculada de uma data ainda sem escala gravada, sem gravar nada', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));
    await entrar(page, CONTAS.gestor);
    await irPara(page, 'esc');
    expect((await lerEscala(page)).linhas.length).toBeGreaterThan(20);
    expect(servidor.gravacoes).toEqual([]);
  });
});
