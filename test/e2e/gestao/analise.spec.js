// A Análise da gestão de aeronaves, na demonstração sem rede (?local=1, hoje fixo): o relatório do proprietário, os
// indicadores da frota e o PDF (o roteiro inteiro: test/e2e/demonstracao.spec.js). As contas: test/unit/gestao/analise.test.js
import { test, expect, vigiarErros } from '../fixtures.js';

const ENDERECO = '/gestao?local=1&hoje=2026-12-16';

test.describe('A Análise da gestão de aeronaves', () => {
  test.use({ preferencias: false });

  test('o relatório: o mês passado, o proprietário escolhido, as partes dos cotistas e os indicadores do mês', async ({ page }) => {
    await page.goto(`${ENDERECO}#/ana`);
    await expect(page.locator('#ana-mes')).toHaveValue('2026-11-01');
    await page.locator('#ana-proprietario').selectOption({ label: 'Proprietário A (holding)' });
    await expect(page.locator('#ana-titulo')).toHaveText('Proprietário A (holding) · novembro de 2026');
    await expect(page.locator('#ana-relatorio')).toContainText('dados fictícios da demonstração');
    await expect(page.locator('.ana-numeros dt')).toHaveText(['Viagens', 'Horas voadas', 'Custo (a parte do proprietário)', 'Do orçado']);
    const yaa = page.locator('.ana-aeronaves tbody tr').filter({ hasText: 'PS-YAA' });
    await expect(yaa.locator('.situacao')).toHaveClass(/erro/);
    await expect(yaa).toContainText('viagens extras');
    await expect(page.locator('.ana-ordens')).toContainText('PS-YAC · Troca do para-brisa e inspeção dos freios · Oficina Alfa');
    await expect(page.locator('#ana-relatorio')).toContainText('não é controle de manutenção');
    await expect(page.locator('#ana-relatorio')).toContainText('Financeiro (Protótipo)');

    // As viagens do mês, abertas
    await page.locator('.ana-viagens summary').click();
    const viagens = await page.locator('.ana-lista-viagens tbody tr').count();
    await expect(page.locator('.ana-viagens summary')).toHaveText(`As ${viagens} viagens do mês`);

    // Os cotistas: a mesma aeronave, a cota de cada um
    await page.locator('#ana-proprietario').selectOption({ label: 'Cotista C2' });
    await expect(page.locator('.ana-aeronaves tbody tr')).toHaveCount(1);
    await expect(page.locator('.ana-aeronaves td[data-rotulo="Cota"]')).toHaveText('40%');

    // Os indicadores do mês de hoje: o PS-YAC na oficina dois dias, até hoje
    await page.locator('#ana-mes').selectOption('2026-12-01');
    await expect(page.locator('#ana-frota-titulo')).toHaveText('Indicadores da frota · dezembro de 2026');
    await expect(page.locator('.ana-frota tbody tr')).toHaveCount(10);
    await expect(page.locator('.ana-frota tbody tr').filter({ hasText: 'PS-YAC' }).locator('td[data-rotulo="Disponível"]')).toContainText('14 de 16 dias');
  });

  test('sem o jsPDF (o arquivo não carregou), "Exportar PDF" avisa e nada quebra', async ({ context }) => {
    // Uma página própria: o único erro aceito é o do arquivo que não carregou
    const page = await context.newPage();
    const erros = vigiarErros(page, { ignorar: [/Failed to load resource/] });
    await page.route('**/bibliotecas/jspdf*', route => route.abort());
    await page.goto(`${ENDERECO}#/ana`);
    await page.locator('#btn-exportar-pdf').click();
    await expect(page.getByText('A biblioteca de PDF não carregou. Recarregue a página.')).toBeVisible();
    expect(erros).toEqual([]);
  });
});

test.describe('A Análise no celular', () => {
  test.use({ preferencias: false, viewport: { width: 390, height: 844 } });

  test('#/ana: o relatório e os indicadores cabem na tela', async ({ page }) => {
    await page.goto(`${ENDERECO}#/ana`);
    await page.locator('.ana-viagens summary').click();
    await expect(page.locator('.ana-lista-viagens')).toBeVisible();
    const larguras = await page.evaluate(() => ({ pagina: document.documentElement.scrollWidth, janela: innerWidth }));
    expect(larguras.pagina).toBeLessThanOrEqual(larguras.janela);
    for (const tabela of await page.locator('#s-ana table').all()) {
      const [rola, cabe] = await tabela.evaluate(t => [t.parentElement.scrollWidth, t.parentElement.clientWidth]);
      expect(rola).toBeLessThanOrEqual(cabe);
    }
  });
});
