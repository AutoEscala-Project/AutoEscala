// A aba da planilha (planilha.html): o Excel da escala que Aprovar › Excel abriu (js/export.js), para a operadora conferir e
// baixar. A aba chega de três jeitos, pelo endereço (o que vem depois do #):
// - #espera=<nonce>: aberta agora pelo app, espera a planilha por postMessage (só da página que a abriu, da mesma origem e
//   com o mesmo nonce): o link assinado (modo compartilhado; o endereço passa a ser o do link, para recarregar e copiar) ou
//   o arquivo direto (sem o servidor: "sem link"), ou o erro da montagem;
// - #arquivo=<link assinado>&expira=<segundos>&nome=<arquivo>: a planilha no servidor, por 1 h (também em outro
//   computador, sem login). O link só vale se for de um dos projetos do app (js/config-supabase.js) e do bucket das
//   planilhas: outro endereço não é buscado;
// - sem nada: não há planilha para mostrar.
// A tabela é desenhada só com textContent e o estilo pelo CSSOM (nada do arquivo vira HTML). "Baixar" salva os bytes que a
// aba já tem (vale depois que o link vence)
import { lerZip } from './zip.js';
import { paraVer } from './leitor-da-planilha.js';
import { PROJETOS } from './config-supabase.js';
import { BUCKET, VALIDADE_DO_LINK_S, MIME } from './planilha-temporaria.js';
import { MARCA } from './marca.js';

const $ = id => document.getElementById(id);
const NOME = /^escala-acpm-(\d{4})-(\d{2})-(\d{2})\.xlsx$/;
const ORIGENS = Object.values(PROJETOS).map(p => new URL(p.url).origin);
const CAMINHO_DO_LINK = `/storage/v1/object/sign/${BUCKET}/`;
// O link que não responde (sinal fraco, portal cativo): a aba desiste e, aberta pelo app, recebe o arquivo direto
const ESPERA_DO_LINK_MS = 20000;
// O app que não responde: mais que o modelo e o envio juntos (20 s cada, js/export.js)
const ESPERA_DO_APP_MS = 60000;
const TEXTOS = {
  invalido: 'Link inválido.',
  expirado: 'O link expirou ou não vale mais. Exporte de novo no AutoEscala (Aprovar › Excel).',
  semPlanilha: 'Nenhuma planilha para mostrar. Abra pelo AutoEscala: Aprovar › Excel.',
  semConexao: 'Não foi possível abrir a planilha. Verifique a conexão e recarregue a página.',
  estragada: 'O arquivo não é uma planilha que esta aba consiga mostrar. Baixe e abra no Excel.',
  outroArquivo: 'O que chegou não é uma planilha. Verifique a conexão e recarregue a página, ou exporte de novo no AutoEscala (Aprovar › Excel).',
  naoVeio: 'A planilha não chegou do AutoEscala. Feche esta aba e exporte de novo (Aprovar › Excel).',
  semLink: 'Sem link: esta planilha está só nesta aba (o arquivo não foi enviado ao servidor). Baixar funciona normalmente.'
};

function mostrarErro(texto) {
  $('estado').hidden = true;
  $('erro').hidden = false;
  $('erro').textContent = texto;
}
function mostrarEstado(texto) {
  $('erro').hidden = true;
  $('estado').hidden = false;
  $('estado').textContent = texto;
}

// O link do servidor que a aba aceita: https, de um dos projetos do app, no caminho dos links assinados do bucket
function linkValido(endereco) {
  try {
    const url = new URL(endereco);
    return url.protocol === 'https:' && ORIGENS.includes(url.origin) && url.pathname.startsWith(CAMINHO_DO_LINK) && url.searchParams.has('token');
  } catch {
    return false;
  }
}

