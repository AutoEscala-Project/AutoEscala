// Financeiro e Fornecedores da gestão de aeronaves (protótipos), na demonstração sem rede (?local=1, hoje fixo): o
// cenário 9 (a aeronave acima do orçamento no mês passado e a conta vencida), a divisão entre os cotistas e a cotação da
// ordem de serviço aberta. As contas: test/unit/gestao/financas.test.js
import { test, expect } from '../fixtures.js';

const ENDERECO = '/gestao?local=1&hoje=2026-12-16';
const linhaDaFrota = (page, matricula) => page.locator('.fin-frota tbody tr', { has: page.locator('.fin-aeronave', { hasText: matricula }) });

test.describe('Financeiro e Fornecedores da gestão de aeronaves', () => {
  test.use({ preferencias: false });

  test('Financeiro: abre no mês passado, com a conta vencida e só o PS-YAA acima do orçado, pelas viagens extras', async ({ page }) => {
    await page.goto(`${ENDERECO}#/fin`);
    await expect(page.locator('#s-fin h2')).toContainText('Protótipo');
    await expect(page.locator('#fin-mes')).toHaveValue('2026-11-01');
    await expect(page.locator('.fin-vencidas')).toContainText('Uma conta vencida');
    await expect(page.locator('.fin-vencidas')).toContainText('PS-YAE · Hangar de 11/2026');
    await expect(page.locator('.fin-frota tbody tr')).toHaveCount(10);
    await expect(page.locator('.fin-frota .situacao.erro')).toHaveCount(1);
    const yaa = linhaDaFrota(page, 'PS-YAA');
    await expect(yaa.locator('.situacao')).toHaveClass(/erro/);
    await expect(yaa).toContainText('viagens extras');

    await yaa.locator('.fin-aeronave').click();
    await expect(page).toHaveURL(/#\/fin\/[\w-]+$/);
    await expect(page.locator('#fin-titulo')).toHaveText('PS-YAA · novembro de 2026');
    await expect(page.locator('#fin-titulo')).toBeFocused();
    await expect(page.locator('.fin-categorias tr.acima').first()).toContainText('Combustível');
    await expect(page.locator('#fin-aeronave')).toContainText('fora do programa do mês');

    // O filtro dos lançamentos
    await page.locator('#fin-situacao').selectOption('a-pagar');
    for (const s of await page.locator('.fin-lancamentos tbody .situacao').allTextContents()) expect(s).toBe('A pagar');

    // Os valores ilustrativos, à vista
    await page.locator('.fin-parametros summary').click();
    await expect(page.locator('.fin-parametros')).toContainText('Valores ilustrativos, não cotações');
  });

  test('Financeiro: a conta vencida leva à aeronave, e os cotistas dividem 60/40 até o centavo', async ({ page }) => {
    await page.goto(`${ENDERECO}#/fin`);
    await page.locator('.fin-vencidas a').click();
    await expect(page.locator('#fin-titulo')).toHaveText('PS-YAE · novembro de 2026');
    await page.locator('#fin-situacao').selectOption('vencido');
    await expect(page.locator('.fin-lancamentos tbody tr')).toHaveCount(1);
    await expect(page.locator('.fin-lancamentos tbody tr')).toContainText('Hangar de 11/2026');

    await linhaDaFrota(page, 'PS-YAF').locator('.fin-aeronave').click();
    const divisao = page.locator('.fin-divisao li');
    await expect(divisao).toHaveCount(2);
    await expect(divisao.nth(0)).toContainText('Cotista C1 (60%)');
    await expect(divisao.nth(1)).toContainText('Cotista C2 (40%)');
    const centavos = t => Number(t.match(/R\$ ([\d.,]+)/)[1].replace(/\./g, '').replace(',', ''));
    const [c1, c2] = (await divisao.allTextContents()).map(centavos);
    const total = centavos(await page.locator('.fin-categorias tfoot td.num').first().textContent());
    expect(c1 + c2).toBe(total);
  });

  test('Fornecedores: a cotação da OS aberta, com a mais barata sem RBAC 145, e o caminho para a aeronave', async ({ page }) => {
    await page.goto(`${ENDERECO}#/for`);
    await expect(page.locator('#for .lista-linha')).toHaveCount(5);
    const alfa = page.locator('#for .lista-linha').filter({ hasText: 'Oficina Alfa' });
    await expect(alfa).toContainText('OS aberta');
    await alfa.locator('.lista-botao').click();
    const detalhe = page.locator('#det-for');
    await expect(detalhe).toContainText('COM-ALFA-0001 (número fictício)');
    await expect(detalhe.locator('.for-ordens li').first()).toContainText('Aberta PS-YAC');
    const propostas = detalhe.locator('.for-propostas tbody tr');
    await expect(propostas).toHaveCount(3);
    await expect(propostas.nth(0)).toContainText('FBO Bravo');
    await expect(propostas.nth(0)).toContainText('a mais barata');
    await expect(propostas.nth(0).locator('td[data-rotulo="RBAC 145"]')).toHaveText('Não');
    await expect(propostas.filter({ hasText: 'Escolhida' })).toContainText('Oficina Alfa');
    await expect(detalhe).toContainText('nos últimos 12 meses');
    await detalhe.locator('.for-ordens a', { hasText: 'PS-YAC' }).first().click();
    await expect(page.locator('#s-aer')).toBeVisible();
    await expect(page.locator('#det-aer .aer-pode')).toHaveText('Não');
  });
});

test.describe('Financeiro e Fornecedores no celular', () => {
  test.use({ preferencias: false, viewport: { width: 390, height: 844 } });

  test('#/fin e #/for: nada passa da largura da tela', async ({ page }) => {
    await page.goto(`${ENDERECO}#/fin`);
    await page.locator('.fin-aeronave').first().click();
    await expect(page.locator('.fin-categorias')).toBeVisible();
    const largura = () => page.evaluate(() => ({ pagina: document.documentElement.scrollWidth, janela: innerWidth }));
    let l = await largura();
    expect(l.pagina).toBeLessThanOrEqual(l.janela);
    await page.goto(`${ENDERECO}#/for`);
    await page.locator('#for .lista-botao', { hasText: 'Oficina Alfa' }).click();
    await expect(page.locator('.for-propostas')).toBeVisible();
    l = await largura();
    expect(l.pagina).toBeLessThanOrEqual(l.janela);
    // A tabela das propostas cabe na tela, sem rolar de lado
    const tw = await page.locator('.for-propostas').evaluate(t => [t.parentElement.scrollWidth, t.parentElement.clientWidth]);
    expect(tw[0]).toBeLessThanOrEqual(tw[1]);
  });
});
