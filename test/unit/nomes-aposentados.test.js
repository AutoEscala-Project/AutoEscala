// Os nomes aposentados (o passo I, a limpeza): o app não tem mais abas (são telas, js/telas.js), e o servidor falso não
// atende mais a função de 13 argumentos da agenda (o app chama só a de 16). Nenhum arquivo do app, dos testes ou dos
// scripts volta a usar um destes nomes. Fica de fora scripts/medir-estilos.mjs, o censo dos estilos, que ainda abre as
// telas pela navegação de antes do F1a e precisa de um conserto próprio (docs/PLAN.md, a revisão do B)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLOSSARIO, montarGlossario } from '../../js/glossario.js';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const ESTE = relative(RAIZ, fileURLToPath(import.meta.url)).split(sep).join('/');
const FORA = new Set([ESTE, 'scripts/medir-estilos.mjs']);

// O nome aposentado, a expressão que o acha e o nome de hoje (para a mensagem)
const APOSENTADOS = [
  { nome: 'ABAS_DO_GLOSSARIO', achar: /\bABAS_DO_GLOSSARIO\b/, hoje: 'TELAS_DO_GLOSSARIO' },
  { nome: 'refazerAba', achar: /\brefazerAba\b/, hoje: 'refazerCursos' },
  { nome: 'ABAS (o driver da casca)', achar: /\bABAS\b/, hoje: 'TODAS_AS_TELAS' },
  { nome: 'ABAS_DA_SECRETARIA', achar: /\bABAS_DA_SECRETARIA\b/, hoje: 'TELAS_DA_SECRETARIA' },
  { nome: 'botaoDaAba', achar: /\bbotaoDaAba\b/, hoje: 'botaoDaTela' },
  { nome: 'botoesDasAbas', achar: /\bbotoesDasAbas\b/, hoje: 'botoesDasTelas' },
  { nome: 'rotulosDasAbas', achar: /\brotulosDasAbas\b/, hoje: 'rotulosDasTelas' },
  { nome: 'abasVisiveis', achar: /\babasVisiveis\b/, hoje: 'telasVisiveis' },
  { nome: 'naAba (percorrerTelas)', achar: /\bnaAba\b/, hoje: 'naTela' },
  { nome: '.aba-selo', achar: /\baba-selo\b/, hoje: 'nada (o selo das abas saiu com elas)' },
  { nome: '.so-dados', achar: /\bso-dados\b/, hoje: 'nada (nenhum elemento tinha a classe)' },
  { nome: '#manual-abas', achar: /\bmanual-abas\b/, hoje: '#manual-telas' },
  { nome: '#manual-aba-rodizio', achar: /\bmanual-aba-rodizio\b/, hoje: '#manual-tela-rodizio' },
  { nome: 'ARGUMENTOS_DE_13 (o atalho de 13 do servidor falso)', achar: /\bARGUMENTOS_DE_13\b/, hoje: 'só a função de 16' }
];

const PASTAS = ['js', 'css', 'test', 'scripts'];
const SOLTOS = ['index.html', 'painel.html', 'planilha.html'];
const EXTENSOES = /\.(js|mjs|css|html)$/;

function arquivos(pasta) {
  return readdirSync(join(RAIZ, pasta)).flatMap(nome => {
    const caminho = `${pasta}/${nome}`;
    if (statSync(join(RAIZ, caminho)).isDirectory()) return arquivos(caminho);
    return EXTENSOES.test(nome) ? [caminho] : [];
  });
}

const TODOS = [...SOLTOS, ...PASTAS.flatMap(arquivos)].filter(a => !FORA.has(a));

describe('Os nomes aposentados', () => {
  it('a busca lê o app, os testes e os scripts', () => {
    for (const a of ['index.html', 'js/glossario.js', 'js/eventos/cursos.js', 'css/casca.css', 'test/e2e/telas/casca.js', 'test/e2e/falso/agenda.js']) {
      assert.ok(TODOS.includes(a), a);
    }
  });

  for (const { nome, achar, hoje } of APOSENTADOS) {
    it(`ninguém usa ${nome} (hoje: ${hoje})`, () => {
      const onde = TODOS.flatMap(a => readFileSync(join(RAIZ, a), 'utf8').split('\n')
        .flatMap((linha, i) => (achar.test(linha) ? [`${a}:${i + 1}`] : [])));
      assert.deepEqual(onde, []);
    });
  }

  it('o termo do glossário diz a tela dele, não a aba', () => {
    for (const glossario of [GLOSSARIO, montarGlossario(() => true), montarGlossario(() => false)]) {
      for (const [id, termo] of Object.entries(glossario)) {
        assert.ok(!Object.hasOwn(termo, 'aba'), id);
        assert.equal(typeof termo.tela, 'string', id);
      }
    }
  });
});