// A tabela da planilha: a largura de cada coluna, a altura de cada linha e cada célula com o texto e o estilo do arquivo
const borda = b => (b ? `${b.largura}px solid ${b.cor}` : '');
function desenhar(vista, legenda) {
  const tabela = document.createElement('table');
  tabela.className = 'planilha';
  const caption = document.createElement('caption');
  caption.textContent = legenda;
  tabela.append(caption);
  const colunas = document.createElement('colgroup');
  let largura = 0;
  for (const px of vista.larguras) {
    const col = document.createElement('col');
    col.style.width = `${px}px`;
    largura += px;
    colunas.append(col);
  }
  tabela.append(colunas);
  tabela.style.width = `${largura}px`;
  const corpo = document.createElement('tbody');
  for (const linha of vista.linhas) {
    const tr = document.createElement('tr');
    tr.style.height = `${linha.altura}px`;
    for (const celula of linha.celulas) {
      if (!celula) continue;
      const td = document.createElement('td');
      if (celula.colspan > 1) td.colSpan = celula.colspan;
      if (celula.rowspan > 1) td.rowSpan = celula.rowspan;
      td.textContent = celula.texto;
      const e = celula.estilo;
      if (e.fundo) td.style.backgroundColor = e.fundo;
      if (e.cor) td.style.color = e.cor;
      if (e.negrito) td.style.fontWeight = '700';
      if (e.italico) td.style.fontStyle = 'italic';
      if (e.sublinhado) td.style.textDecoration = 'underline';
      td.style.fontSize = `${e.tamanho}pt`;
      if (e.alinhamento) td.style.textAlign = e.alinhamento;
      td.style.verticalAlign = e.vertical;
      if (e.quebra) td.classList.add('quebra');
      td.style.borderTop = borda(e.bordas.top);
      td.style.borderRight = borda(e.bordas.right);
      td.style.borderBottom = borda(e.bordas.bottom);
      td.style.borderLeft = borda(e.bordas.left);
      tr.append(td);
    }
    corpo.append(tr);
  }
  tabela.append(corpo);
  $('rolagem').replaceChildren(tabela);
  $('rolagem').hidden = false;
}

// "Baixar": os bytes que a aba tem
function oferecerBaixar(bytes, nome) {
  const baixar = $('baixar');
  baixar.hidden = false;
  baixar.onclick = () => {
    const url = URL.createObjectURL(new Blob([bytes], { type: MIME }));
    const link = document.createElement('a');
    link.href = url;
    link.download = nome;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
}
// Todo .xlsx é um ZIP ("PK"): o que não é (a página de uma rede de visitantes) não se baixa
const ehZip = bytes => bytes[0] === 0x50 && bytes[1] === 0x4B;

// Mostra a planilha (os bytes do .xlsx) com o nome dela: o título com a data, a aba e "Baixar"
async function mostrar(bytes, nome) {
  let vista;
  try {
    vista = paraVer(await lerZip(bytes));
  } catch (e) {
    console.warn(e);
    // O navegador antigo (sem DecompressionStream) ou um arquivo que a aba não lê: ainda dá para baixar
    if (ehZip(bytes)) oferecerBaixar(bytes, nome);
    mostrarErro(ehZip(bytes) ? TEXTOS.estragada : TEXTOS.outroArquivo);
    return false;
  }
  const [, ano, mes, dia] = NOME.exec(nome);
  const titulo = `Planilha da escala — ${dia}/${mes}/${ano}`;
  document.title = `${titulo} - ${MARCA.nome}`;
  $('titulo').textContent = titulo;
  $('aba').textContent = `Aba ${vista.aba}`;
  $('aba').hidden = false;
  desenhar(vista, `Aba ${vista.aba}`);
  $('estado').hidden = true;
  oferecerBaixar(bytes, nome);
  return true;
}

// A planilha do servidor, pelo link assinado. Devolve se abriu
async function abrirPeloLink({ arquivo, expira, nome }) {
  if (!linkValido(arquivo) || !NOME.test(nome || '') || !Number.isFinite(expira)) {
    mostrarErro(TEXTOS.invalido);
    return false;
  }
  if (expira * 1000 <= Date.now()) {
    mostrarErro(TEXTOS.expirado);
    return false;
  }
  mostrarEstado('Abrindo a planilha…');
  // A resposta e o corpo dentro do prazo
  const controle = new AbortController();
  const prazo = setTimeout(() => controle.abort(), ESPERA_DO_LINK_MS);
  let bytes;
  try {
    const resposta = await fetch(arquivo, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: controle.signal });
    if (!resposta.ok) {
      mostrarErro([400, 401, 403, 404].includes(resposta.status) ? TEXTOS.expirado : TEXTOS.semConexao);
      return false;
    }
    bytes = new Uint8Array(await resposta.arrayBuffer());
  } catch {
    mostrarErro(TEXTOS.semConexao);
    return false;
  } finally {
    clearTimeout(prazo);
  }
  if (!await mostrar(bytes, nome)) return false;
  const ate = new Date(expira * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const horas = VALIDADE_DO_LINK_S / 3600;
  $('validade').textContent = `O link vale até ${ate} (${horas} ${horas === 1 ? 'hora' : 'horas'}). Depois disso, exporte de novo no AutoEscala.`;
  $('validade').hidden = false;
  const copiar = $('copiar');
  copiar.hidden = false;
  copiar.onclick = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      mostrarEstado('Link copiado: quem abrir vê esta planilha até o link vencer, sem entrar no AutoEscala.');
    } catch {
      prompt('Copie o link da planilha:', window.location.href);
    }
  };
  return true;
}

