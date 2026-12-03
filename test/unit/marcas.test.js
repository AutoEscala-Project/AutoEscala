// As duas marcas (scripts/marcas.mjs): o js/marca.js do repositório é o do ACPM (a produção), byte a byte, e a marca neutra
// (a prévia e o localhost) tira das páginas e do JavaScript a águia, "ACPM" e "Pará de Minas"
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MARCAS, TROCAS, moduloDaMarca, naMarcaNeutra } from '../../scripts/marcas.mjs';
import { MARCA } from '../../js/marca.js';

const ler = caminho => readFileSync(new URL(`../../${caminho}`, import.meta.url), 'utf8');
const DO_ACPM = /ACPM|Pará de Minas|Aeroclube|acpm-aguia|favicon-32|apple-touch-icon\.png/;

describe('As marcas', () => {
  it('o js/marca.js do repositório é o da marca do ACPM, byte a byte', () => {
    assert.equal(ler('js/marca.js'), moduloDaMarca(MARCAS.acpm));
    assert.deepEqual({ ...MARCA }, { ...MARCAS.acpm });
  });

  it('as duas marcas têm os mesmos campos', () => {
    assert.deepEqual(Object.keys(MARCAS.neutra), Object.keys(MARCAS.acpm));
  });

  it('o js/marca.js neutro não tem nada do ACPM', () => {
    const neutro = naMarcaNeutra('js/marca.js', ler('js/marca.js'));
    assert.doesNotMatch(neutro.replace(/^\/\/.*$/gm, ''), DO_ACPM);
    assert.match(neutro, /nome: 'AutoEscala'/);
  });

  for (const pagina of Object.keys(TROCAS)) {
    it(`${pagina}: a marca neutra não tem a águia, "ACPM" nem "Pará de Minas" (fora dos comentários)`, () => {
      const neutra = naMarcaNeutra(pagina, ler(pagina)).replace(/<!--[\s\S]*?-->/g, '');
      assert.doesNotMatch(neutra, DO_ACPM);
    });
  }

  it('uma troca que não acha o texto exatamente uma vez para a montagem', () => {
    assert.throws(() => naMarcaNeutra('index.html', '<title>Outro</title>'), /acha .* 0 vezes/);
    const nome = '<meta name="application-name" content="AutoEscala - ACPM">';
    const dobrada = ler('planilha.html').replace(nome, nome + nome);
    assert.throws(() => naMarcaNeutra('planilha.html', dobrada), /2 vezes/);
  });

  it('os outros arquivos são os mesmos nas duas marcas', () => {
    assert.equal(naMarcaNeutra('js/main.js', ler('js/main.js')), null);
    assert.equal(naMarcaNeutra('css/casca.css', ler('css/casca.css')), null);
  });
});
