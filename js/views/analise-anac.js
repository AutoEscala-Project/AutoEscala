// "ANAC e CIV" no detalhe de um aluno: a CIV exportada do SACI (LANCAMENTO_CIV_ANAC…xls), arrastada para a área da seção
// ou escolhida no clique, e "Analisar", que chama a função anac do servidor (supabase/functions/anac) com o aluno. O
// servidor lê o CPF, o CANAC e o nascimento de Dados pessoais com a sessão de quem chama (eles nunca passam pelo navegador
// nesta consulta) e chama o POST /summary da civ-api: a situação na ANAC (CMA, licenças, habilitações, exames teóricos), a
// experiência da CIV pelo RBAC 61, a idade e a prontidão por licença. A resposta aparece embaixo, em cartões.
// Quem vê: quem vê os dados pessoais (operadores, administradores e a secretaria), só no modo compartilhado (no modo
// local não há servidor). Nada disso vai para o estado, o cadastro, o histórico, o CSV, o PDF ou o link: a CIV e a
// resposta ficam só na memória desta página, por aluno, até ela ser fechada
import { esc } from '../format.js';
import { CURSOS_HOMOLOGADOS, LICENCAS, TODAS, licencasDaResposta, licencaMostrada, cursoHomologadoDe, erroDoArquivo, textoDoErro, resultadoHtml, hora, tamanho, icone } from '../analise-anac.js';
import { ApiClient } from '../storage.js';
import { dadosDe, podeVerDadosPessoais } from './dados-pessoais.js';
import { dadosLidos } from './editor-de-dados-pessoais.js';

// O estado de cada aluno ('aluno:1000'), na memória
const ANALISES = new Map();
const chaveDa = (tipo, id) => `${tipo}:${id}`;
function analise(tipo, id) {
  const chave = chaveDa(tipo, id);
  if (!ANALISES.has(chave)) ANALISES.set(chave, { arquivo: null, erroDoArquivo: '', curso: null, licenca: null, estado: 'ocioso', resultado: null, erro: '', quando: null, nomeDaCiv: '', pedido: 0 });
  return ANALISES.get(chave);
}

// Quem a tela avisa quando uma análise muda (o desenho do detalhe). forcar: a seção é refeita mesmo com o foco nela (a
// escolha do arquivo deixa o foco no campo do arquivo)
let aoMudar = () => {};
export function aoMudarAnalise(fazer) {
  aoMudar = fazer;
}
const avisar = (opcoes = {}) => aoMudar(opcoes);

// Pode consultar: vê os dados pessoais, com o servidor (o modo compartilhado)
const podeAnalisar = () => podeVerDadosPessoais() && ApiClient.temConsultaAnac();

// ——— As ações (js/eventos/analise-anac.js) ———

// O arquivo da CIV: só os formatos do SACI, até 5 MB. O recusado não troca o escolhido antes
export function escolherArquivo(tipo, id, arquivo) {
  const a = analise(tipo, id);
  if (!arquivo) return;
  const erro = erroDoArquivo(arquivo);
  if (!erro) a.arquivo = arquivo;
  a.erroDoArquivo = erro;
  avisar({ forcar: true });
}

export function tirarArquivo(tipo, id) {
  const a = analise(tipo, id);
  a.arquivo = null;
  a.erroDoArquivo = '';
  avisar({ forcar: true });
}

export function escolherCurso(tipo, id, curso) {
  analise(tipo, id).curso = CURSOS_HOMOLOGADOS.some(([v]) => v === curso) ? curso : '';
  avisar({ forcar: true });
}

// O filtro "Licença": uma escolha (uma licença ou todas). Só muda o que a seção mostra (não consulta de novo)
export function escolherLicenca(tipo, id, licenca) {
  analise(tipo, id).licenca = licenca === TODAS || LICENCAS.some(([v]) => v === licenca) ? licenca : null;
  avisar({ forcar: true });
}

