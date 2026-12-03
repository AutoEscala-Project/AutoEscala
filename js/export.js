// Exportação da escala do dia em CSV, PDF (jsPDF + AutoTable carregados no index.html) e na planilha do modelo do
// aeroclube (Excel, js/planilha.js), que abre numa aba nova (planilha.html) para a operadora conferir e baixar.
import { hm, rotuloDoInicio, fmtH, pesoBr } from './format.js';
import { sumUniqueOperationalHours, consolidateTimelineSlots } from './engine.js';
import { S, RES, DATA, inativoNaDataAberta, estadoDaEscala } from './state.js';
import { showToast } from './dom.js';
import { HT } from './views/escala.js';
import { montarCsv, nomeDoCsv } from './csv.js';
import { textoDoStatus } from './status.js';
import { statusDoVoo } from './voo.js';
import { MODELO, nomeDaPlanilha, montarPlanilha } from './planilha.js';
import { MIME } from './planilha-temporaria.js';
import { ApiClient } from './storage.js';
import { fechamentosDoEstado } from './fechamentos.js';
import { MARCA } from './marca.js';

// Baixa o arquivo pelo navegador; o navegador que não deixar recebe um aviso (o que é: "o CSV", "o PDF", "a planilha")
function baixar(nome, dados, oQue) {
  try {
    const blob = dados instanceof Blob ? dados : new Blob([dados], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url;
    link.download = nome;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch {
    showToast(`Não foi possível baixar ${oQue} neste navegador.`);
    return false;
  }
}

// CSV para o portal de agendamento: agrupado por avião, em ordem de horário (js/csv.js). Cada exportação diz se o
// arquivo foi entregue ao navegador (o H só registra a que foi)
export function exp() {
  if (!RES) { showToast('Não há escala para exportar nesta data.'); return false; }
  const ok = baixar(nomeDoCsv(DATA), montarCsv(RES, S.fStatus || {}, S.fObs || {}), 'o CSV');
  if (ok) showToast('CSV exportado.', 'ok');
  return ok;
}

export function pdf() {
  if (!RES) { showToast('Não há escala para o PDF nesta data.'); return false; }
  // As duas bibliotecas carregam separadas (o jsPDF e o AutoTable, que faz as tabelas)
  if (!window.jspdf || typeof window.jspdf.jsPDF.API.autoTable !== 'function') { showToast('A biblioteca de PDF não carregou. Verifique a conexão e recarregue a página.'); return false; }

  const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const { out, al, tot } = RES;
  // O documento é a escala de voo do dia; o programa que o gerou, o AutoEscala (nos metadados do PDF)
  doc.setProperties({ title: `${MARCA.escalaDeVoo} - ${DATA.split('-').reverse().join('/')}`, creator: MARCA.nome });
  const rej = al.filter(a => a.t === 'err').length;
  const dt = DATA.split('-').reverse().join('/');
  const H = { fillColor: [18, 38, 58] };
  const Y = () => doc.lastAutoTable.finalY + 8;
  const hrs = a => fmtH(sumUniqueOperationalHours(a));

  doc.setFontSize(18); doc.text(MARCA.escalaDeVoo, 14, 15);
  doc.setFontSize(11);
  doc.text(`Data da escala: ${dt}     Emitida em: ${new Date().toLocaleString('pt-BR')}`, 14, 22);
  doc.text(`Missões pedidas: ${tot}     Atendidas: ${tot - rej}     Horas escaladas: ${hrs(out)}     Alertas: ${al.length}`, 14, 28);

  const body = [];
  // Os grupos pelo horário de início de cada voo (J, S1), como na Lista
  let inicio = -1;
  out.forEach(o => {
    if (o.a !== inicio) {
      inicio = o.a;
      body.push([{ content: `${rotuloDoInicio(o.a)}  -  ${out.filter(x => x.a === o.a).length} lançamento(s) iniciando`, colSpan: 9, styles: { fillColor: [222, 230, 238], fontStyle: 'bold' } }]);
    }
    // Status com o detalhe (o novo horário do atraso ou o motivo do cancelamento)
    // Só a categoria do motivo: o PDF sai do app (o texto livre pode ter dados pessoais)
    const status = textoDoStatus(statusDoVoo(o, S.fStatus), S.fObs && S.fObs[o.fKey], { textoLivre: false, voo: o });
    const pesoComCombustivel = o.kg ? `${pesoBr(o.kg)} kg${o.comb ? ` · abastecer ${o.comb.abastecerGal} gal` : ''}` : '-';
    body.push([`${hm(o.a)}-${hm(o.b)}`, o.s, o.mis, o.r, o.ins, HT(o), pesoComCombustivel, o.tag, status]);
  });

  doc.autoTable({ startY: 33, head: [['Horário','Aluno','Missão','Equipamento','Instrutor','Duração','Peso tripulação','Encaixe','Status']], body, styles: { fontSize: 9 }, headStyles: H });

  const grp = k => {
    const g = {};
    out.forEach(o => (g[o[k]] = g[o[k]] || []).push(o));
    return Object.entries(g).sort((a, b) => a[0].localeCompare(b[0]));
  };
  const lst = a => consolidateTimelineSlots(a).map(o => `${hm(o.a)}-${hm(o.b)} ${o.students.join(', ')} (${o.mis})`).join('; ');
  const tb = (t, head, rows) => {
    let y = Y();
    if (y > 165) { doc.addPage(); y = 15; }
    doc.setFontSize(13); doc.text(t, 14, y);
    doc.autoTable({ startY: y + 3, head: [head], body: rows, styles: { fontSize: 9 }, headStyles: H });
  };

  tb('Quadro por instrutor', ['Instrutor','Horas','Horários e alunos'], grp('ins').map(([n, a]) => [n, hrs(a), lst(a)]));
  tb('Quadro por equipamento / sala', ['Recurso','Horas','Horários e alunos'], grp('r').map(([n, a]) => [n, hrs(a), lst(a)]));
  if (al.length) tb('Alertas e pendências', ['Situação','Aluno','Detalhe'], al.map(a => [a.t === 'err' ? 'Rejeitado' : 'Aviso', a.s, a.m]));

  let y = Y();
  if (y > 185) { doc.addPage(); y = 20; }
  doc.setFontSize(10);
  doc.text('Responsável pela escala: ______________________________      Visto do Chefe de Operações: ______________________________', 14, y + 8);

  const n = doc.getNumberOfPages(), pw = doc.internal.pageSize.getWidth(), ph = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(8);
    doc.text(`${MARCA.sigla} - Escala de ${dt} - Página ${i} de ${n}`, pw - 14, ph - 6, { align: 'right' });
  }

  const ok = baixar(`escala-acpm-${dt.split('/').reverse().join('-')}.pdf`, doc.output('blob'), 'o PDF');
  if (ok) showToast('PDF emitido.', 'ok');
  return ok;
}

// O .xlsx é montado com a compressão do navegador ("deflate-raw": Safari 16.4, Chrome 103 e Firefox 113 em diante; o
// resto do app roda em navegadores mais antigos)
function navegadorMontaPlanilha() {
  try {
    new CompressionStream('deflate-raw');
    new DecompressionStream('deflate-raw');
    return true;
  } catch {
    return false;
  }
}

// A planilha no modelo do aeroclube, para o lançamento no CAVOK. A escala, os dados e a data são os do clique (copiados
// na hora): o modelo chega depois (fetch), e a data aberta ou o status de um voo podem ter mudado. Um segundo clique
// enquanto a planilha é montada não abre outra.
// A planilha abre numa aba nova (planilha.html, js/visualizador.js), onde a operadora confere e baixa. A aba abre no
// clique, antes de qualquer espera (o navegador só deixa abrir uma aba a partir do clique), e espera a planilha; as duas
// páginas conversam por postMessage, cada mensagem com o número da conversa (nonce), só entre as duas (a mesma origem e a
// aba aberta aqui). No modo compartilhado o arquivo vai para o servidor por pouco tempo (js/planilha-temporaria.js) e a
// aba o lê pelo link assinado, que serve também em outro computador (o do CAVOK); o envio só começa com a aba aberta e
// esperando. Sem o servidor, ou se o envio falhar ou não responder a tempo, os bytes vão direto para a aba (sem link, e o
// app avisa). A exportação conta (o registro do H) quando a aba mostrou a planilha; com a aba bloqueada pelo navegador
// (window.open sem aba, ou com a aba já fechada, ou fechada antes de responder), a planilha é baixada como antes
let montando = false;
const ABA_DA_PLANILHA = 'planilha.html';
const ESPERA_DA_ABA_MS = 30000, ESPERA_DA_ABERTURA_MS = 60000;
export async function planilha() {
  if (!RES) { showToast('Não há escala para exportar nesta data.'); return false; }
  if (!navegadorMontaPlanilha()) { showToast('Este navegador não monta a planilha do Excel. Atualize o navegador ou use o CSV.'); return false; }
  if (montando) return false;
  montando = true;
  try {
    // O recurso inativo no cadastro solta a coluna dele (um com voo na escala continua com a sua). As linhas de cada bloco
    // são os horários do cadastro abertos na data (os fechamentos dela)
    const estado = {
      frota: S.frota ? S.frota.filter(f => !inativoNaDataAberta(f)) : undefined, av: { ...estadoDaEscala().av }, fStatus: { ...S.fStatus }, fObs: { ...S.fObs },
      horarios: S.horarios ? structuredClone(S.horarios) : undefined, fechamentos: structuredClone(fechamentosDoEstado(S))
    };
    const nonce = crypto.randomUUID();
    let aba = null;
    try {
      aba = window.open(`${ABA_DA_PLANILHA}#espera=${nonce}`, '_blank');
    } catch {
      aba = null;
    }
    // O bloqueador que devolve a aba e a fecha na hora conta como o que não deixa abrir
    if (!aba || aba.closed) return await baixarPlanilha(RES, DATA, estado);
    return await abrirNaAba(aba, nonce, RES, DATA, estado);
  } finally {
    montando = false;
  }
}

// O modelo e a planilha montada: { bytes, foraDoModelo } ou { erro } (o texto do aviso)
async function montar(res, data, estado) {
  let modelo;
  try {
    const resposta = await fetch(MODELO, { signal: AbortSignal.timeout(20000) });
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    modelo = new Uint8Array(await resposta.arrayBuffer());
  } catch {
    return { erro: 'O modelo da planilha não carregou. Verifique a conexão e tente de novo.' };
  }
  try {
    return await montarPlanilha(modelo, res, estado, data);
  } catch (e) {
    // O modelo que chegou não é o esperado (uma página no lugar dele, um arquivo estragado ou mudado)
    console.warn(e);
    return { erro: 'Não foi possível montar a planilha: o modelo que chegou não é o esperado. Recarregue a página e tente de novo, ou use o CSV.' };
  }
}

const naoCouberam = n => (n === 1 ? '1 voo não coube' : `${n} voos não couberam`);

const foraDoModeloNoAviso = pronta => (pronta.foraDoModelo.length ? ` ${naoCouberam(pronta.foraDoModelo.length)} no modelo: estão na última linha da planilha.` : '');

// A aba bloqueada pelo navegador: a planilha é baixada, como antes da aba
async function baixarPlanilha(res, data, estado) {
  return baixarPronta(await montar(res, data, estado), data, 'O navegador bloqueou a aba nova: a planilha foi baixada.');
}
// A planilha montada vai para o navegador baixar, com o aviso de por quê
function baixarPronta(pronta, data, aviso) {
  if (pronta.erro) { showToast(pronta.erro); return false; }
  const arquivo = new Blob([pronta.bytes], { type: MIME });
  if (!baixar(nomeDaPlanilha(data), arquivo, 'a planilha')) return false;
  showToast(`${aviso}${foraDoModeloNoAviso(pronta)}`, pronta.foraDoModelo.length ? undefined : 'ok');
  return true;
}

// A conversa com a aba: as mensagens dela (só as da aba aberta aqui, da mesma origem e com o nonce) e o envio para ela
function conversaComAba(aba, nonce) {
  const recebidas = [];
  let avisar = () => {};
  const ouvir = e => {
    if (e.origin !== window.location.origin || e.source !== aba || !e.data || e.data.nonce !== nonce) return;
    recebidas.push(e.data);
    avisar();
  };
  window.addEventListener('message', ouvir);
  return {
    // A primeira mensagem de um dos tipos; { tipo: 'fechada' } se a aba fechar e { tipo: 'prazo' } se ela não vier a tempo
    esperar(tipos, ms) {
      return new Promise(resolve => {
        let relogio = null, prazo = null;
        const fim = m => { clearInterval(relogio); clearTimeout(prazo); avisar = () => {}; resolve(m); };
        const conferir = () => {
          const i = recebidas.findIndex(m => tipos.includes(m.tipo));
          if (i >= 0) fim(recebidas.splice(i, 1)[0]);
          else if (aba.closed) fim({ tipo: 'fechada' });
        };
        avisar = conferir;
        relogio = setInterval(conferir, 250);
        prazo = setTimeout(() => fim({ tipo: 'prazo' }), ms);
        conferir();
      });
    },
    enviar(mensagem, transferir = []) {
      if (!aba.closed) aba.postMessage({ ...mensagem, nonce }, window.location.origin, transferir);
    },
    encerrar() { window.removeEventListener('message', ouvir); }
  };
}

const AVISO_DA_ABA = { fechada: 'A aba da planilha foi fechada antes de mostrar o arquivo.', prazo: 'A aba da planilha não respondeu. Tente de novo.' };

async function abrirNaAba(aba, nonce, res, data, estado) {
  const conversa = conversaComAba(aba, nonce);
  try {
    const aguardando = conversa.esperar(['aguardando'], ESPERA_DA_ABA_MS);
    const pronta = await montar(res, data, estado);
    const aba1 = await aguardando;
    // A aba fechou antes de dizer que espera (um bloqueador que a fecha logo depois de abrir): a planilha é baixada
    if (aba1.tipo === 'fechada') return baixarPronta(pronta, data, 'A aba nova fechou antes de receber a planilha: ela foi baixada.');
    if (aba1.tipo !== 'aguardando') { showToast(AVISO_DA_ABA[aba1.tipo]); return false; }
    if (pronta.erro) {
      conversa.enviar({ tipo: 'erro', texto: pronta.erro });
      showToast(pronta.erro);
      return false;
    }
    // Com a aba esperando, a planilha vai para o servidor (o link da aba); sem o servidor (o modo local: null), ou se o
    // envio falhar ou não responder a tempo, os bytes vão direto para a aba, e o app avisa que ela ficou sem link
    let link = null, semLink = false;
    try {
      link = await ApiClient.publicarPlanilha(pronta.bytes, data);
    } catch (e) {
      console.warn('A planilha não foi para o servidor: a aba a recebe sem link.', e);
      semLink = true;
    }
    const nome = nomeDaPlanilha(data);
    const enviarArquivo = () => {
      const copia = pronta.bytes.slice().buffer;
      conversa.enviar({ tipo: 'arquivo', nome, bytes: copia }, [copia]);
    };
    if (link) conversa.enviar({ tipo: 'link', nome, url: link.url, expiraEm: link.expiraEm });
    else enviarArquivo();
    let resposta = await conversa.esperar(['aberta', 'falhou'], ESPERA_DA_ABERTURA_MS);
    // A aba não conseguiu ler pelo link (ou ele não respondeu a tempo): recebe o arquivo direto
    if (resposta.tipo === 'falhou' && link) {
      semLink = true;
      enviarArquivo();
      resposta = await conversa.esperar(['aberta', 'falhou'], ESPERA_DA_ABERTURA_MS);
    }
    if (resposta.tipo !== 'aberta') {
      showToast(AVISO_DA_ABA[resposta.tipo] || 'A planilha não abriu na aba nova. Tente de novo.');
      return false;
    }
    if (semLink) showToast(`Planilha aberta numa aba nova, sem link: o servidor não respondeu. "Baixar" na aba funciona.${foraDoModeloNoAviso(pronta)}`);
    else if (pronta.foraDoModelo.length) showToast(`Planilha aberta numa aba nova.${foraDoModeloNoAviso(pronta)}`);
    else showToast('Planilha aberta numa aba nova.', 'ok');
    return true;
  } finally {
    conversa.encerrar();
  }
}
