// O dinheiro da Análise (o issue #116, com a funcionalidade 'valores': js/funcionalidades.js): o custo das horas escaladas
// de um mês (por recurso, categoria e INVA, a cobertura e o que fica fora) e o painel "Valores por hora", em que o
// Administrador digita, corrige e encerra o custo por hora de cada recurso e o valor por hora do INVA por atividade (o
// padrão da escola e o próprio de um INVA). Só o custo, por enquanto: a receita e a margem ficam para depois (js/valor.js).
// As contas são as de js/valor.js; a leitura e a gravação, as do
// ApiClient (le_valores e salvar_valores no servidor). Desligada a funcionalidade, nada daqui aparece nem chama o servidor:
// o bloco #valores sai da página (data-funcionalidade) e quem chama confere podeVerValores antes.
// Quem vê o dinheiro: o Administrador e o Gestor; quem digita: só o Administrador (o servidor confere de novo). O Operador e
// a Secretaria nunca: nem o bloco, nem a chamada. No modo local (sem login), quem usa é o Administrador, como em tudo o
// mais ali
import { GROUND_REG } from '../config.js';
import { hojeEmSaoPaulo } from '../agenda.js';
import { CATEGORIAS, nomeDoRecurso } from '../categorias.js';
import { $, showToast } from '../dom.js';
import { dataIsoValida, esc, fimDoMes } from '../format.js';
import { ligada } from '../funcionalidades.js';
import { gravaValores, veValores } from '../perfis.js';
import { S, isGestor } from '../state.js';
import { ApiClient } from '../storage.js';
import { ATIVIDADES, INVA_PADRAO, analiseDoValor, centavosDoTexto, custoPorHoraDe, horasDoValor, linhaVigente, porcentagem, reais, recusaDosValores } from '../valor.js';

export const podeVerValores = () => ligada('valores') && (ApiClient.perfil ? veValores(ApiClient.perfil) : !isGestor());
const podeGravarValores = () => podeVerValores() && !ApiClient.readOnly && (ApiClient.perfil ? gravaValores(ApiClient.perfil) : true);

const ROTULO_DA_ATIVIDADE = { voo: 'voo', simulador: 'simulador', ground: 'Ground' };
const dataBR = iso => iso.split('-').reverse().join('/');

// O que foi lido do servidor (null: ainda não), o que está sendo digitado (por alvo: { reais, valeDe, encerrar }), os
// valores próprios de INVA acrescentados agora (ainda sem linha na tabela) e as escolhas do painel
const estado = { tabela: null, rascunho: new Map(), acrescentados: [], anteriores: false, salvando: false, invalidos: new Set() };
// O mês da conta ('AAAA-MM'; null: o de hoje) e os dias dele lidos ({ mes, dias }; null: ainda não)
const periodo = { mes: null, lido: null, pedido: 0 };

const chaveDoAlvo = ({ tipo, alvo, atividade }) => `${tipo}|${alvo}|${atividade || ''}`;
const nomeDoInva = alvo => {
  const x = S.ins.find(i => String(i.id) === alvo);
  return x ? x.nm : `INVA nº ${alvo}`;
};

// As linhas do painel: os recursos da frota e a Sala Ground (e os que já saíram da frota e têm valor), o padrão da escola
// nas três atividades e os valores próprios de INVA (os gravados e os acrescentados agora), pelo nome
function alvosDoPainel() {
  const tabela = estado.tabela || [];
  const recursos = [...(S.frota || []).map(f => ({ reg: f.reg, detalhe: f.tipo })), { reg: GROUND_REG, detalhe: '' }];
  for (const reg of new Set(tabela.filter(v => v.tipo === 'recurso').map(v => v.alvo))) {
    if (!recursos.some(r => r.reg === reg)) recursos.push({ reg, detalhe: 'fora da frota' });
  }
  const alvos = recursos.map(r => ({ tipo: 'recurso', alvo: r.reg, atividade: null, rotulo: nomeDoRecurso(r.reg), detalhe: r.detalhe }));
  for (const atividade of ATIVIDADES) alvos.push({ tipo: 'inva', alvo: INVA_PADRAO, atividade, rotulo: 'Padrão da escola', detalhe: ROTULO_DA_ATIVIDADE[atividade] });
  const proprios = new Map();
  for (const v of [...tabela.filter(x => x.tipo === 'inva' && x.alvo !== INVA_PADRAO), ...estado.acrescentados]) proprios.set(chaveDoAlvo(v), { tipo: 'inva', alvo: v.alvo, atividade: v.atividade });
  const ordem = [...proprios.values()].sort((a, b) => nomeDoInva(a.alvo).localeCompare(nomeDoInva(b.alvo)) || ATIVIDADES.indexOf(a.atividade) - ATIVIDADES.indexOf(b.atividade));
  for (const v of ordem) alvos.push({ ...v, rotulo: nomeDoInva(v.alvo), detalhe: ROTULO_DA_ATIVIDADE[v.atividade] });
  return alvos;
}