// "Analisar": a função anac com o aluno, a CIV (se houver) e o curso homologado. A resposta de um pedido que ficou para
// trás (outro "Analisar" depois) não vale
export async function analisar(tipo, id, cursoDoAluno = '') {
  const a = analise(tipo, id);
  if (a.estado === 'enviando') return;
  const pedido = ++a.pedido;
  const curso = a.curso ?? cursoHomologadoDe(cursoDoAluno);
  const arquivo = a.arquivo;
  a.estado = 'enviando';
  a.erro = '';
  avisar({ forcar: true });
  try {
    const resultado = await ApiClient.consultarAnac(tipo, id, { arquivo, curso });
    if (pedido !== a.pedido) return;
    a.resultado = resultado;
    a.quando = new Date();
    a.nomeDaCiv = arquivo ? arquivo.name : '';
    a.estado = 'pronto';
  } catch (e) {
    if (pedido !== a.pedido) return;
    a.estado = 'erro';
    a.erro = textoDoErro(e);
  }
  avisar();
}

// ——— O desenho ———

// O que o servidor vai usar: os campos de Dados pessoais que a pessoa tem. Antes da leitura dela (só o CANAC veio com a
// lista), os outros ficam em espera
function dadosUsados(tipo, id) {
  const d = dadosDe(tipo, id) || {};
  const lida = dadosLidos(tipo, id);
  const campo = (rotulo, tem) => {
    const [classe, simbolo, leitor] = tem ? ['tem', 'i-certo', 'preenchido'] : lida ? ['falta', 'i-exclamacao', 'em branco'] : ['lendo', 'i-relogio', 'lendo'];
    return `<li class="${classe}">${icone(simbolo)}${esc(rotulo)}<span class="sr"> (${leitor})</span></li>`;
  };
  const faltam = lida && (!d.cpf || !d.canac || !d.nascimento);
  return `<ul class="anac-dados" aria-label="Dados pessoais usados na consulta">${campo('CPF', Boolean(d.cpf))}${campo('CANAC', Boolean(d.canac))}${campo('Nascimento', Boolean(d.nascimento))}</ul>`
    + (faltam ? '<p class="h anac-nota">A ANAC é consultada com o CANAC e o CPF (ou o nascimento); os exames teóricos, com o CPF. Preencha o que falta em Dados pessoais.</p>' : '');
}

// A área de soltar (sem arquivo) ou o arquivo escolhido, com "Trocar" e o ✕. O campo do arquivo fica fora do detalhe
// (#anac-arquivo, em index.html): "Escolher arquivo" e "Trocar" o abrem
function arquivoHtml(prefixo, a, desligado) {
  const descricao = ` aria-describedby="${prefixo}-arquivo-erro"`;
  if (a.arquivo) {
    return `<div class="anac-arquivo" id="${prefixo}-escolhido">${icone('i-lista')}<span class="anac-arquivo-nome">${esc(a.arquivo.name)}</span>`
      + `<span class="anac-arquivo-tamanho">${tamanho(a.arquivo.size)}</span>`
      + `<button type="button" class="btn quiet anac-trocar" id="${prefixo}-trocar" data-anac-escolher aria-label="Trocar a CIV (ou arraste outra para a seção)"${descricao}${desligado}>Trocar</button>`
      + `<button type="button" class="x anac-tirar" id="${prefixo}-tirar" data-anac-tirar aria-label="Tirar a CIV ${esc(a.arquivo.name)}"${desligado}>✕</button></div>`;
  }
  return `<div class="anac-soltar" id="${prefixo}-soltar" data-anac-soltar>${icone('i-mais', 'anac-soltar-icone')}`
    + '<span class="anac-soltar-titulo">Arraste a CIV do aluno aqui</span>'
    + `<span class="anac-soltar-dica" id="${prefixo}-arquivo-dica">LANCAMENTO_CIV_ANAC… (o .xls exportado do SACI) · até 5 MB</span>`
    + `<button type="button" class="btn sec anac-escolher" id="${prefixo}-escolher" data-anac-escolher aria-describedby="${prefixo}-arquivo-dica ${prefixo}-arquivo-erro"${desligado}>Escolher arquivo</button></div>`;
}

