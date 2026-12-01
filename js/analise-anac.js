// A análise da CIV e a consulta à ANAC de um aluno (a seção "ANAC e CIV": js/views/analise-anac.js), sem DOM e sem o estado
// do app: o arquivo aceito, o curso homologado de partida, o texto das recusas e o HTML da resposta da civ-api (o POST
// /summary, que a função anac do servidor devolve). Todo texto que vem da resposta passa por esc
import { esc } from './format.js';

// O mesmo limite da função e da civ-api
export const TAMANHO_MAXIMO_DA_CIV = 5 * 1024 * 1024;
// O SACI exporta a CIV como .xls (uma tabela HTML: LANCAMENTO_CIV_ANAC_<NOME>.xlt.xls)
const EXTENSOES = ['.xls', '.xlt', '.htm', '.html'];
// O curso homologado (CIAC) que reduz as horas exigidas (RBAC 61: PP 35 h em vez de 40; PC 150 h em vez de 200), pela
// sigla do curso do aluno no app
const CURSO_DA_SIGLA = { PP: 'PPA', PC: 'PCA' };
export const CURSOS_HOMOLOGADOS = [['', 'Nenhum (horas fora de curso)'], ['PPA', 'PP · Piloto privado'], ['PCA', 'PC · Piloto comercial']];
const NOMES = { PPA: 'Piloto privado', PCA: 'Piloto comercial', PLA: 'Piloto de linha aérea', IFRA: 'Voo por instrumentos', MLTE: 'Multimotor terrestre' };
// As licenças do filtro "Licença" (uma escolha por vez): a sigla e o nome; TODAS mostra um cartão por licença
export const LICENCAS = Object.entries(NOMES);
export const TODAS = 'todas';
const ITENS = { experiencia: 'Experiência na CIV', idade: 'Idade', licencaPrevia: 'Licença anterior', exameTeorico: 'Exame teórico', cma: 'CMA' };
const CLASSES = { Primeira: '1ª classe', Segunda: '2ª classe', Terceira: '3ª classe', Quarta: '4ª classe' };

// O curso homologado de partida: o do curso do aluno (PP, PC), ou nenhum
export const cursoHomologadoDe = siglaDoCurso => CURSO_DA_SIGLA[siglaDoCurso] || '';

// As licenças da prontidão de uma resposta (as siglas, na ordem dela)
export const licencasDaResposta = r => (Array.isArray(r && r.prontidao) ? r.prontidao : []).map(x => x && x.id).filter(Boolean);

// A licença que o filtro mostra: a escolhida (ou TODAS), se a resposta tem; senão a do curso homologado (alvo); senão a
// primeira
export function licencaMostrada(escolhida, alvo, disponiveis) {
  if (escolhida === TODAS) return TODAS;
  const lista = disponiveis && disponiveis.length ? disponiveis : LICENCAS.map(([id]) => id);
  return [escolhida, alvo].find(id => id && lista.includes(id)) || lista[0] || '';
}

// O arquivo da CIV: só os formatos do SACI, até 5 MB. Devolve o motivo da recusa, ou '' (aceito)
export function erroDoArquivo(arquivo) {
  const nome = String((arquivo && arquivo.name) || '').toLowerCase();
  if (!EXTENSOES.some(e => nome.endsWith(e))) return 'Use a CIV exportada do SACI (o arquivo LANCAMENTO_CIV_ANAC…, .xls).';
  if (!arquivo.size) return 'O arquivo está vazio.';
  if (arquivo.size > TAMANHO_MAXIMO_DA_CIV) return 'A CIV passa de 5 MB.';
  return '';
}

// O texto da recusa: o da função quando ela diz (sem sessão, perfil sem acesso, sem dados, sem os segredos), senão pelo status
export function textoDoErro(e) {
  const status = e && Number(e.status);
  if (e && e.code === 'local') return 'A consulta à ANAC precisa do app publicado, com login.';
  if (e && e.code === 'tempo') return 'A consulta demorou demais (a ANAC pode estar lenta). Tente de novo em instantes.';
  if (e && e.texto) return String(e.texto);
  if (status === 404) return 'A consulta à ANAC ainda não foi publicada no servidor.';
  if (status === 401) return 'A sessão expirou: entre de novo no app.';
  if (status === 403) return 'A sua conta não consulta a ANAC.';
  if (status >= 500) return 'A consulta à ANAC está indisponível agora. Tente de novo em instantes.';
  return 'Não foi possível consultar a ANAC. Verifique a conexão e tente de novo.';
}