// O valor de hoje (São Paulo) de um alvo, e o próximo já gravado para uma data adiante
function valorDeHoje(alvo, hoje) {
  const tabela = estado.tabela || [];
  const atual = linhaVigente(tabela, alvo, hoje);
  const proximo = tabela.filter(v => chaveDoAlvo(v) === chaveDoAlvo(alvo) && v.vale_de > hoje).sort((a, b) => (a.vale_de < b.vale_de ? -1 : 1))[0];
  let texto;
  if (!atual) texto = alvo.alvo === INVA_PADRAO || alvo.tipo === 'recurso' ? '<span class="tag fb">falta</span>' : '<span class="tag">vale o padrão</span>';
  else if (atual.centavos === null) texto = `<span class="tag">encerrado em ${dataBR(atual.vale_de)}</span>`;
  else texto = `<b>${reais(atual.centavos)}</b> <small>desde ${dataBR(atual.vale_de)}</small>`;
  const depois = proximo ? ` <small>· ${proximo.centavos === null ? 'encerra' : reais(proximo.centavos)} a partir de ${dataBR(proximo.vale_de)}</small>` : '';
  return { texto: texto + depois, temValor: Boolean(atual && atual.centavos !== null) };
}

function linhaDoPainel(alvo, i, hoje) {
  const chave = chaveDoAlvo(alvo);
  const r = estado.rascunho.get(chave) || { reais: '', valeDe: hoje, encerrar: false };
  const { texto, temValor } = valorDeHoje(alvo, hoje);
  const quem = `${alvo.rotulo}${alvo.detalhe ? `, ${alvo.detalhe}` : ''}`;
  const invalido = campo => (estado.invalidos.has(`${chave}|${campo}`) ? ' aria-invalid="true"' : '');
  const desligado = estado.salvando ? ' disabled' : '';
  return `<tr data-valor="${esc(chave)}">
    <th scope="row">${esc(alvo.rotulo)}${alvo.detalhe ? ` <small>${esc(alvo.detalhe)}</small>` : ''}</th>
    <td data-r="Valor"><span>${alvo.tipo === 'recurso' ? 'Recurso' : 'INVA'}</span></td>
    <td data-r="Hoje"><span>${texto}</span></td>
    <td data-r="R$ por hora"><input type="text" inputmode="decimal" autocomplete="off" class="valor-campo" id="valor-${i}-reais" data-campo="reais" value="${esc(r.reais)}" placeholder="${temValor ? 'novo valor' : '0,00'}" aria-label="R$ por hora: ${esc(quem)}"${invalido('reais')}${r.encerrar ? ' disabled' : desligado}></td>
    <td data-r="Vale de"><input type="date" class="valor-campo" id="valor-${i}-vale" data-campo="valeDe" value="${esc(r.valeDe)}" aria-label="Vale de: ${esc(quem)}"${invalido('valeDe')}${desligado}></td>
    <td data-r="Encerrar">${temValor ? `<input type="checkbox" id="valor-${i}-encerrar" data-campo="encerrar"${r.encerrar ? ' checked' : ''} aria-label="Encerrar o valor: ${esc(quem)}"${desligado}>` : ''}</td>
  </tr>`;
}

