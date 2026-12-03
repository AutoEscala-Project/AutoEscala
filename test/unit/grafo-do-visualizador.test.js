// Os módulos que a aba da planilha (planilha.html → js/visualizador.js) carrega, numa lista escrita: a aba mostra o Excel da
// escala para a operadora conferir e baixar, e pode abrir sem login no computador do CAVOK (pelo link assinado). Ela não
// carrega o supabase-js nem nenhum módulo do app que leia ou grave dados: só o leitor da planilha, o ZIP, os endereços dos
// projetos (para conferir o link), as constantes da planilha temporária e a marca (o título da aba, js/marca.js). Um módulo
// que entra no grafo (ou sai dele) muda esta lista no mesmo commit
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as espree from 'espree';

const JS = resolve(fileURLToPath(new URL('../../', import.meta.url)), 'js');

function grafo(inicio) {
  const vistos = new Set();
  const visitar = arquivo => {
    if (vistos.has(arquivo)) return;
    vistos.add(arquivo);
    const arvore = espree.parse(readFileSync(arquivo, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
    for (const no of arvore.body) {
      if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(no.type) && no.source && no.source.value.startsWith('.')) {
        visitar(resolve(dirname(arquivo), no.source.value));
      }
    }
  };
  visitar(inicio);
  return [...vistos].map(a => relative(JS, a).split(sep).join('/')).sort();
}

describe('O grafo da aba da planilha', () => {
  it('js/visualizador.js carrega exatamente estes módulos', () => {
    assert.deepEqual(grafo(resolve(JS, 'visualizador.js')),
      ['config-supabase.js', 'leitor-da-planilha.js', 'marca.js', 'planilha-temporaria.js', 'visualizador.js', 'zip.js']);
  });

  it('o visualizador não usa innerHTML nem import(): tudo como texto, e o grafo é o escrito', () => {
    const codigo = readFileSync(resolve(JS, 'visualizador.js'), 'utf8');
    assert.doesNotMatch(codigo, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\bimport\(/);
  });
});
