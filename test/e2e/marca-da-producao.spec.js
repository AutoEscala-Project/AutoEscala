// A produção continua com a marca do ACPM, como antes da marca neutra da prévia: o endereço da produção servido com os
// arquivos do repositório como estão no disco (a pasta da produção é a cópia deles, byte a byte:
// test/unit/pasta-publicada.test.js), sem as trocas do servidor dos testes. O banco da produção nunca é alcançado: os
// pedidos a ele são recusados aqui e contados
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures.js';

const PRODUCAO = 'autoescala.altiv.workers.dev';
const BANCO_DA_PRODUCAO = 'iszaomkinojwxymyglmh.supabase.co';
const RAIZ = fileURLToPath(new URL('../../', import.meta.url));

test.describe('A marca da produção', () => {
  test('o endereço da produção abre com a águia, o título e os ícones do ACPM, sem alcançar o banco', async ({ page, context }) => {
    const aoBanco = [];
    await context.route(url => url.hostname === BANCO_DA_PRODUCAO, route => { aoBanco.push(route.request().url()); return route.abort(); });
    await context.route(url => url.hostname === PRODUCAO, route => {
      const caminho = new URL(route.request().url()).pathname.slice(1) || 'index.html';
      return route.fulfill({ path: `${RAIZ}${caminho}` });
    });
    await page.goto(`https://${PRODUCAO}/`);
    await expect(page.locator('#s-login')).toBeVisible();
    await expect(page).toHaveTitle('AutoEscala - ACPM');
    await expect(page.locator('meta[name="application-name"]')).toHaveAttribute('content', 'AutoEscala - ACPM');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /Aeroclube de Pará de Minas/);
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', 'img/favicon-32.png');
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', 'img/apple-touch-icon.png');
    const logo = page.locator('.topo-marca img.topo-logo');
    await expect(logo).toHaveAttribute('src', 'img/acpm-aguia.png');
    expect(await logo.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    // O js/marca.js servido é o do repositório, o do ACPM: o título que o JavaScript escreve diz ACPM
    expect(await page.evaluate(async () => {
      const { MARCA } = await import('./js/marca.js');
      return MARCA.nome;
    })).toBe('AutoEscala - ACPM');
    expect(aoBanco).toEqual([]);
  });
});