// Os valores gravados, do mais novo ao mais velho (o próprio registro é a auditoria)
function anteriores() {
  const linhas = [...(estado.tabela || [])].reverse().map(v => {
    const quem = v.tipo === 'recurso' ? nomeDoRecurso(v.alvo) : v.alvo === INVA_PADRAO ? 'Padrão da escola' : nomeDoInva(v.alvo);
    return `<tr>
      <th scope="row">${esc(quem)}${v.atividade ? ` <small>${esc(ROTULO_DA_ATIVIDADE[v.atividade] || v.atividade)}</small>` : ''}</th>
      <td data-r="Valor"><span>${v.tipo === 'recurso' ? 'Recurso' : v.tipo === 'inva' ? 'INVA' : esc(v.tipo)}</span></td>
      <td data-r="R$ por hora"><span>${v.centavos === null ? '<span class="tag">encerra</span>' : reais(v.centavos)}</span></td>
      <td data-r="Vale de"><span>${dataBR(v.vale_de)}</span></td>
      <td data-r="Gravado"><span>${esc(new Date(v.registrado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }))}${v.registrado_por ? ` <small>${esc(v.registrado_por)}</small>` : ''}</span></td>
    </tr>`;
  }).join('');
  return `<h4 id="valores-anteriores-titulo">Valores gravados, do mais novo ao mais antigo</h4>
    <div class="tw"><table class="valor-tabela" aria-labelledby="valores-anteriores-titulo">
      <thead><tr><th scope="col">Quem ou o quê</th><th scope="col">Valor</th><th scope="col">R$ por hora</th><th scope="col">Vale de</th><th scope="col">Gravado</th></tr></thead>
      <tbody>${linhas || '<tr><td colspan="5">Nenhum valor gravado.</td></tr>'}</tbody>
    </table></div>`;
}

// O painel "Valores por hora" (só para quem grava)
function rPainelDeValores() {
  const painel = $('#valores-painel');
  if (!painel) return;
  painel.hidden = !podeGravarValores() || estado.tabela === null;
  if (painel.hidden) { painel.innerHTML = ''; return; }
  const hoje = hojeEmSaoPaulo();
  const alvos = alvosDoPainel();
  const invas = S.ins.filter(x => x.id).sort((a, b) => a.nm.localeCompare(b.nm));
  painel.innerHTML = `
    <h3 id="valores-titulo">Valores por hora <span class="tag">só Administrador</span></h3>
    <p class="nota">Um valor novo vale da data em diante; o passado não muda. Para corrigir, digite o valor certo com a mesma data. Campo vazio: fica como está. Encerrar: daquela data em diante, sem valor. Os valores não vão para o Histórico.</p>
    <div class="tw"><table class="valor-tabela valor-digitar" aria-labelledby="valores-titulo">
      <thead><tr><th scope="col">Quem ou o quê</th><th scope="col">Valor</th><th scope="col">Hoje</th><th scope="col">R$ por hora</th><th scope="col">Vale de</th><th scope="col">Encerrar</th></tr></thead>
      <tbody>${alvos.map((a, i) => linhaDoPainel(a, i, hoje)).join('')}</tbody>
    </table></div>
    <div class="bar valor-proprio">
      <label class="flt-rotulo"><span>INVA</span> <select id="valores-inva" class="flt-ctrl">${invas.map(x => `<option value="${x.id}">${esc(x.nm)}</option>`).join('')}</select></label>
      <label class="flt-rotulo"><span>Atividade</span> <select id="valores-atividade" class="flt-ctrl">${ATIVIDADES.map(a => `<option value="${a}">${ROTULO_DA_ATIVIDADE[a]}</option>`).join('')}</select></label>
      <button class="btn sec" type="button" id="valores-acrescentar"${invas.length && !estado.salvando ? '' : ' disabled'}>Acrescentar um valor próprio</button>
    </div>
    <div class="bar">
      <button class="btn pri" type="button" id="valores-salvar"${estado.salvando ? ' disabled' : ''}>${estado.salvando ? 'Salvando…' : 'Salvar valores'}</button>
      <button class="btn sec" type="button" id="valores-ver-anteriores" aria-expanded="${estado.anteriores}" aria-controls="valores-anteriores">${estado.anteriores ? 'Esconder os valores anteriores' : 'Ver valores anteriores'}</button>
    </div>
    <div id="valores-anteriores"${estado.anteriores ? '' : ' hidden'}>${estado.anteriores ? anteriores() : ''}</div>`;
}

const avisar = texto => { const s = $('#valores-status'); if (s) s.textContent = texto; };

// O que é digitado numa linha (o campo e o valor), guardado até salvar
export function digitarValor(chave, campo, valor) {
  const r = estado.rascunho.get(chave) || { reais: '', valeDe: hojeEmSaoPaulo(), encerrar: false };
  estado.rascunho.set(chave, { ...r, [campo]: valor });
  estado.invalidos.delete(`${chave}|${campo}`);
}

