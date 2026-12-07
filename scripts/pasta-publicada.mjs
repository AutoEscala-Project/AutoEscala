// Monta as pastas que vão para o Cloudflare (wrangler.jsonc, .github/workflows/publicar.yml): só o que o navegador carrega,
// as páginas (o app, a TV, a aba da planilha e, só na prévia, a gestão de aeronaves), css, js, img, o modelo do Excel e,
// só na prévia, as fontes e as bibliotecas da gestão. Testes, migrações, documentos,
// scripts e qualquer arquivo fora do git ficam de fora.
// Duas pastas, uma por ambiente (o wrangler escolhe a dele: deploy publica <destino>, deploy --env previa publica
// <destino>-previa):
//   <destino>         a produção: a cópia dos arquivos do repositório, byte a byte, com a marca do ACPM
//   <destino>-previa  a prévia: a marca neutra (scripts/marcas.mjs)
// Uso: node scripts/pasta-publicada.mjs [destino] (padrão: publicar/, fora do git)
import { cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TROCAS, SO_NA_PRODUCAO, SO_NA_PREVIA, naMarcaNeutra } from './marcas.mjs';

// A página da gestão de aeronaves, as fontes e as bibliotecas dela só vão para a prévia (SO_NA_PREVIA)
const PUBLICADOS = ['index.html', 'painel.html', 'planilha.html', 'gestao.html', 'css', 'js', 'img', 'modelos', 'fontes', 'bibliotecas'];

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const destino = resolve(raiz, process.argv[2] ?? 'publicar');
const destinoDaPrevia = `${destino}-previa`;
if (destino === raiz || destinoDaPrevia === raiz) throw new Error('O destino não pode ser a raiz do repositório');

async function montar(pasta, { fora, neutra }) {
  const deFora = new Set(fora);
  await rm(pasta, { recursive: true, force: true });
  await mkdir(pasta, { recursive: true });
  const filtro = origem => !deFora.has(relative(raiz, origem).split(sep).join('/'));
  for (const item of PUBLICADOS) await cp(join(raiz, item), join(pasta, item), { recursive: true, filter: filtro });
  if (!neutra) return;
  for (const caminho of [...Object.keys(TROCAS), 'js/marca.js']) {
    await writeFile(join(pasta, caminho), naMarcaNeutra(caminho, await readFile(join(raiz, caminho), 'utf8')));
  }
}

await montar(destino, { fora: SO_NA_PREVIA, neutra: false });
await montar(destinoDaPrevia, { fora: SO_NA_PRODUCAO, neutra: true });
console.log(`Pastas publicadas: ${destino} (produção) e ${destinoDaPrevia} (prévia, marca neutra): ${PUBLICADOS.join(', ')}`);
