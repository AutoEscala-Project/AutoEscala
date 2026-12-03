// A página da gestão de aeronaves (gestao.html): a demonstração sem rede (?local=1) não pede nada fora do próprio
// endereço; no endereço da produção a página só diz que não abre, sem cliente do Supabase, sem sessão e sem dados; o
// app da escola não é carregado, e a sessão dele não é tocada
import { fileURLToPath } from 'node:url';
import { test, expect } from '../fixtures.js';

const RAIZ = fileURLToPath(new URL('../../../', import.meta.url));
const PRODUCAO = 'autoescala.altiv.workers.dev';
const PREVIA = 'autoescala-previa.altiv.workers.dev';
const SUPABASE = /\.supabase\.(co|invalid)$/;
const DA_ESCOLA = /\/js\/(main|app|engine|backend-[\w-]+|telas|views\/telas|views\/linha|planilha|painel)\.js$/;

// Um endereço de fora servido com os arquivos do repositório (como o Cloudflare: /gestao é gestao.html)
async function servirComoSite(context, host) {
  await context.route(url => url.hostname === host, route => {
    const caminho = new URL(route.request().url()).pathname.slice(1) || 'index.html';
    return route.fulfill({ path: `${RAIZ}${caminho === 'gestao' ? 'gestao.html' : caminho}` });
  });
}

// Os pedidos da página: os de fora do endereço dela são recusados e contados
function vigiarPedidos(context, origem) {
  const deFora = [], todos = [];
  context.route('**/*', route => {
    const url = route.request().url();
    todos.push(url);
    if (new URL(url).origin !== origem) { deFora.push(url); return route.abort(); }
    return route.fallback();
  });
  return { deFora, todos };
}

test.describe('A gestão de aeronaves', () => {
  // Sem as preferências da escala que a fixture guarda no navegador: o armazenamento começa vazio
  test.use({ preferencias: false });

  test('sem rede: a demonstração abre com a faixa, as telas do Administrador e nenhum pedido fora do endereço', async ({ page, context, baseURL }) => {
    const pedidos = vigiarPedidos(context, new URL(baseURL).origin);
    await page.goto('/gestao?local=1&hoje=2026-12-16');
    await expect(page.locator('#s-voo')).toBeVisible();
    await expect(page).toHaveTitle('Voos · AutoEscala');
    await expect(page.locator('#faixa-demonstracao')).toContainText('Demonstração · dados fictícios');
    await expect(page.locator('#btn-reiniciar')).toBeVisible();
    await expect(page.locator('#gestao-conta')).toHaveText('Demonstração — Gestão de Aeronaves · Administrador');
    const links = page.locator('#navegacao-lista a');
    await expect(links).toHaveText(['Voos', 'Pilotos', 'Aeronaves', 'Documentos', 'FinanceiroProtótipo', 'FornecedoresProtótipo', 'Análise']);
    await expect(page.locator('#s-voo .gestao-resumo')).toHaveText(/^\d+ viagens, \d+ pernas\.$/);

    await links.filter({ hasText: 'Pilotos' }).click();
    await expect(page).toHaveURL(/#\/pil$/);
    await expect(page.locator('#s-pil')).toBeVisible();
    await expect(page.locator('#s-pil .gestao-resumo')).toHaveText('14 pilotos.');
    await expect(links.filter({ hasText: 'Pilotos' })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#s-voo')).toBeHidden();

    // Uma tela da escola no endereço abre Voos
    await page.goto('/gestao?local=1&hoje=2026-12-16#/alu');
    await expect(page.locator('#s-voo')).toBeVisible();
    await expect(page).toHaveURL(/#\/voo$/);

    // As fontes vêm do próprio endereço
    expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('600 16px Barlow'); })).toBe(true);
    expect(pedidos.deFora).toEqual([]);
    expect(pedidos.todos.filter(u => DA_ESCOLA.test(new URL(u).pathname))).toEqual([]);
    expect(await page.evaluate(() => typeof window.supabase)).toBe('undefined');
  });

  test('"Reiniciar demonstração" apaga as mudanças guardadas neste navegador; a sessão da escola não é tocada', async ({ page }) => {
    await page.goto('/gestao?local=1&hoje=2026-12-16');
    await expect(page.locator('#s-voo')).toBeVisible();
    await page.evaluate(() => {
      localStorage.setItem('acpm-previa', 'sessao-da-escola');
      localStorage.setItem('autoescala-gestao-demonstracao', JSON.stringify({ versao: 1, hoje: '2026-12-16', mudancas: [] }));
    });
    await page.reload();
    await page.locator('#btn-reiniciar').click();
    await expect(page.locator('#s-voo')).toBeVisible();
    expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(['acpm-previa']);
    expect(await page.evaluate(() => localStorage.getItem('acpm-previa'))).toBe('sessao-da-escola');
  });

  test('no endereço da produção a página não abre: nem cliente do Supabase, nem sessão, nem dados, com qualquer parâmetro', async ({ page, context }) => {
    await servirComoSite(context, PRODUCAO);
    const aoBanco = [];
    await context.route(url => SUPABASE.test(url.hostname) || url.hostname === 'cdn.jsdelivr.net', route => { aoBanco.push(route.request().url()); return route.abort(); });
    for (const busca of ['', '?local=1', '?supabase=previa', '?local=1&hoje=2026-12-16']) {
      await page.goto(`https://${PRODUCAO}/gestao${busca}`);
      await expect(page.locator('#s-recusado')).toBeVisible();
      await expect(page.locator('#recusado-texto')).toHaveText('A gestão de aeronaves não está disponível neste endereço.');
      await expect(page.locator('#navegacao')).toBeHidden();
      await expect(page.locator('#faixa-demonstracao')).toBeHidden();
      expect(await page.evaluate(() => [typeof window.supabase, Object.keys(localStorage), Object.keys(sessionStorage)])).toEqual(['undefined', [], []]);
    }
    expect(aoBanco).toEqual([]);
  });

  test('no endereço da prévia, ?local=1 abre a demonstração sem rede', async ({ page, context }) => {
    await servirComoSite(context, PREVIA);
    const pedidos = vigiarPedidos(context, `https://${PREVIA}`);
    await page.goto(`https://${PREVIA}/gestao?local=1&hoje=2026-12-16#/aer`);
    await expect(page.locator('#s-aer .gestao-resumo')).toHaveText('10 aeronaves.');
    expect(pedidos.deFora).toEqual([]);
  });

  test('no localhost sem ?local=1 nem ?supabase=, a página diz como abrir', async ({ page }) => {
    await page.goto('/gestao');
    await expect(page.locator('#recusado-texto')).toContainText('?local=1');
  });

  test('no celular (390 px): sem rolagem lateral, a faixa e as telas cabem', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/gestao?local=1&hoje=2026-12-16');
    await expect(page.locator('#s-voo')).toBeVisible();
    await expect(page.locator('#btn-reiniciar')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