// Um valor próprio de um INVA numa atividade: a linha aparece (vazia) e o campo dela recebe o foco
export function acrescentarValorProprio(insId, atividade) {
  const alvo = { tipo: 'inva', alvo: String(insId), atividade };
  if (!ATIVIDADES.includes(atividade) || !/^[1-9][0-9]*$/.test(alvo.alvo)) return;
  if (!alvosDoPainel().some(a => chaveDoAlvo(a) === chaveDoAlvo(alvo))) estado.acrescentados.push(alvo);
  rPainelDeValores();
  const linha = document.querySelector(`#valores-painel tr[data-valor="${CSS.escape(chaveDoAlvo(alvo))}"] input[data-campo="reais"]`);
  if (linha) linha.focus();
}

export function alternarAnteriores() {
  estado.anteriores = !estado.anteriores;
  rPainelDeValores();
  const botao = $('#valores-ver-anteriores');
  if (botao) botao.focus();
}

// Lê os valores do servidor (só de quem os vê: senão, nenhuma chamada) e desenha
export async function carregarValores() {
  if (!podeVerValores()) return;
  const pedido = ++periodo.pedido;
  const mes = mesDaConta();
  try {
    const [tabela, dias] = await Promise.all([ApiClient.lerValores(), ApiClient.diasDoPeriodo(`${mes}-01`, fimDoMes(`${mes}-01`))]);
    if (pedido !== periodo.pedido) return;
    estado.tabela = tabela;
    periodo.lido = { mes, dias };
  } catch {
    if (pedido !== periodo.pedido) return;
    avisar('Não deu para ler os valores por hora agora. Abra a Análise de novo para tentar outra vez.');
  }
  rValores();
}

// O mês da conta: o escolhido, ou o de hoje (São Paulo). Nunca depois do de hoje (o futuro não entra na conta)
const mesDeHoje = () => hojeEmSaoPaulo().slice(0, 7);
const mesDaConta = () => periodo.mes || mesDeHoje();
const mesPorExtenso = mes => new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7) - 1, 15)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const outroMes = (mes, passo) => {
  const d = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7) - 1 + passo, 15));
  return d.toISOString().slice(0, 7);
};

// O mês anterior (-1) ou o seguinte (1): os dias dele são lidos, e o foco volta ao botão
export async function mudarMesDaConta(passo, idDoBotao) {
  const novo = outroMes(mesDaConta(), passo);
  if (novo > mesDeHoje()) return;
  periodo.mes = novo;
  await carregarValores();
  avisar(`Custo de ${mesPorExtenso(novo)}.`);
  const botao = document.getElementById(idDoBotao);
  if (botao) botao.focus();
}

// O nome de cada INVA na tabela: o do cadastro (pelo id), senão o da escala; dois com o mesmo nome levam o número
function nomesDosInvas(grupos) {
  const nome = g => (S.ins.find(i => i.id === g.insId) || {}).nm || g.nome || `INVA nº ${g.insId}`;
  const contagem = new Map();
  grupos.forEach(g => contagem.set(nome(g), (contagem.get(nome(g)) || 0) + 1));
  return new Map(grupos.map(g => [g.insId, contagem.get(nome(g)) > 1 ? `${nome(g)} (nº ${g.insId})` : nome(g)]));
}
const SEM_VALOR = '<span class="tag">sem valor</span>';
const nomeDaCategoria = id => (CATEGORIAS.find(c => c.id === id) || { nome: 'Outro' }).nome;

// Uma tabela de grupos: as horas com valor (e as sem valor ao lado), o custo do recurso, o do INVA, o total e o custo por
// hora; o grupo só sem valor diz "sem valor" (nunca zero); a última linha, o total com valor
function tabelaDeGrupos(id, titulo, colunas, grupos, rotulo, total, nota = '') {
  const linhaDoGrupo = (g, cabeca, classe = '') => {
    const soSemValor = !g.minutos && g.minutosSemValor;
    const horas = soSemValor ? horasDoValor(g.minutosSemValor) : `${horasDoValor(g.minutos)}${g.minutosSemValor ? ` <small>+ ${horasDoValor(g.minutosSemValor)} sem valor</small>` : ''}`;
    const dinheiro = valor => (soSemValor ? SEM_VALOR : valor);
    const porHora = custoPorHoraDe(g);
    return `<tr${classe}><th scope="row">${cabeca}</th>
      <td data-r="${colunas[1]}"><span>${horas}</span></td>
      <td data-r="${colunas[2]}"><span>${dinheiro(reais(g.recurso))}</span></td>
      <td data-r="${colunas[3]}"><span>${dinheiro(reais(g.inva))}</span></td>
      <td data-r="${colunas[4]}"><span>${dinheiro(reais(g.total))}</span></td>
      <td data-r="${colunas[5]}"><span>${soSemValor ? SEM_VALOR : porHora === null ? '—' : reais(porHora)}</span></td></tr>`;
  };
  return `<div class="pn"><h3 id="valor-titulo-${id}">${titulo}</h3>
    <div class="tw"><table class="valor-tabela" data-valor-tabela="${id}" aria-labelledby="valor-titulo-${id}">
      <thead><tr>${colunas.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead>
      <tbody>${grupos.map(g => linhaDoGrupo(g, rotulo(g))).join('')}${linhaDoGrupo({ ...total, minutosSemValor: 0 }, 'Total com valor', ' class="valor-total"')}</tbody>
    </table></div>${nota ? `<p class="nota">${nota}</p>` : ''}</div>`;
}

