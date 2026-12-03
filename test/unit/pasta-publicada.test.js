// As pastas que vão para o ar (scripts/pasta-publicada.mjs, wrangler.jsonc: a da produção e a da prévia) têm tudo o que as
// páginas carregam, e nada além do app. A da produção é a cópia dos arquivos do repositório, byte a byte (a marca do
// ACPM); a da prévia tem a marca neutra (scripts/marcas.mjs). Os testes E2E servem o repositório inteiro: só este teste pega um arquivo que o app carrega e que ficou
// fora da lista (uma pasta nova de fontes ou ícones, por exemplo), que no ar daria 404.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SO_NA_PRODUCAO, SO_NA_PREVIA } from '../../scripts/marcas.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PAGINAS = ['index.html', 'painel.html', 'planilha.html'];
// A gestão de aeronaves (gestao.html) é só da prévia
const PAGINAS_DA_PREVIA = [...PAGINAS, 'gestao.html'];

// Um endereço do próprio site (relativo), sem a âncora e a busca; null para os de fora (https:, data:, #…)
function local(ref) {
  if (!ref || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) return null;
  return ref.split(/[?#]/)[0] || null;
}

const junto = (base, ref) => posix.normalize(posix.join(posix.dirname(base), ref));

// O que as duas páginas carregam: src e href das tags, os módulos importados (estáticos e import() com texto), o CSS
// (@import e url()) e os arquivos que o JS pede pelo caminho a partir da página ('modelos/…', './img/…', 'painel.html').
// Limites: um caminho montado em tempo de execução (import() com template, new URL('../x', import.meta.url)) não é
// seguido; um texto com cara de arquivo que não é do site (o nome de um download como 'escala.pdf') seria tomado por um
// arquivo e acusado como faltando (hoje esses nomes são montados com template e não entram)
function arquivosCarregados(base = RAIZ, paginas = PAGINAS) {
  const ler = caminho => readFileSync(join(base, caminho), 'utf8');
  const achados = new Set(paginas);
  const fila = [];
  const incluir = caminho => { if (!achados.has(caminho)) { achados.add(caminho); fila.push(caminho); } };
  for (const pagina of paginas) {
    for (const [, ref] of ler(pagina).matchAll(/\s(?:src|href)\s*=\s*["']([^"']+)["']/g)) {
      const caminho = local(ref);
      if (caminho) incluir(junto(pagina, caminho));
    }
  }
  while (fila.length) {
    const arquivo = fila.shift();
    // Só o CSS e o JS carregam outros arquivos (imagens e planilhas não são lidas). As bibliotecas de terceiros
    // (bibliotecas/, o jsPDF da gestão) não carregam arquivos do app: os nomes dentro delas ('generated.pdf') não são caminhos
    if (!/\.(css|js)$/.test(arquivo) || arquivo.startsWith('bibliotecas/') || !existsSync(join(base, arquivo))) continue;
    const texto = ler(arquivo);
    if (arquivo.endsWith('.css')) {
      for (const m of texto.matchAll(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)|url\(\s*["']?([^"')]+)/g)) {
        const caminho = local((m[1] ?? m[2]).trim());
        if (caminho) incluir(junto(arquivo, caminho));
      }
    }
    if (arquivo.endsWith('.js')) {
      const modulos = /(?:\bimport|\bexport)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
      for (const m of texto.matchAll(modulos)) {
        const caminho = local(m[1] ?? m[2] ?? m[3]);
        if (caminho) incluir(junto(arquivo, caminho));
      }
      // Caminhos a partir da página (fetch, <img> montado no JS, a troca para painel.html)
      for (const [, ref] of texto.matchAll(/['"`]((?:\.\/)?(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:png|jpe?g|svg|ico|webp|gif|xlsx|pdf|json|css|html|woff2?))(?=['"`?$])/gi)) {
        incluir(posix.normalize(ref));
      }
    }
  }
  return [...achados].sort();
}

// Os arquivos de uma pasta, com '/' (relativos a ela)
// Um caminho de scripts/marcas.mjs (um arquivo ou uma pasta inteira) está entre os arquivos
const tem = (arquivos, caminho) => arquivos.some(a => a === caminho || a.startsWith(`${caminho}/`));

const arquivosDe = (base, dentro = '') => readdirSync(join(base, dentro)).flatMap(nome => {
  const caminho = dentro ? `${dentro}/${nome}` : nome;
  return statSync(join(base, caminho)).isDirectory() ? arquivosDe(base, caminho) : [caminho];
});

describe('A pasta publicada', () => {
  let pasta, previa, temporaria;
  before(() => {
    temporaria = mkdtempSync(join(tmpdir(), 'acpm-publicada-'));
    pasta = join(temporaria, 'publicar');
    previa = `${pasta}-previa`;
    execFileSync(process.execPath, [join(RAIZ, 'scripts/pasta-publicada.mjs'), pasta], { stdio: 'pipe' });
  });
  after(() => rmSync(temporaria, { recursive: true, force: true }));

  it('acha o que as páginas carregam (as duas páginas, o CSS, os módulos, o logo e o modelo do Excel)', () => {
    const carregados = arquivosCarregados();
    for (const esperado of ['index.html', 'painel.html', 'planilha.html', 'css/app.css', 'css/visualizador.css', 'js/main.js', 'js/painel.js', 'js/engine.js',
      'js/visualizador.js', 'js/leitor-da-planilha.js',
      'img/acpm-aguia.png', 'img/favicon-32.png', 'modelos/escala-cavok.xlsx']) {
      assert.ok(carregados.includes(esperado), esperado);
    }
  });

  it('tudo o que as páginas carregam existe no repositório', () => {
    const faltando = arquivosCarregados().filter(caminho => !existsSync(join(RAIZ, caminho)));
    assert.deepEqual(faltando, []);
  });

  it('tudo o que as páginas carregam vai para o ar (senão daria 404 no site, com os testes E2E verdes)', () => {
    const deFora = arquivosCarregados().filter(caminho => existsSync(join(RAIZ, caminho)) && !existsSync(join(pasta, caminho)));
    assert.deepEqual(deFora, [], `fora de scripts/pasta-publicada.mjs: ${deFora.join(', ')}`);
  });

  // Exatamente o app: testes, migrações, documentos, scripts, .redesenho e a configuração nunca vão para o ar. Uma pasta
  // nova do app entra aqui e em scripts/pasta-publicada.mjs
  it('nada além do app vai para o ar', () => {
    assert.deepEqual(readdirSync(pasta).sort(), ['css', 'img', 'index.html', 'js', 'modelos', 'painel.html', 'planilha.html']);
    assert.deepEqual(readdirSync(previa).sort(), ['bibliotecas', 'css', 'fontes', 'gestao.html', 'img', 'index.html', 'js', 'modelos', 'painel.html', 'planilha.html']);
  });

  it('a produção é a cópia dos arquivos do repositório, byte a byte, sem os arquivos da marca neutra', () => {
    const arquivos = arquivosDe(pasta);
    for (const caminho of arquivos) assert.ok(readFileSync(join(pasta, caminho)).equals(readFileSync(join(RAIZ, caminho))), caminho);
    for (const caminho of SO_NA_PREVIA) assert.ok(!tem(arquivos, caminho), caminho);
    for (const caminho of SO_NA_PRODUCAO) assert.ok(tem(arquivos, caminho), caminho);
  });

  it('a produção não tem nada da gestão de aeronaves: nem a página, nem os módulos, nem as fontes e as bibliotecas dela', () => {
    const arquivos = arquivosDe(pasta);
    assert.deepEqual(arquivos.filter(a => /gestao|^fontes\/|^bibliotecas\//.test(a)), []);
    for (const caminho of arquivos.filter(a => /\.(js|html|css)$/.test(a))) {
      const semComentarios = readFileSync(join(pasta, caminho), 'utf8').replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|^\s*\/\/.*$/gm, '');
      assert.doesNotMatch(semComentarios, /gestao\.html|js\/gestao\/|\.\/gestao\//, caminho);
    }
  });

  it('a prévia tem o que as páginas dela carregam, sem a águia e sem os ícones do ACPM', () => {
    const carregados = arquivosCarregados(previa, PAGINAS_DA_PREVIA);
    assert.deepEqual(carregados.filter(caminho => !existsSync(join(previa, caminho))), []);
    for (const esperado of ['gestao.html', 'js/gestao/inicio.js', 'js/gestao/gerador/gerar.js', 'css/gestao/gestao.css', 'fontes/barlow-400.woff2']) {
      assert.ok(carregados.includes(esperado), esperado);
    }
    const arquivos = arquivosDe(previa);
    for (const caminho of SO_NA_PRODUCAO) assert.ok(!tem(arquivos, caminho), caminho);
    for (const caminho of SO_NA_PREVIA) assert.ok(tem(arquivos, caminho), caminho);
  });

  it('a prévia só muda as páginas e js/marca.js; o resto é a cópia do repositório', () => {
    const mudados = arquivosDe(previa).filter(caminho => !readFileSync(join(previa, caminho)).equals(readFileSync(join(RAIZ, caminho))));
    assert.deepEqual(mudados.sort(), ['index.html', 'js/marca.js', 'painel.html', 'planilha.html']);
  });
});
