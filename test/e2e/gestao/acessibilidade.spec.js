// Acessibilidade da gestão de aeronaves, do jeito de test/e2e/acessibilidade.spec.js: em cada tela (com o detalhe aberto),
// na faixa da demonstração e no diálogo da escala fora da regra, todo botão, campo e link tem nome para o leitor de tela
import { test, expect, semNome } from '../fixtures.js';

const ENDERECO = '/gestao?local=1&hoje=2026-12-16';
const CASCA = 'header.topo, #faixa-demonstracao, main#conteudo > section.on';

test.describe('Acessibilidade da gestão de aeronaves', () => {
  test.use({ preferencias: false });

  test('todo botão, campo e link tem nome, em cada tela com o detalhe aberto', async ({ page }) => {
    await page.goto(`${ENDERECO}#/voo`);
    await expect(page.locator('.voos-grade')).toBeVisible();
    expect(await semNome(page, CASCA), 'Voos').toEqual([]);
    await page.locator('.voo-barra.aberta').first().click();
    await expect(page.locator('#voo-titulo')).toBeVisible();
    expect(await semNome(page, CASCA), 'a viagem').toEqual([]);

    await page.locator('.voo-candidatos [data-fora]').first().click();
    await expect(page.locator('#dlg-fora-da-regra')).toBeVisible();
    expect(await semNome(page, '#dlg-fora-da-regra'), 'o diálogo').toEqual([]);
    await page.getByRole('button', { name: 'Voltar' }).click();

    for (const [tela, lista] of [['pil', '#pil'], ['aer', '#aer'], ['for', '#for']]) {
      await page.goto(`${ENDERECO}#/${tela}`);
      await page.locator(`${lista} .lista-botao`).first().click();
      await expect(page.locator(`#det-${tela} .det`)).toBeVisible();
      expect(await semNome(page, CASCA), tela).toEqual([]);
    }

    await page.goto(`${ENDERECO}#/doc`);
    await expect(page.locator('.doc-matriz').first()).toBeVisible();
    expect(await semNome(page, CASCA), 'Documentos').toEqual([]);

    await page.goto(`${ENDERECO}#/fin`);
    await page.locator('.fin-aeronave').first().click();
    await expect(page.locator('.fin-categorias')).toBeVisible();
    await page.locator('.fin-parametros summary').click();
    expect(await semNome(page, CASCA), 'Financeiro').toEqual([]);

    await page.goto(`${ENDERECO}#/ana`);
    await page.locator('.ana-viagens summary').click();
    await expect(page.locator('.ana-lista-viagens')).toBeVisible();
    expect(await semNome(page, CASCA), 'Análise').toEqual([]);
  });

  test('cada tela tem um título (h2) e as tabelas têm legenda para o leitor de tela', async ({ page }) => {
    for (const tela of ['voo', 'pil', 'aer', 'doc', 'fin', 'for', 'ana']) {
      await page.goto(`${ENDERECO}#/${tela}`);
      if (tela === 'fin') await page.locator('.fin-aeronave').first().click();
      if (tela === 'for') await page.locator('#for .lista-botao', { hasText: 'Oficina Alfa' }).click();
      const secao = page.locator(`#s-${tela}`);
      await expect(secao.locator('h2')).toHaveCount(1);
      for (const tabela of await secao.locator('table').all()) await expect(tabela.locator('caption')).toHaveCount(1);
    }
  });
});
