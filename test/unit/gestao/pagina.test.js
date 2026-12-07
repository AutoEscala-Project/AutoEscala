// A página da gestão de aeronaves (gestao.html): a política de segurança só deixa conversar com o banco da prévia (o da
// produção, nunca); as fontes e o jsPDF vêm do próprio endereço (a demonstração sem rede), os mesmos arquivos que
// index.html pede aos CDNs (a mesma integridade); o supabase-js é o de index.html, só no modo com banco
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { PROJETOS } from '../../../js/config-supabase.js';

const caminho = relativo => new URL(`../../../${relativo}`, import.meta.url);
const ler = relativo => readFileSync(caminho(relativo), 'utf8');
const PAGINA = ler('gestao.html');
const INDEX = ler('index.html');

function politica(html) {
  const m = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(m, 'a página tem a política');
  return Object.fromEntries(m[1].split(';').map(d => d.trim().split(/\s+/)).filter(([nome]) => nome).map(([nome, ...fontes]) => [nome, fontes]));
}

test('a política: conexões só com a própria página, a prévia e o servidor falso dos testes; nunca a produção', () => {
  const p = politica(PAGINA);
  assert.deepEqual(p['connect-src'], ["'self'", PROJETOS.previa.url, PROJETOS.teste.url]);
  assert.ok(!PAGINA.includes(new URL(PROJETOS.producao.url).hostname));
  assert.deepEqual(p['default-src'], ["'self'"]);
  assert.deepEqual(p['font-src'], ["'self'"]);
  assert.deepEqual(p['style-src'], ["'self'"]);
  assert.deepEqual(p['script-src'], ["'self'", 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/']);
  assert.deepEqual(p['object-src'], ["'none'"]);
  assert.ok(PAGINA.indexOf('Content-Security-Policy') < PAGINA.indexOf('<link'), 'a política antes dos estilos');
});

test('a página não pede nada de fora: nem fontes do Google, nem scripts de CDN no HTML', () => {
  assert.doesNotMatch(PAGINA, /fonts\.googleapis|fonts\.gstatic|cdnjs|<script[^>]+src="https?:/);
  for (const [, href] of PAGINA.matchAll(/(?:href|src)="([^"#]+)"/g)) {
    assert.ok(!/^https?:/.test(href), href);
    assert.ok(existsSync(caminho(href)), `${href} existe`);
  }
});

test('o supabase-js do modo com banco é o de index.html: a mesma versão e a mesma integridade', () => {
  const cliente = ler('js/gestao/cliente.js');
  const [, src, integridade] = INDEX.match(/<script src="(https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@[^"]+)" integrity="([^"]+)"/);
  assert.ok(cliente.includes(`src: '${src}'`));
  assert.ok(cliente.includes(`integrity: '${integridade}'`));
});

test('bibliotecas/: os arquivos têm a integridade que index.html exige dos CDNs, e as licenças vão junto', () => {
  for (const [arquivo, nome] of [['jspdf-4.2.1.umd.min.js', 'jspdf/4.2.1/jspdf.umd.min.js'], ['jspdf.plugin.autotable-5.0.9.min.js', 'jspdf-autotable/5.0.9/jspdf.plugin.autotable.min.js']]) {
    const [, integridade] = INDEX.match(new RegExp(`${nome.replace(/[./]/g, '\\$&')}" integrity="([^"]+)"`));
    const hash = `sha512-${createHash('sha512').update(readFileSync(caminho(`bibliotecas/${arquivo}`))).digest('base64')}`;
    assert.equal(hash, integridade, arquivo);
  }
  assert.ok(existsSync(caminho('bibliotecas/LICENSE-jspdf.txt')) && existsSync(caminho('bibliotecas/LICENSE-jspdf-autotable.txt')));
});

test('gestao.html carrega o jsPDF e o AutoTable de bibliotecas/, com a integridade de index.html', () => {
  const gestao = ler('gestao.html');
  for (const [arquivo, nome] of [['jspdf-4.2.1.umd.min.js', 'jspdf/4.2.1/jspdf.umd.min.js'], ['jspdf.plugin.autotable-5.0.9.min.js', 'jspdf-autotable/5.0.9/jspdf.plugin.autotable.min.js']]) {
    const [, integridade] = INDEX.match(new RegExp(`${nome.replace(/[./]/g, '\\$&')}" integrity="([^"]+)"`));
    assert.ok(gestao.includes(`<script defer src="bibliotecas/${arquivo}" integrity="${integridade}"></script>`), arquivo);
  }
  assert.ok(!/cdnjs|jsdelivr\.net\/npm\/jspdf/.test(gestao));
});

test('as fontes: cada @font-face aponta para um WOFF2 de fontes/, e a licença OFL de cada família vai junto', () => {
  const css = ler('css/gestao/fontes.css');
  const urls = [...css.matchAll(/url\("\.\.\/\.\.\/(fontes\/[^"]+)"\)/g)].map(m => m[1]);
  assert.equal(urls.length, 6);
  for (const url of urls) {
    const bytes = readFileSync(caminho(url));
    assert.equal(bytes.subarray(0, 4).toString('latin1'), 'wOF2', url);
  }
  assert.deepEqual(readdirSync(caminho('fontes')).filter(a => a.endsWith('.woff2')).sort(), urls.map(u => u.slice(7)).sort());
  for (const licenca of ['OFL-barlow.txt', 'OFL-barlow-semi-condensed.txt']) assert.match(ler(`fontes/${licenca}`), /SIL OPEN FONT LICENSE/i);
});

test('a honestidade na tela: a faixa da demonstração e os selos de protótipo', () => {
  assert.match(PAGINA, /Demonstração · dados fictícios/);
  assert.match(PAGINA, /Reiniciar demonstração/);
  assert.match(PAGINA, /Financeiro <span class="gestao-prototipo">Protótipo<\/span>/);
  assert.match(PAGINA, /Fornecedores <span class="gestao-prototipo">Protótipo<\/span>/);
  assert.doesNotMatch(PAGINA, /RBAC 117|ACPM|Pará de Minas|acpm-aguia/);
});

test('o JavaScript da gestão não carrega o app da escola: só os módulos comuns, nunca a casca da escola nem o backend dela', () => {
  const visitados = new Set();
  const fila = ['js/gestao/inicio.js'];
  while (fila.length) {
    const atual = fila.pop();
    if (visitados.has(atual)) continue;
    visitados.add(atual);
    for (const [, importado] of ler(atual).matchAll(/^\s*(?:import|export)[^'"]*from\s+'([^']+)'|import\('([^']+)'\)/gm)) {
      if (!importado) continue;
      fila.push(new URL(importado, caminho(atual)).pathname.replace(caminho('').pathname, ''));
    }
  }
  const daEscola = [...visitados].filter(m => !m.startsWith('js/gestao/'));
  // Os comuns: a configuração, o DOM, o formato e o componente de lista e detalhe (Pilotos)
  assert.deepEqual(daEscola.sort(), ['js/config-supabase.js', 'js/config.js', 'js/detalhe.js', 'js/dom.js', 'js/format.js', 'js/funcionalidades.js',
    'js/lista.js', 'js/marca.js', 'js/sem-falhar.js', 'js/tempos.js', 'js/views/detalhe.js', 'js/views/lista.js', 'js/views/mestre-detalhe.js', 'js/views/navegacao.js'].sort());
});