// O que fica fora da conta: as unidades sem valor (por recurso), as datas não aprovadas, os dias simulados, as linhas sem
// dados e os cancelados por motivo
function foraDaConta(a) {
  const itens = [];
  const unidades = n => `${n} ${n === 1 ? 'unidade' : 'unidades'}`;
  if (a.semValor.length) {
    const recursos = [...new Set(a.semValor.map(u => nomeDoRecurso(u.r)))].join(', ');
    itens.push(`${unidades(a.semValor.length)} sem valor (${horasDoValor(a.total.minutosSemValor)}): ${esc(recursos)}`);
  }
  const { datasNaoAprovadas: datas, naoAprovadas, simuladas, semDados, cancelados } = a.fora;
  if (datas.length) itens.push(`${datas.length} ${datas.length === 1 ? 'data não aprovada' : 'datas não aprovadas'} (${unidades(naoAprovadas.unidades)}, ${horasDoValor(naoAprovadas.minutos)}): ${datas.map(d => dataBR(d).slice(0, 5)).join(', ')}`);
  if (simuladas.unidades) itens.push(`${unidades(simuladas.unidades)} em dias simulados (${horasDoValor(simuladas.minutos)})`);
  if (semDados) itens.push(`${unidades(semDados)} sem as horas, o recurso ou o INVA (escalas antigas)`);
  const motivos = Object.entries(cancelados).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  if (motivos.length) itens.push(`Cancelados por motivo: ${motivos.map(([m, n]) => `${esc(m)} ${n}`).join(', ')}`);
  return `<div class="pn valor-fora" id="valor-fora"><h3>Fora da conta</h3>${itens.length ? `<ul>${itens.map(i => `<li>${i}</li>`).join('')}</ul>` : '<p>Nada ficou fora.</p>'}</div>`;
}

// O custo do mês: o mês (anterior e seguinte), quatro números, por recurso, categoria e INVA, e o que fica fora
function rAnaliseDoValor() {
  const raiz = $('#valores-analise');
  if (!raiz) return;
  const mes = mesDaConta();
  if (!periodo.lido || periodo.lido.mes !== mes || estado.tabela === null) { raiz.innerHTML = ''; return; }
  const a = analiseDoValor(periodo.lido.dias, estado.tabela, { hoje: hojeEmSaoPaulo() });
  const { total } = a;
  const todos = total.minutos + total.minutosSemValor;
  const colunas = nome => [nome, 'Horas', nome === 'Recurso' ? 'Custo do recurso' : 'Recursos', nome === 'INVA' ? 'INVA' : 'INVAs', 'Total', 'Custo/h'];
  const invas = nomesDosInvas(a.porInva);
  raiz.innerHTML = `
    <div class="valor-periodo">
      <button class="btn sec" type="button" id="valor-mes-anterior" aria-label="Mês anterior">‹</button>
      <b id="valor-mes">${mesPorExtenso(mes)}</b>
      <button class="btn sec" type="button" id="valor-mes-seguinte" aria-label="Mês seguinte"${outroMes(mes, 1) > mesDeHoje() ? ' disabled' : ''}>›</button>
      <span class="tag">Só Administrador e Gestor</span>
    </div>
    <div class="st">
      <div><strong>${total.unidades ? reais(total.total) : '—'}</strong>Custo das horas escaladas<small>${total.unidades ? `recursos ${reais(total.recurso)} + INVAs ${reais(total.inva)}` : 'nenhuma hora com valor no mês'}</small></div>
      <div><strong>${a.custoPorHora === null ? '—' : `${reais(a.custoPorHora)}/h`}</strong>Custo total por hora<small>recurso e INVA</small></div>
      <div><strong>${horasDoValor(total.minutos)}</strong>Horas com valor<small>${a.unidades ? `${porcentagem(a.pousou, a.unidades)} das unidades marcadas Pousou ou Concluída` : 'nenhuma unidade no mês'}</small></div>
      <div><strong>${porcentagem(total.minutos, todos) ?? '—'}</strong>Cobertura<small>${todos ? `${horasDoValor(total.minutosSemValor)} de ${horasDoValor(todos)} sem valor, fora dos totais` : 'nenhuma hora escalada no mês'}</small></div>
    </div>
    ${tabelaDeGrupos('recurso', 'Por recurso', colunas('Recurso'), a.porRecurso, g => `${esc(nomeDoRecurso(g.r))}${g.r !== GROUND_REG && g.eqType ? ` <small>${esc(g.eqType)}</small>` : ''}`, total,
      'Só o custo: o do recurso e o do INVA, pelo valor que vigia em cada data. Entram as datas que já passaram, de escala aprovada (ou com o voo já em andamento), sem os cancelados. Não inclui aluguel, seguro, administração nem impostos.')}
    ${tabelaDeGrupos('categoria', 'Por categoria', colunas('Categoria'), a.porCategoria, g => esc(nomeDaCategoria(g.categoria)), total)}
    ${tabelaDeGrupos('inva', 'Por INVA', colunas('INVA'), a.porInva, g => esc(invas.get(g.insId)), total,
      'O custo depende do recurso em que o INVA foi escalado: não compara o desempenho das pessoas.')}
    ${foraDaConta(a)}`;
}

