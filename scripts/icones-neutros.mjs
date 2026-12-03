// A marca neutra (scripts/marcas.mjs): o avião dos ícones do app (o #i-aviao de index.html) num quadrado amarelo (--ye) com
// cantos arredondados, em SVG (o logo do topo e do painel) e em PNG de 32 e 180 px (o ícone da aba e o da tela inicial do
// celular). Desenhado aqui, sem imagem de banco. Os três arquivos ficam no repositório; rode de novo só para mudar o desenho.
// Uso: node scripts/icones-neutros.mjs (usa o Chromium do Playwright, o dos testes)
import { writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const AVIAO = 'M12 2.5c.8 0 1.5.7 1.5 1.5v5.5l7 4v2l-7-2v4.2l2 1.6V21L12 20l-3.5 1v-1.7l2-1.6v-4.2l-7 2v-2l7-4V4c0-.8.7-1.5 1.5-1.5z';
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#F2B705"/><path transform="translate(3 3) scale(.75)" fill="#12263A" d="${AVIAO}"/></svg>
`;

const pasta = new URL('../img/', import.meta.url);
await writeFile(new URL('autoescala.svg', pasta), SVG);
const navegador = await chromium.launch();
try {
  for (const [nome, lado] of [['autoescala-32.png', 32], ['autoescala-180.png', 180]]) {
    const pagina = await navegador.newPage({ viewport: { width: lado, height: lado } });
    await pagina.setContent(`<style>html,body{margin:0;background:transparent}img{display:block;width:${lado}px;height:${lado}px}</style><img src="data:image/svg+xml;base64,${Buffer.from(SVG).toString('base64')}">`);
    await pagina.locator('img').evaluate(img => img.decode());
    await writeFile(new URL(nome, pasta), await pagina.screenshot({ omitBackground: true }));
    await pagina.close();
  }
} finally {
  await navegador.close();
}
console.log('img/autoescala.svg, img/autoescala-32.png e img/autoescala-180.png');
