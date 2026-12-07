// Servidor estático mínimo (sem dependências) para desenvolvimento local e testes E2E. Serve a marca neutra, como a prévia
// (scripts/marcas.mjs): as páginas com as trocas e o js/marca.js neutro; o resto, como está no disco.
// Uso: npm run serve  →  http://localhost:<a porta da pasta> (scripts/porta.mjs; o endereço sai no terminal). PORT=… escolhe
// outra (a das portas de duas pastas que coincidem)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { portaDoApp } from './porta.mjs';
import { naMarcaNeutra } from './marcas.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = portaDoApp(ROOT);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};
// Como o Cloudflare (html_handling, wrangler.jsonc): /gestao é a página gestao.html
const SEM_EXTENSAO = { '/gestao': '/gestao.html' };

createServer(async (req, res) => {
  const { pathname: pedido } = new URL(req.url, 'http://localhost');
  const pathname = SEM_EXTENSAO[pedido] || pedido;
  let file = normalize(join(ROOT, decodeURIComponent(pathname)));
  if (file !== ROOT && !file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const lido = await readFile(file);
    const neutro = naMarcaNeutra(relative(ROOT, file).split(sep).join('/'), lido.toString('utf8'));
    const body = neutro === null ? lido : neutro;
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Não encontrado');
  }
}).listen(PORT, () => console.log(`AutoEscala em http://localhost:${PORT}`));