const dataBr = iso => (/^\d{4}-\d{2}-\d{2}/.test(iso || '') ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const mesBr = iso => (/^\d{4}-\d{2}/.test(iso || '') ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
export const hora = d => (d instanceof Date ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');
export const tamanho = bytes => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);
export const icone = (nome, classe = '') => `<svg class="ico${classe ? ` ${classe}` : ''}" aria-hidden="true"><use href="#${nome}"/></svg>`;
const tag = (texto, tipo = '') => `<span class="tag${tipo ? ` ${tipo}` : ''}">${esc(texto)}</span>`;
const comoLista = itens => (Array.isArray(itens) ? itens : []);
// A seção que falhou na civ-api (ok: false): o motivo dela, discreto
const falhou = s => !s || s.ok === false;
const motivo = s => `<p class="h anac-falha">${esc((s && s.erro) || 'Sem dados.')}</p>`;

// Um cartão de prontidão: a licença, a situação, a experiência da CIV (a barra) e os itens
function cartaoHtml(p, licencaDaCiv, alvo) {
  const situacao = p.pronta === true ? ['Pronta para pedir', 'grp', 'pronta']
    : p.jaPossui === true ? ['Já possui', '', 'possui']
      : p.pronta === false ? ['Pendente', 'fb', 'pendente'] : ['Sem dados para conferir', '', 'incerta'];
  const progresso = licencaDaCiv && Number.isFinite(licencaDaCiv.progresso) ? Math.max(0, Math.min(100, Math.round(licencaDaCiv.progresso * 100))) : null;
  const barra = progresso === null ? ''
    : `<div class="anac-progresso"><div class="anac-barra" role="progressbar" aria-label="Experiência de ${esc(p.id)} na CIV" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progresso}"><span style="width:${progresso}%"></span></div><small>${progresso}% da experiência</small></div>`;
  const item = i => {
    const partes = String(i.detalhe || '').split(/;\s+/).filter(Boolean);
    const texto = i.item === 'experiencia' && partes.length > 1
      ? `<ul class="anac-faltas">${partes.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ` <span class="anac-item-detalhe">${esc(i.detalhe || '')}</span>`;
    const simbolo = i.situacao === 'ok' ? 'i-certo' : i.situacao === 'pendente' ? 'i-exclamacao' : 'i-relogio';
    const rotulo = i.situacao === 'ok' ? 'cumprido' : i.situacao === 'pendente' ? 'pendente' : 'sem dados';
    return `<li class="anac-item ${esc(i.situacao)}">${icone(simbolo)}<div><strong>${esc(ITENS[i.item] || i.item)}</strong><span class="sr"> (${rotulo})</span>${i.base && i.base !== 'CIV' ? ` <small class="anac-base">${esc(i.base)}</small>` : ''}${texto}</div></li>`;
  };
  const cheque = p.vooDeCheque && p.vooDeCheque.encontrado
    ? `<p class="anac-cheque">${icone('i-decolagem')}Voo de cheque na CIV em ${esc(dataBr(p.vooDeCheque.data))}${p.vooDeCheque.resultado ? ` · ${esc(p.vooDeCheque.resultado.toLowerCase())}` : ''}</p>` : '';
  return `<article class="anac-cartao ${situacao[2]}${alvo ? ' alvo' : ''}" aria-labelledby="anac-cartao-${esc(p.id)}">`
    + `<header><h6 id="anac-cartao-${esc(p.id)}"><span class="anac-sigla">${esc(p.id)}</span> ${esc(NOMES[p.id] || (licencaDaCiv && licencaDaCiv.nome) || '')}</h6>${tag(situacao[0], situacao[1])}${alvo ? '<small class="anac-alvo">o curso do aluno</small>' : ''}</header>`
    + barra + `<ul class="anac-itens">${comoLista(p.itens).map(item).join('')}</ul>${cheque}</article>`;
}

// A classe do CMA como a ANAC escreve, às vezes com a categoria junto ("Segunda - Piloto Privado com Habilitacao IFR"):
// "2ª classe · Piloto Privado com Habilitacao IFR"
function classeDoCma(classe) {
  const [palavra, ...resto] = String(classe || '').split(/\s+-\s+/);
  const nome = CLASSES[palavra.trim()];
  return nome ? [nome, ...resto].join(' · ') : String(classe || '');
}

// O CMA: a classe, a validade e quantos dias faltam (vencido em vermelho; até 30 dias, em amarelo)
function cmaHtml(s) {
  if (falhou(s)) return motivo(s);
  const c = s.cma;
  if (!c) return '<p class="h">Nenhum CMA na ANAC.</p>';
  const dias = Number(c.diasRestantes);
  const situacao = c.vencido ? tag('Vencido', 'er') : Number.isFinite(dias) && dias <= 30 ? tag(`Vence em ${dias} dia${dias === 1 ? '' : 's'}`, 'fb') : tag('Válido', 'grp');
  return `<p class="anac-destaque"><strong>${esc(classeDoCma(c.classe) || 'CMA')}</strong> ${situacao}</p>`
    + `<p>Válido até <strong>${esc(dataBr(c.validade))}</strong>${Number.isFinite(dias) && !c.vencido ? ` · faltam ${dias} dias` : ''}</p>`
    + (c.observacoes ? `<p class="h">${esc(c.observacoes)}</p>` : '');
}

// As licenças e as habilitações que a ANAC lista
function licencasHtml(s) {
  if (falhou(s)) return motivo(s);
  const licencas = comoLista(s.licencas).map(l => `<li><span class="anac-sigla">${esc(l.sigla || '—')}</span> ${esc(l.licenca || '')}${l.expedicao ? ` <small>desde ${esc(dataBr(l.expedicao))}</small>` : ''}${l.situacao ? ` ${tag(l.situacao)}` : ''}</li>`);
  const habilitacoes = comoLista(s.habilitacoes).map(h => {
    const dias = Number(h.diasRestantes);
    const situacao = h.vencido ? (h.emTolerancia ? tag('Em tolerância (61.33)', 'fb') : tag('Vencida', 'er'))
      : Number.isFinite(dias) && dias <= 60 ? tag(`Vence em ${dias} dias`, 'fb') : tag('Válida', 'grp');
    return `<li><span class="anac-sigla">${esc(h.tipo || '—')}</span> até ${esc(dataBr(h.validade))} ${situacao}</li>`;
  });
  return (licencas.length ? `<ul class="anac-linhas">${licencas.join('')}</ul>` : '<p class="h">Nenhuma licença na ANAC.</p>')
    + (habilitacoes.length ? `<p class="anac-sub">Habilitações</p><ul class="anac-linhas">${habilitacoes.join('')}</ul>` : '');
}

// Os exames teóricos: o CCT, o mês, o resultado e as matérias
function examesHtml(s) {
  if (falhou(s)) return motivo(s);
  const exames = comoLista(s.exames);
  if (!exames.length) return '<p class="h">Nenhum exame teórico na ANAC.</p>';
  return `<ul class="anac-linhas">${exames.map(e => `<li class="anac-exame"><span class="anac-sigla">${esc(e.cct || '—')}</span>`
    + `${e.mes ? ` <small>${esc(mesBr(e.mes))}</small>` : ''} ${e.aprovado ? tag('Aprovado', 'grp') : tag(e.resultadoFinalTexto || e.resultadoFinal || 'Não aprovado', 'er')}`
    + `<span class="anac-materias">${comoLista(e.materias).map(m => `<span class="anac-materia${m.aprovado ? '' : ' rep'}" title="${esc(m.nome || m.sigla)}: ${esc(m.resultado || '')}">${esc(m.sigla)}</span>`).join('')}</span></li>`).join('')}</ul>`;
}

// A CIV: o resumo, os voos de cheque, os cursos CIAC citados e os avisos da leitura
function civHtml(s, nomeDaCiv) {
  if (!nomeDaCiv) return '<p class="h">Sem a CIV: só a situação na ANAC. Arraste a CIV para ver a experiência pelo RBAC 61.</p>';
  if (falhou(s)) return motivo(s);
  const cheques = comoLista(s.voosDeCheque).map(v => `<li>${esc(dataBr(v.data))} · ${esc([v.habilitacao, v.matricula, v.simulador ? 'simulador' : '', comoLista(v.alvos).join(', ')].filter(Boolean).join(' · '))}${v.resultado ? ` ${tag(v.resultado.toLowerCase(), v.resultado === 'APROVADO' ? 'grp' : 'er')}` : ''}</li>`);
  return `<p>${esc(s.resumo || '')}</p>`
    + (comoLista(s.elegivelPara).length ? `<p class="anac-tags">${comoLista(s.elegivelPara).map(l => tag(l, 'grp')).join(' ')}</p>` : '')
    + `<p class="anac-sub">Voos de cheque</p>${cheques.length ? `<ul class="anac-linhas">${cheques.join('')}</ul>` : '<p class="h">Nenhum na CIV (normal antes do cheque).</p>'}`
    + (comoLista(s.cursosCiacNaCiv).length ? `<p class="h">Curso CIAC citado na CIV: ${esc(s.cursosCiacNaCiv.join(', '))}.</p>` : '')
    + (comoLista(s.avisos).length ? `<ul class="anac-linhas h">${s.avisos.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
}

const painel = (titulo, simbolo, corpo, classe = '') => `<section class="anac-painel${classe ? ` ${classe}` : ''}"><h6>${icone(simbolo)}${esc(titulo)}</h6>${corpo}</section>`;

// A resposta inteira: quem é, os avisos, a prontidão por licença e os quatro painéis. licenca: só o cartão dela (o filtro
// "Licença" da seção); sem ela ou com TODAS, um cartão por licença
export function resultadoHtml(r, { alvo = '', quando = null, nomeDaCiv = '', licenca } = {}) {
  if (!r || typeof r !== 'object') return '';
  const p = r.pessoa || {};
  const requisitos = r.requisitos && r.requisitos.ok !== false ? r.requisitos : null;
  const daCiv = id => (requisitos ? comoLista(requisitos.licencas).find(l => l.id === id) : null);
  const prontidao = comoLista(r.prontidao).filter(x => licenca === undefined || licenca === TODAS || (x && x.id === licenca)).sort((x, y) => (y.id === alvo) - (x.id === alvo));
  const pessoa = [p.idade !== null && p.idade !== undefined ? `${p.idade} anos` : '',
    p.dataNascimento ? `nascimento ${dataBr(p.dataNascimento)}${p.fonteDataNascimento === 'ANAC' ? ' (ANAC)' : ''}` : ''].filter(Boolean).join(' · ');
  const consulta = [quando ? `Consultado às ${hora(quando)}` : '', nomeDaCiv ? `CIV ${nomeDaCiv}` : 'sem a CIV'].filter(Boolean).join(' · ');
  const avisos = comoLista(r.avisos);
  return '<div class="anac-resultado">'
    + `<div class="anac-pessoa"><p class="anac-nome-anac">${esc(p.nome || 'Nome não encontrado na ANAC')}</p>${pessoa ? `<p class="anac-pessoa-dados">${esc(pessoa)}</p>` : ''}<p class="h">${esc(consulta)}</p></div>`
    + (avisos.length ? `<ul class="anac-avisos" role="note">${avisos.map(t => `<li>${icone('i-aviso')}${esc(t)}</li>`).join('')}</ul>` : '')
    + (prontidao.length ? `<h5 class="anac-titulo">Prontidão por licença</h5><div class="anac-cartoes">${prontidao.map(x => cartaoHtml(x, daCiv(x.id), x.id === alvo)).join('')}</div>` : '')
    + '<h5 class="anac-titulo">Situação na ANAC e na CIV</h5><div class="anac-paineis">'
    + painel('CMA', 'i-certo', cmaHtml(r.cma))
    + painel('Licenças e habilitações', 'i-conta', licencasHtml(r.licencas))
    + painel('Exames teóricos', 'i-manual', examesHtml(r.exames))
    + painel('Experiência na CIV', 'i-aviao', civHtml(r.requisitos, nomeDaCiv))
    + '</div></div>';
}