// Salva o que foi digitado, tudo de uma vez (o servidor grava tudo ou nada). Antes, confere cada linha aqui: o valor em
// reais e a data; a primeira linha com erro recebe o foco
export async function salvarValores() {
  if (!podeGravarValores() || estado.salvando) return;
  const alvos = new Map(alvosDoPainel().map(a => [chaveDoAlvo(a), a]));
  const lista = [], erros = [];
  estado.invalidos.clear();
  for (const [chave, r] of estado.rascunho) {
    const alvo = alvos.get(chave);
    if (!alvo || (!r.encerrar && !String(r.reais).trim())) continue;
    const centavos = r.encerrar ? null : centavosDoTexto(r.reais);
    if (!r.encerrar && centavos === null) erros.push([chave, 'reais', `${alvo.rotulo}: digite o valor em reais, com a vírgula (por exemplo, 300,00), até 100.000,00.`]);
    if (!dataIsoValida(r.valeDe)) erros.push([chave, 'valeDe', `${alvo.rotulo}: escolha a data em que o valor passa a valer.`]);
    lista.push({ tipo: alvo.tipo, alvo: alvo.alvo, atividade: alvo.atividade, centavos, vale_de: r.valeDe });
  }
  if (erros.length) {
    erros.forEach(([chave, campo]) => estado.invalidos.add(`${chave}|${campo}`));
    rPainelDeValores();
    avisar(erros[0][2]);
    const [chave, campo] = erros[0];
    const campoComErro = document.querySelector(`#valores-painel tr[data-valor="${CSS.escape(chave)}"] [data-campo="${campo}"]`);
    if (campoComErro) campoComErro.focus();
    return;
  }
  if (!lista.length) { avisar('Nada a salvar: digite um valor ou marque Encerrar.'); return; }
  const recusa = recusaDosValores(lista);
  if (recusa) { avisar(`Não foi salvo: ${recusa.mensagem}.`); return; }
  estado.salvando = true;
  rPainelDeValores();
  avisar('Salvando os valores…');
  try {
    const gravados = await ApiClient.salvarValores(lista);
    estado.rascunho.clear();
    estado.acrescentados = [];
    estado.tabela = await ApiClient.lerValores();
    avisar(`${gravados === 1 ? 'Valor salvo' : `${gravados} valores salvos`}.`);
    showToast(gravados === 1 ? 'Valor por hora salvo.' : `${gravados} valores por hora salvos.`, 'ok');
  } catch (e) {
    avisar(e && e.code === '42501' ? 'Não foi salvo: só o Administrador grava os valores por hora.' : `Não foi salvo: ${(e && e.message) || 'sem conexão'}. O que foi digitado continua aqui.`);
  } finally {
    estado.salvando = false;
    rValores();
    const botao = $('#valores-salvar');
    if (botao) botao.focus();
  }
}

// O bloco do dinheiro: aparece só para quem vê, depois da leitura
function rValores() {
  const bloco = $('#valores');
  if (!bloco) return;
  bloco.hidden = !podeVerValores();
  if (bloco.hidden) return;
  rAnaliseDoValor();
  rPainelDeValores();
}
