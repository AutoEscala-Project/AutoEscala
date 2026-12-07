// Aeronaves e Documentos da gestão de aeronaves, na demonstração sem rede (?local=1, hoje fixo), e o que eles mudam em
// Voos: a aeronave na oficina (cenário 8) marca os dias dela na semana, e a viagem depois do fim do CVA (cenário 7) fica
// bloqueada. As regras: test/unit/gestao/aeronaves.test.js e documentos.test.js
import { readFile } from 'node:fs/promises';
import { test, expect } from '../fixtures.js';

const ENDERECO = '/gestao?local=1&hoje=2026-12-16';

const linhaDaAeronave = (page, matricula) => page.locator('.voos-grade tbody tr', { has: page.locator('.voos-matricula', { hasText: matricula }) });

test.describe('Aeronaves e Documentos da gestão de aeronaves', () => {
  test.use({ preferencias: false });

  test('Voos: os dias na oficina marcados na semana, e a viagem depois do CVA bloqueada, com o motivo', async ({ page }) => {
    await page.goto(`${ENDERECO}#/voo`);
    const yac = linhaDaAeronave(page, 'PS-YAC');
    await expect(yac.locator('td.fora-de-operacao')).toHaveCount(2);
    await expect(yac.locator('td').nth(0)).toContainText('Em manutenção · Oficina Alfa');
    const alertas = page.locator('.voos-alertas');
    await expect(alertas).toContainText('PS-YAC em manutenção em Oficina Alfa até 17/12');
    await expect(alertas).toContainText('CVA do PS-YAG vence em 12 dias (28/12/2026)');
    await alertas.getByRole('link', { name: 'Viagem do PS-YAG em 29/12 bloqueada' }).click();
    await expect(page.locator('#voo-titulo')).toHaveText('PS-YAG · PC-12 NGX · ter 29/12');
    await expect(page.locator('.voo-bloqueada')).toContainText('A aeronave não pode voar nesse dia.');
    await expect(page.locator('.voo-bloqueada')).toContainText('CVA vence em 28/12/2026, antes de 29/12/2026.');
    // Na viagem bloqueada, nenhum "Escalar"
    await expect(page.locator('.voo-candidatos [data-escalar], .voo-candidatos [data-fora]')).toHaveCount(0);
  });

  test('Aeronaves: "Pode voar hoje?" com o motivo, o RAB com a fonte e o que o operador informa', async ({ page }) => {
    await page.goto(`${ENDERECO}#/aer`);
    await expect(page.locator('#aer .lista-linha')).toHaveCount(10);
    await expect(page.locator('#aer .lista-linha').filter({ hasText: 'PS-YAG' })).toContainText('CVA em 12 dias');
    const yac = page.locator('#aer .lista-linha').filter({ hasText: 'PS-YAC' });
    await expect(yac).toContainText('Em manutenção');
    await yac.locator('.lista-botao').click();
    await expect(page).toHaveURL(/#\/aer\/[\w-]+$/);
    const detalhe = page.locator('#det-aer');
    await expect(detalhe.locator('.aer-pode')).toHaveText('Não');
    await expect(detalhe).toContainText('Em manutenção em Oficina Alfa de 15/12 a 17/12 (ordem de serviço aberta');
    await expect(detalhe).toContainText('RAB/ANAC (rab-api) · resposta simulada');
    await expect(detalhe).toContainText('SITUAÇÃO NORMAL');
    await expect(detalhe).toContainText('Seguro RETA');
    await expect(detalhe).toContainText('não é controle de manutenção');
    await expect(detalhe).toContainText('Proprietário A (holding)');

    // A busca acha a matrícula sem o hífen
    await page.locator('[data-flt="aer"]').fill('psyab');
    await expect(page.locator('#aer .lista-linha')).toHaveCount(1);
    await page.locator('[data-flt="aer"]').fill('');
    await page.locator('#aer .lista-botao', { hasText: 'PS-YAB' }).click();
    await expect(detalhe.locator('.aer-pode')).toHaveText('Sim: nada impede a aeronave hoje.');
  });

  test('Documentos: "Vence em ≤ 60 dias", o CVA do PS-YAG que veio do RAB, e o caminho para a aeronave', async ({ page }) => {
    await page.goto(`${ENDERECO}#/doc`);
    await expect(page.locator('.doc-matriz')).toHaveCount(2);
    await page.locator('#doc-situacao').selectOption('ate-60');
    const yag = page.locator('.doc-matriz tbody tr', { has: page.getByRole('link', { name: 'PS-YAG', exact: true }) });
    const cva = yag.locator('td[data-rotulo="CVA"]');
    await expect(cva).not.toHaveClass(/fora-do-filtro/);
    await expect(cva).toContainText('28/12/2026');
    await expect(cva).toContainText('Vence em até 30 dias');
    await expect(cva).toContainText('RAB · simulada');
    await expect(cva.locator('a')).toHaveAttribute('title', /fonte: RAB\/ANAC \(rab-api\) · resposta simulada/);
    // Uma aeronave sem nada vencendo em 60 dias sai da matriz
    await expect(page.locator('.doc-matriz').getByRole('link', { name: 'PS-YAB', exact: true })).toHaveCount(0);
    await cva.locator('a').click();
    await expect(page.locator('#s-aer')).toBeVisible();
    await expect(page.locator('#det-aer')).toContainText('PS-YAG');
    await expect(page.locator('#det-aer')).toContainText('RAB/ANAC (rab-api) · resposta simulada');
  });

  test('Documentos: o filtro do tipo e o CSV do que o filtro mostra', async ({ page }) => {
    await page.goto(`${ENDERECO}#/doc`);
    await page.locator('#doc-tipo').selectOption('cma');
    await expect(page.locator('.doc-matriz')).toHaveCount(1);
    await expect(page.locator('.doc-matriz thead th')).toHaveText(['Piloto', 'CMA']);
    await expect(page.locator('#doc-contagem')).toHaveText('14 documentos');
    await page.locator('#doc-situacao').selectOption('ate-30');
    await expect(page.locator('#doc-contagem')).toHaveText('1 documento');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-exportar-csv').click()]);
    expect(download.suggestedFilename()).toBe('documentos-2026-12-16.csv');
    const csv = await readFile(await download.path(), 'utf8');
    expect(csv.split('\r\n')).toEqual([
      '﻿Grupo;Nome;Documento;Validade;Situação;Prazo;Fonte',
      'Piloto;Patrícia Lemos;Certificado Médico Aeronáutico (CMA);16/12/2026;Vence em até 30 dias;vence hoje;informado pelo operador',
      ''
    ]);
  });
});

test.describe('Aeronaves e Documentos no celular', () => {
  test.use({ preferencias: false, viewport: { width: 390, height: 844 } });

  for (const tela of ['doc', 'aer']) {
    test(`#/${tela}: nada passa da largura da tela`, async ({ page }) => {
      await page.goto(`${ENDERECO}#/${tela}`);
      await expect(page.locator(`#s-${tela}`)).toBeVisible();
      if (tela === 'doc') await page.locator('#doc-situacao').selectOption('ate-60');
      const larguras = await page.evaluate(() => ({ pagina: document.documentElement.scrollWidth, janela: innerWidth }));
      expect(larguras.pagina).toBeLessThanOrEqual(larguras.janela);
    });
  }
});