const doEndereco = () => new URLSearchParams(window.location.hash.slice(1));
const linkDoEndereco = h => ({ arquivo: h.get('arquivo'), expira: Number(h.get('expira')), nome: h.get('nome') });

// Aberta pelo app: espera a planilha da página que a abriu
function esperarOApp(nonce) {
  const app = window.opener;
  if (!app) {
    mostrarErro(TEXTOS.semPlanilha);
    return;
  }
  const responder = mensagem => { try { app.postMessage({ ...mensagem, nonce }, window.location.origin); } catch { /* o app fechou */ } };
  let recebida = false;
  // O app pode demorar a ouvir: o aviso se repete até a primeira resposta
  const aguardando = () => responder({ tipo: 'aguardando' });
  // (o app que fechou, ou que não responde a tempo: a aba diz; a planilha que chegar depois ainda aparece)
  const inicio = Date.now();
  const repetir = setInterval(() => {
    if (recebida) { clearInterval(repetir); return; }
    if (app.closed || Date.now() - inicio > ESPERA_DO_APP_MS) { clearInterval(repetir); mostrarErro(TEXTOS.naoVeio); return; }
    aguardando();
  }, 1000);
  window.addEventListener('message', async e => {
    if (e.origin !== window.location.origin || e.source !== app || !e.data || e.data.nonce !== nonce) return;
    const m = e.data;
    recebida = true;
    clearInterval(repetir);
    if (m.tipo === 'erro') {
      mostrarErro(String(m.texto || 'Não foi possível montar a planilha.'));
      return;
    }
    if (m.tipo === 'link') {
      const link = { arquivo: String(m.url || ''), expira: Number(m.expiraEm), nome: String(m.nome || '') };
      if (!linkValido(link.arquivo) || !NOME.test(link.nome)) { mostrarErro(TEXTOS.invalido); responder({ tipo: 'falhou' }); return; }
      // O endereço passa a ser o do link: recarregar e "Copiar link" abrem a mesma planilha
      window.history.replaceState(null, '', `#arquivo=${encodeURIComponent(link.arquivo)}&expira=${link.expira}&nome=${encodeURIComponent(link.nome)}`);
      responder({ tipo: await abrirPeloLink(link) ? 'aberta' : 'falhou' });
      return;
    }
    if (m.tipo === 'arquivo' && m.bytes instanceof ArrayBuffer && NOME.test(String(m.nome || ''))) {
      // Sem o link: o endereço volta a ser o da aba sem planilha (recarregar não acha nada)
      window.history.replaceState(null, '', window.location.pathname);
      $('erro').hidden = true;
      if (await mostrar(new Uint8Array(m.bytes), m.nome)) {
        $('validade').textContent = TEXTOS.semLink;
        $('validade').hidden = false;
        $('copiar').hidden = true;
        responder({ tipo: 'aberta' });
      } else responder({ tipo: 'falhou' });
    }
  });
  aguardando();
}

const endereco = doEndereco();
if (endereco.has('arquivo')) abrirPeloLink(linkDoEndereco(endereco));
else if (/^[0-9a-f-]{36}$/.test(endereco.get('espera') || '')) esperarOApp(endereco.get('espera'));
else mostrarErro(TEXTOS.semPlanilha);