// A seção do detalhe (lista: o id da lista, que dá os ids; siglaDoCurso: o curso do aluno no app), ou null para quem não
// consulta
export function secaoDaAnaliseAnac(lista, tipo, id, siglaDoCurso = '') {
  if (!podeAnalisar()) return null;
  const a = analise(tipo, id);
  const prefixo = `det-${lista}-anac`;
  const enviando = a.estado === 'enviando';
  const desligado = enviando ? ' disabled' : '';
  const curso = a.curso ?? cursoHomologadoDe(siglaDoCurso);
  const opcoes = CURSOS_HOMOLOGADOS.map(([v, r]) => `<option value="${v}"${v === curso ? ' selected' : ''}>${esc(r)}</option>`).join('');
  // A licença do filtro: as da resposta (antes dela, todas); a escolhida, ou a do curso homologado
  const daResposta = a.resultado ? licencasDaResposta(a.resultado) : [];
  const licencas = daResposta.length ? daResposta.map(v => LICENCAS.find(([id]) => id === v) || [v, v]) : LICENCAS;
  const licenca = licencaMostrada(a.licenca, curso, licencas.map(([v]) => v));
  const opcoesDaLicenca = `<option value="${TODAS}"${licenca === TODAS ? ' selected' : ''}>Todas as licenças</option>` + licencas.map(([v, nome]) => `<option value="${esc(v)}"${v === licenca ? ' selected' : ''}>${esc(v === nome ? v : `${v} · ${nome}`)}</option>`).join('');
  const estado = enviando ? `<span class="anac-girando" aria-hidden="true"></span>Consultando a ANAC${a.arquivo ? ' e lendo a CIV' : ''}… pode levar até meio minuto.`
    : a.estado === 'erro' ? esc(a.erro) : '';
  // O botão "Analisar" fica com o foco durante a consulta (aria-disabled, não disabled: o segundo clique não faz nada)
  const html = `<form class="anac-form" data-anac="${tipo}:${id}" novalidate aria-busy="${enviando}">`
    + '<p class="h">Consulta a ANAC (CMA, licenças, habilitações e exames teóricos) com os dados pessoais do aluno e confere a experiência da CIV pelo RBAC 61. A CIV e o resultado não são gravados.</p>'
    + dadosUsados(tipo, id)
    + arquivoHtml(prefixo, a, desligado)
    + `<small class="erro-campo anac-erro-arquivo" id="${prefixo}-arquivo-erro" role="alert">${esc(a.erroDoArquivo)}</small>`
    + `<div class="anac-acoes"><div class="anac-filtros"><label class="anac-curso" for="${prefixo}-curso"><span>Curso homologado <button type="button" class="dica-btn" data-dica="curso-homologado" aria-label="O que é o curso homologado?" aria-expanded="false"></button></span>`
    + `<select class="anac-campo" id="${prefixo}-curso" data-anac-curso${desligado}>${opcoes}</select></label>`
    + `<label class="anac-curso anac-licenca" for="${prefixo}-licenca"><span>Licença</span>`
    + `<select class="anac-campo" id="${prefixo}-licenca" data-anac-licenca${desligado}>${opcoesDaLicenca}</select></label></div>`
    + `<button type="submit" class="btn" id="${prefixo}-analisar"${enviando ? ' aria-disabled="true"' : ''}>${enviando ? 'Analisando…' : 'Analisar'}</button></div>`
    + `<p class="anac-estado${a.estado === 'erro' ? ' erro' : ''}" id="${prefixo}-estado" role="status">${estado}</p>`
    + (a.resultado ? resultadoHtml(a.resultado, { alvo: curso, quando: a.quando, nomeDaCiv: a.nomeDaCiv, licenca }) : '')
    + '</form>';
  const resumo = a.estado === 'pronto' && a.resultado ? `· às ${hora(a.quando)}` : '';
  return { id: 'anac', titulo: 'ANAC e CIV', icone: 'i-aviao', escopo: 'consulta à ANAC', resumo, campos: [], html };
}
