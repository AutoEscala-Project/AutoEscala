// Voos e Pilotos da gestão de aeronaves, na demonstração sem rede (?local=1, hoje fixo): os cenários na tela, "Escalar
// tripulação", a escala à mão fora da regra (com o motivo gravado), o que fica depois de recarregar e "Reiniciar
// demonstração". As regras em si: test/unit/gestao/lei-do-aeronauta.test.js e cenarios.test.js
import { test, expect } from '../fixtures.js';

const HOJE = '2026-12-16';
const ENDERECO = `/gestao?local=1&hoje=${HOJE}`;

// Os pedidos para fora do endereço da página são recusados e contados
function vigiarPedidos(context, origem) {
  const deFora = [];
  context.route('**/*', route => {
    const url = route.request().url();
    if (new URL(url).origin !== origem) { deFora.push(url); return route.abort(); }
    return route.fallback();
  });
  return deFora;
}

const barra = (page, matricula, dia) => page.locator('.voos-grade tbody tr', { has: page.locator('.voos-matricula', { hasText: matricula }) })
  .locator('td').nth(dia).locator('.voo-barra');

test.describe('Voos e Pilotos da gestão de aeronaves', () => {
  test.use({ preferencias: false });

  test('a semana: as viagens sem tripulação marcadas, o resumo de hoje e os alertas', async ({ page, context, baseURL }) => {
    const deFora = vigiarPedidos(context, new URL(baseURL).origin);
    await page.goto(`${ENDERECO}#/voo`);
    await expect(page.locator('.voos-grade thead th')).toHaveText(['Aeronave', 'qua 16/12', 'qui 17/12', 'sex 18/12', 'sáb 19/12', 'dom 20/12', 'seg 21/12', 'ter 22/12']);
    await expect(page.locator('.voo-barra.aberta')).toHaveCount(4);
    await expect(barra(page, 'PS-YAA', 1)).toHaveClass(/aberta/);
    await expect(barra(page, 'PS-YAA', 1)).toContainText('Sem tripulação');
    await expect(page.locator('.voos-hoje')).toContainText('17:00 · PS-YAB · SBVT–SBSV–SBVT');
    await expect(page.locator('.voos-alertas')).toContainText('4 viagens sem tripulação nos próximos 7 dias');
    await expect(page.locator('.voos-alertas')).toContainText('CMA de Patrícia Lemos vence hoje');
    expect(deFora).toEqual([]);
  });

  test('a viagem escolhida: as pernas, a jornada e os candidatos com o motivo de cada regra', async ({ page }) => {
    await page.goto(`${ENDERECO}#/voo`);
    await barra(page, 'PS-YAA', 1).click();
    await expect(page).toHaveURL(/#\/voo\/[\w-]+$/);
    await expect(page.locator('#voo-titulo')).toHaveText('PS-YAA · Phenom 100EV · qui 17/12');
    await expect(page.locator('.voo-pernas tbody tr')).toHaveCount(2);
    const candidatos = page.locator('.voo-candidatos li');
    await expect(page.locator('.voo-candidatos li.apto')).toHaveCount(2);
    // 3: o pouso tarde na véspera; 4: o CMA que vence hoje
    await expect(candidatos.filter({ hasText: 'Rafael Monteiro' })).toContainText('Repouso de 8h15 desde a liberação às 21:45 de 16/12; a lei pede 12 h (art. 48).');
    await expect(candidatos.filter({ hasText: 'Patrícia Lemos' })).toContainText('CMA vence em 16/12/2026, antes da viagem de 17/12/2026.');
    // O endereço reabre a mesma viagem
    await page.reload();
    await expect(page.locator('#voo-titulo')).toHaveText('PS-YAA · Phenom 100EV · qui 17/12');
  });

  test('a jornada longa: ninguém pode, e a tela diz por quê', async ({ page }) => {
    await page.goto(`${ENDERECO}#/voo`);
    await barra(page, 'PS-YAE', 3).click();
    await expect(page.locator('.voo-aberta')).toHaveText(/^A jornada da viagem é de 15h05 e passa das 11 h \(art\. 37, I\)\. Sugestão: pernoite no destino/);
    await expect(page.locator('.voo-candidatos li.apto')).toHaveCount(0);
    await expect(page.locator('.voo-candidatos [data-fora]')).toHaveCount(0);
  });

  test('"Escalar tripulação" preenche as três viagens e deixa a longa aberta; depois de recarregar, continua; "Reiniciar" desfaz', async ({ page }) => {
    await page.goto(`${ENDERECO}#/voo`);
    await page.locator('#btn-escalar').click();
    await expect(page.locator('#voos-status')).toContainText('3 viagens preenchidas; 1 sem tripulação possível.');
    await expect(page.locator('#voos-status li')).toHaveCount(1);
    await expect(page.locator('#voos-status li')).toContainText('PS-YAE, sáb 19/12: A jornada da viagem é de 15h05');
    await expect(page.locator('.voo-barra.aberta')).toHaveCount(1);
    for (const nome of ['Rafael', 'Patrícia', 'Marcos']) {
      for (const [matricula, dia] of [['PS-YAA', 1], ['PS-YAF', 2], ['PS-YAD', 3]]) await expect(barra(page, matricula, dia)).not.toContainText(nome);
    }
    await page.reload();
    await expect(page.locator('.voo-barra.aberta')).toHaveCount(1);
    await page.locator('#btn-reiniciar').click();
    await expect(page.locator('.voo-barra.aberta')).toHaveCount(4);
  });

  test('à mão, fora da regra: a confirmação pede o motivo, que fica na viagem; Remover tira', async ({ page }) => {
    await page.goto(`${ENDERECO}#/voo`);
    await barra(page, 'PS-YAA', 1).click();
    const rafael = page.locator('.voo-candidatos li').filter({ hasText: 'Rafael Monteiro' });
    await rafael.locator('[data-fora]').click();
    const dialogo = page.locator('#dlg-fora-da-regra');
    await expect(dialogo).toBeVisible();
    await expect(dialogo).toContainText('Rafael Monteiro: Repouso de 8h15');
    // Sem motivo, o formulário não fecha
    await dialogo.getByRole('button', { name: 'Escalar fora da regra' }).click();
    await expect(dialogo).toBeVisible();
    await page.locator('#dlg-fora-motivo').fill('Pedido do proprietário; repouso compensado');
    await dialogo.getByRole('button', { name: 'Escalar fora da regra' }).click();
    await expect(dialogo).toBeHidden();
    const tripulacao = page.locator('.voo-tripulacao li');
    await expect(tripulacao).toHaveCount(1);
    await expect(tripulacao).toContainText('Comandante: Rafael Monteiro');
    await expect(tripulacao).toContainText('Fora da regra: Pedido do proprietário; repouso compensado');
    await page.reload();
    await expect(page.locator('.voo-tripulacao li')).toContainText('Fora da regra: Pedido do proprietário');
    await page.locator('.voo-tripulacao [data-remover]').click();
    await expect(page.locator('.voo-tripulacao')).toHaveCount(0);
    await expect(page.locator('.voo-det')).toContainText('Sem tripulação.');
  });

  test('Pilotos: a lista com o alerta do CMA, o detalhe com a Lei, os documentos e a fonte, e o caminho de Voos', async ({ page }) => {
    await page.goto(`${ENDERECO}#/pil`);
    await expect(page.locator('#pil .lista-linha')).toHaveCount(14);
    const patricia = page.locator('#pil .lista-linha').filter({ hasText: 'Patrícia Lemos' });
    await expect(patricia).toContainText('Vence logo');
    await patricia.locator('.lista-botao').click();
    await expect(page).toHaveURL(/#\/pil\/[\w-]+$/);
    const detalhe = page.locator('#det-pil');
    await expect(detalhe).toContainText('Lei do Aeronauta (Lei 13.475/2017)');
    await expect(detalhe).toContainText('art. 33');
    await expect(detalhe.locator('.pil-validades').first()).toContainText('Certificado Médico Aeronáutico');
    await expect(detalhe.locator('.pil-validades').first()).toContainText('vence hoje');
    await expect(detalhe).not.toContainText('RBAC 117');

    // Juliana: jato e turbo-hélice no mês, o limite menor
    await page.locator('#pil .lista-linha').filter({ hasText: 'Juliana Prado' }).locator('.lista-botao').click();
    await expect(detalhe).toContainText('de 80 h no mês');
    await expect(detalhe).toContainText('voou jato e turbo-hélice: vale o limite menor, art. 33, § 1º');

    // De um candidato em Voos para o piloto
    await page.goto(`${ENDERECO}#/voo`);
    await barra(page, 'PS-YAA', 1).click();
    await page.locator('.voo-candidatos li').filter({ hasText: 'Eduardo Sampaio' }).getByRole('link').click();
    await expect(page.locator('#s-pil')).toBeVisible();
    await expect(page.locator('#det-pil')).toContainText('Eduardo Sampaio');
  });
});

test.describe('Voos no celular', () => {
  test.use({ preferencias: false, viewport: { width: 390, height: 844 } });

  test('a semana rola de lado dentro da tela, e a página não', async ({ page }) => {
    await page.goto(`${ENDERECO}#/voo`);
    await expect(page.locator('.voos-grade')).toBeVisible();
    const larguras = await page.evaluate(() => ({ pagina: document.documentElement.scrollWidth, janela: innerWidth }));
    expect(larguras.pagina).toBeLessThanOrEqual(larguras.janela);
  });
});
