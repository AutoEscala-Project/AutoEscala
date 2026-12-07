/* global document, window, requestAnimationFrame */
// Grava o vídeo da demonstração da gestão de aeronaves: o roteiro de scripts/roteiro-da-demonstracao.mjs (o mesmo que
// test/e2e/demonstracao.spec.js confere), na demonstração sem rede, no ritmo de uma pessoa, em 1920×1080, com um cursor
// visível e legendas curtas. O cursor e as legendas são deste script (injetados na página), não do app.
//
// O vídeo sai em MP4 (H.264, pelo ffmpeg) fora do repositório: nenhum vídeo entra no git.
//
// Uso: node scripts/gravar-demonstracao.mjs [--saida <arquivo.mp4>] [--base <endereço já servido>] [--ritmo 1.5]
//   --saida  padrão: ~/Altiv/demos/autoescala-demonstracao.mp4
//   --base   padrão: sobe o servidor local (scripts/serve.mjs) numa porta livre, só para a gravação
//   --ritmo  multiplica as pausas do roteiro (o vídeo mira de 2:30 a 3:30)
// Se o Google Drive para computador estiver instalado, copia o MP4 para AutoEscala/comercial no Meu Drive.
import { spawn, execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { ENDERECO_DA_DEMONSTRACAO, ROTEIRO } from './roteiro-da-demonstracao.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
// O vídeo sai a 1920×1080; a página é gravada a 1536×864 e o ffmpeg amplia 1,25× (o texto do app fica maior no vídeo)
const LARGURA = 1920, ALTURA = 1080, ESCALA = 1.25;
const PAGINA = { width: LARGURA / ESCALA, height: ALTURA / ESCALA };

function argumento(nome, padrao) {
  const i = process.argv.indexOf(`--${nome}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : padrao;
}
const SAIDA = argumento('saida', join(homedir(), 'Altiv', 'demos', 'autoescala-demonstracao.mp4')).replace(/^~(?=\/)/, homedir());
const RITMO = Number(argumento('ritmo', '1.5'));
if (SAIDA.startsWith(RAIZ)) throw new Error('O vídeo não pode ficar dentro do repositório.');

const portaLivre = () => new Promise((resolve, reject) => {
  const s = createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function subirServidor() {
  const porta = await portaLivre();
  const servidor = spawn(process.execPath, [join(RAIZ, 'scripts', 'serve.mjs')], { env: { ...process.env, PORT: String(porta) }, stdio: 'ignore' });
  const base = `http://localhost:${porta}`;
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${base}/gestao`)).ok) return { base, servidor }; } catch { /* ainda subindo */ }
    await new Promise(r => setTimeout(r, 100));
  }
  servidor.kill();
  throw new Error('O servidor local não subiu.');
}

// O cursor e a legenda, em cada página que abre (fora do app: só a gravação os tem)
function sobreposicao() {
  const montar = () => {
    if (document.getElementById('gravacao-cursor') || !document.body) return;
    const cursor = document.createElement('div');
    cursor.id = 'gravacao-cursor';
    cursor.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.4-6.9L4 20z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(cursor.style, { position: 'fixed', left: '0', top: '0', zIndex: '2147483647', pointerEvents: 'none', transform: 'translate(768px, 432px)', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.35))' });
    const anel = document.createElement('div');
    Object.assign(anel.style, { position: 'fixed', width: '44px', height: '44px', margin: '-22px 0 0 -22px', borderRadius: '50%', border: '3px solid #f5b400', opacity: '0', zIndex: '2147483646', pointerEvents: 'none', transition: 'opacity .35s, transform .35s' });
    const legenda = document.createElement('div');
    legenda.id = 'gravacao-legenda';
    Object.assign(legenda.style, { position: 'fixed', left: '50%', bottom: '40px', transform: 'translateX(-50%)', maxWidth: '1180px', padding: '12px 22px', borderRadius: '12px', background: 'rgba(12,24,38,.92)', color: '#fff', font: '600 24px/1.35 Barlow, system-ui, sans-serif', textAlign: 'center', zIndex: '2147483645', pointerEvents: 'none', opacity: '0', transition: 'opacity .3s' });
    document.body.append(legenda, anel, cursor);
    const posicao = window.__gravacaoPosicao || { x: 768, y: 432 };
    cursor.style.transform = `translate(${posicao.x - 4}px, ${posicao.y - 2}px)`;
    document.addEventListener('mousemove', e => {
      window.__gravacaoPosicao = { x: e.clientX, y: e.clientY };
      cursor.style.transform = `translate(${e.clientX - 4}px, ${e.clientY - 2}px)`;
    }, true);
    document.addEventListener('mousedown', e => {
      Object.assign(anel.style, { left: `${e.clientX}px`, top: `${e.clientY}px`, opacity: '1', transform: 'scale(.6)' });
      requestAnimationFrame(() => { anel.style.transform = 'scale(1.25)'; anel.style.opacity = '0'; });
    }, true);
    window.__gravacaoLegenda = texto => {
      legenda.style.opacity = '0';
      setTimeout(() => { legenda.textContent = texto; legenda.style.opacity = texto ? '1' : '0'; }, 250);
    };
    if (window.__gravacaoTexto) window.__gravacaoLegenda(window.__gravacaoTexto);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar);
  else montar();
}

const CARTAO = (titulo, texto) => `<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;background:#0c1826;color:#fff;font-family:system-ui,sans-serif">
<div style="font-size:54px;font-weight:700;letter-spacing:.5px">${titulo}</div><div style="font-size:26px;margin-top:18px;color:#c9d6e3">${texto}</div></body></html>`;

async function gravar(base) {
  const pastaDoVideo = await mkdtemp(join(tmpdir(), 'gravacao-'));
  const navegador = await chromium.launch();
  try {
    const contexto = await navegador.newContext({
      viewport: PAGINA, deviceScaleFactor: 1, acceptDownloads: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
      baseURL: base, recordVideo: { dir: pastaDoVideo, size: PAGINA }
    });
    // Só o próprio endereço: a demonstração sem rede
    await contexto.route('**/*', route => (new URL(route.request().url()).origin === new URL(base).origin ? route.fallback() : route.abort()));
    await contexto.addInitScript(sobreposicao);
    const page = await contexto.newPage();
    const erros = [];
    page.on('pageerror', e => erros.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') erros.push(m.text()); });

    let legendaAtual = '';
    const legenda = texto => {
      legendaAtual = texto;
      return page.evaluate(t => { window.__gravacaoTexto = t; window.__gravacaoLegenda?.(t); }, texto).catch(() => {});
    };
    const pausa = ms => page.waitForTimeout(Math.round(ms * RITMO));
    const moverPara = async locator => {
      await locator.scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      const caixa = await locator.boundingBox();
      await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2, { steps: 28 });
      await page.waitForTimeout(350);
    };
    const ajudas = {
      page, expect, pausa,
      legenda: texto => { legenda(texto); },
      clicar: async locator => { await moverPara(locator); await locator.click(); await page.waitForTimeout(300); },
      escolher: async (select, valor) => { await moverPara(select); await page.waitForTimeout(300); await select.selectOption(valor); await page.waitForTimeout(400); },
      baixar: async (acao, nome) => {
        const [download] = await Promise.all([page.waitForEvent('download'), acao()]);
        if (download.suggestedFilename() !== nome) throw new Error(`O PDF saiu como ${download.suggestedFilename()}`);
        await download.path();
      }
    };

    await page.setContent(CARTAO('AutoEscala · gestão de aeronaves', 'Demonstração com dados fictícios'));
    await pausa(2800);
    for (const { titulo, passo } of ROTEIRO) {
      console.log(titulo);
      await passo(ajudas);
      // A legenda continua depois de uma navegação (o roteiro só navega no primeiro passo)
      if (legendaAtual) await legenda(legendaAtual);
    }
    await legenda('');
    await pausa(800);
    await page.setContent(CARTAO('AutoEscala', 'Voos, pilotos, aeronaves, documentos e o relatório do proprietário'));
    await pausa(2800);
    if (erros.length) throw new Error(`Erros na página: ${erros.join(' | ')}`);
    const video = page.video();
    await contexto.close();
    return { webm: await video.path(), pastaDoVideo };
  } finally {
    await navegador.close();
  }
}

async function copiarParaODrive(mp4) {
  const nuvem = join(homedir(), 'Library', 'CloudStorage');
  const contas = (await readdir(nuvem).catch(() => [])).filter(n => n.startsWith('GoogleDrive-'));
  for (const conta of contas) {
    for (const meu of ['My Drive', 'Meu Drive']) {
      const pasta = join(nuvem, conta, meu);
      if (!(await stat(pasta).catch(() => null))) continue;
      const destino = join(pasta, 'AutoEscala', 'comercial');
      await mkdir(destino, { recursive: true });
      await copyFile(mp4, join(destino, 'autoescala-demonstracao.mp4'));
      return join(destino, 'autoescala-demonstracao.mp4');
    }
  }
  return null;
}

const externo = argumento('base', null);
const { base, servidor } = externo ? { base: externo, servidor: null } : await subirServidor();
try {
  console.log(`Gravando em ${base}${ENDERECO_DA_DEMONSTRACAO} (ritmo ${RITMO})`);
  const { webm, pastaDoVideo } = await gravar(base);
  await mkdir(dirname(SAIDA), { recursive: true });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-vf', `scale=${LARGURA}:${ALTURA}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', '30', '-movflags', '+faststart', '-an', SAIDA]);
  await rm(pastaDoVideo, { recursive: true, force: true });
  const segundos = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', SAIDA]).toString().trim());
  console.log(`Vídeo: ${SAIDA} (${Math.floor(segundos / 60)}:${String(Math.round(segundos % 60)).padStart(2, '0')})`);
  const noDrive = await copiarParaODrive(SAIDA);
  console.log(noDrive ? `Cópia no Google Drive: ${noDrive}` : 'O Google Drive para computador não está instalado: o vídeo fica só no caminho acima.');
} finally {
  servidor?.kill();
}
