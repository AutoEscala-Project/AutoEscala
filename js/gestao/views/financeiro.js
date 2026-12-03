// A tela Financeiro da gestão de aeronaves (Protótipo): o mês escolhido (o passado, ao abrir), a frota com o realizado
// contra o orçado, as horas e o custo por hora; a aeronave escolhida (#/fin/<id>) por categoria, a divisão entre os
// cotistas e os lançamentos com a situação. As contas vencidas ficam no topo. Os números vêm de uma tabela de valores
// ilustrativos (js/gestao/gerador/parametros.js), que a tela mostra: o dinheiro concorda com as horas voadas.
import { $ } from '../../dom.js';
import { esc } from '../../format.js';
import { itemNoEndereco } from '../../views/navegacao.js';
import { primeiroDoMes, somarMeses } from '../datas.js';
import { dataBr, duracao } from '../regras/lei-do-aeronauta.js';
import { SITUACOES_DO_LANCAMENTO, centavosDe, dividirPelasCotas, reais, resumoDoMes, situacaoDoLancamento } from '../regras/financas.js';
import { CUSTOS_DO_MES, DESEMPENHO, PRECO_DO_LITRO, TARIFAS_POR_PERNA, COMISSARIA_POR_VIAGEM } from '../gerador/parametros.js';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeDoMes = mes => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
const COMBUSTIVEL = { jet: 'Querosene (Jet A-1)', avgas: 'Gasolina de aviação (AvGas)' };
const percentual = (realizado, orcado) => (orcado ? Math.round((realizado / orcado) * 100) : null);

export function criarTelaDeFinanceiro({ dados, hoje }) {
  let mes = somarMeses(primeiroDoMes(hoje), -1);
  let aeronave = null;
  let filtro = 'todas';
  const categorias = () => dados.referencia('categorias_de_custo');
  const nomeDaCategoria = codigo => (categorias().find(c => c.codigo === codigo) || {}).nome || codigo;
  const modelo = codigo => dados.referencia('modelos_de_aeronave').find(m => m.codigo === codigo) || { modelo: codigo };
  const aeronaves = () => [...dados.tabela('aeronaves')].sort((a, b) => a.matricula.localeCompare(b.matricula));
  const matricula = id => (dados.porId('aeronaves', id) || {}).matricula || '';

  const vencidasHtml = () => {
    const vencidas = dados.tabela('lancamentos').filter(l => situacaoDoLancamento(l, hoje) === 'vencido').sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    if (!vencidas.length) return '';
    return `<div class="fin-vencidas" role="note"><strong>${vencidas.length === 1 ? 'Uma conta vencida' : `${vencidas.length} contas vencidas`}</strong><ul>${vencidas.map(l =>
      `<li><a href="#/fin/${esc(l.aeronave_id)}" data-mes="${l.competencia}">${esc(matricula(l.aeronave_id))}</a> · ${esc(l.descricao)} · ${reais(centavosDe(l.valor))} · venceu em ${dataBr(l.vencimento)}</li>`).join('')}</ul></div>`;
  };

  function frotaHtml() {
    const linhas = aeronaves().map(a => {
      const r = resumoDoMes(dados.todas().tabelas, categorias(), a.id, mes);
      const pct = percentual(r.realizado, r.orcado);
      const acima = pct !== null && pct > 100;
      return `<tr${a.id === aeronave ? ' aria-current="true"' : ''}><th scope="row"><button type="button" class="fin-aeronave" data-aeronave="${esc(a.id)}">${esc(a.matricula)}</button>`
        + `<span class="h">${esc(modelo(a.modelo).modelo)}</span></th>`
        + `<td class="num" data-rotulo="Realizado">${reais(r.realizado)}</td><td class="num" data-rotulo="Orçado">${reais(r.orcado)}</td>`
        + `<td class="num" data-rotulo="Do orçado"><span class="situacao ${acima ? 'erro' : 'ok'}">${pct === null ? '—' : `${pct}%`}</span>${r.extras ? ` <span class="h">${r.extras} ${r.extras === 1 ? 'viagem extra' : 'viagens extras'}</span>` : ''}</td>`
        + `<td class="num" data-rotulo="Horas">${duracao(r.minutos)}</td><td class="num" data-rotulo="Custo por hora">${r.custoPorHora === null ? '—' : reais(r.custoPorHora)}</td></tr>`;
    }).join('');
    return `<div class="tw"><table class="fin-frota"><caption class="sr">A frota em ${nomeDoMes(mes)}: realizado, orçado, horas e custo por hora</caption>`
      + '<thead><tr><th scope="col">Aeronave</th><th scope="col" class="num">Realizado</th><th scope="col" class="num">Orçado</th><th scope="col" class="num">Do orçado</th><th scope="col" class="num">Horas</th><th scope="col" class="num">Custo por hora</th></tr></thead>'
      + `<tbody>${linhas}</tbody></table></div>`;
  }

  function aeronaveHtml() {
    const a = aeronave && dados.porId('aeronaves', aeronave);
    if (!a) return '<p class="h">Escolha uma aeronave na tabela para ver as categorias, a divisão entre os cotistas e os lançamentos.</p>';
    const { tabelas } = dados.todas();
    const r = resumoDoMes(tabelas, categorias(), a.id, mes);
    const maior = Math.max(1, ...r.porCategoria.map(c => Math.max(c.realizado, c.orcado)));
    const barra = (valor, classe) => `<span class="fin-barra ${classe}" style="--parte:${Math.round((valor / maior) * 100)}%"></span>`;
    const categoriasHtml = `<div class="tw"><table class="fin-categorias"><caption class="sr">${esc(a.matricula)} por categoria em ${nomeDoMes(mes)}</caption>`
      + '<thead><tr><th scope="col">Categoria</th><th scope="col" class="num">Realizado</th><th scope="col" class="num">Orçado</th><th scope="col">Comparação</th></tr></thead><tbody>'
      + r.porCategoria.map(c => `<tr${c.realizado > c.orcado ? ' class="acima"' : ''}><th scope="row">${esc(nomeDaCategoria(c.categoria))}</th>`
        + `<td class="num" data-rotulo="Realizado">${reais(c.realizado)}</td><td class="num" data-rotulo="Orçado">${reais(c.orcado)}</td>`
        + `<td data-rotulo="Comparação"><span class="fin-barras" aria-hidden="true">${barra(c.realizado, 'realizado')}${barra(c.orcado, 'orcado')}</span></td></tr>`).join('')
      + `</tbody><tfoot><tr><th scope="row">Total</th><td class="num" data-rotulo="Realizado">${reais(r.realizado)}</td><td class="num" data-rotulo="Orçado">${reais(r.orcado)}</td><td data-rotulo="Do orçado">${r.orcado ? `${percentual(r.realizado, r.orcado)}% do orçado` : ''}</td></tr></tfoot></table></div>`;
    const cotas = dados.tabela('cotas').filter(c => c.aeronave_id === a.id && c.vale_de <= hoje && (!c.vale_ate || c.vale_ate >= hoje))
      .map(c => ({ nome: (dados.porId('proprietarios', c.proprietario_id) || {}).nome, percentual: c.percentual }))
      .sort((x, y) => y.percentual - x.percentual);
    const divisao = cotas.length > 1
      ? `<h4>A divisão entre os cotistas</h4><ul class="fin-divisao">${dividirPelasCotas(r.realizado, cotas).map(p => `<li><strong>${esc(p.nome)}</strong> (${String(p.percentual).replace('.', ',')}%): ${reais(p.centavos)}</li>`).join('')}</ul>`
      : `<p class="h">Proprietário: ${esc(cotas.map(c => c.nome).join(', '))} (100%).</p>`;
    const lancamentos = tabelas.lancamentos.filter(l => l.aeronave_id === a.id && l.competencia === mes)
      .map(l => ({ ...l, situacao: situacaoDoLancamento(l, hoje) }))
      .filter(l => filtro === 'todas' || l.situacao === filtro)
      .sort((x, y) => x.vencimento.localeCompare(y.vencimento) || x.descricao.localeCompare(y.descricao));
    const ponto = { pago: 'ok', 'a-reembolsar': 'aviso', 'a-pagar': '', vencido: 'erro' };
    const lista = lancamentos.length ? `<div class="tw"><table class="fin-lancamentos"><caption class="sr">Lançamentos de ${esc(a.matricula)} em ${nomeDoMes(mes)}</caption>`
      + '<thead><tr><th scope="col">Descrição</th><th scope="col">Categoria</th><th scope="col">Vencimento</th><th scope="col" class="num">Valor</th><th scope="col">Situação</th></tr></thead><tbody>'
      + lancamentos.map(l => `<tr><th scope="row">${esc(l.descricao)}</th><td data-rotulo="Categoria">${esc(nomeDaCategoria(l.categoria))}</td><td data-rotulo="Vencimento">${dataBr(l.vencimento)}</td><td class="num" data-rotulo="Valor">${reais(centavosDe(l.valor))}</td>`
        + `<td data-rotulo="Situação"><span class="situacao ${ponto[l.situacao]}">${esc(SITUACOES_DO_LANCAMENTO[l.situacao])}</span></td></tr>`).join('')
      + '</tbody></table></div>' : '<p class="h">Nenhum lançamento nesta situação.</p>';
    return `<h3 id="fin-titulo" tabindex="-1">${esc(a.matricula)} · ${nomeDoMes(mes)}</h3>`
      + `<p>${duracao(r.minutos)} voadas · custo por hora ${r.custoPorHora === null ? '—' : reais(r.custoPorHora)}${r.extras ? ` · ${r.extras} ${r.extras === 1 ? 'viagem extra' : 'viagens extras'}, fora do programa do mês (e do orçamento)` : ''}</p>`
      + categoriasHtml + divisao
      + `<div class="bar fin-barra-lancamentos"><h4>Lançamentos</h4><label class="doc-filtro">Situação <select id="fin-situacao">`
      + [['todas', 'Todas'], ...Object.entries(SITUACOES_DO_LANCAMENTO)].map(([v, t]) => `<option value="${v}"${v === filtro ? ' selected' : ''}>${esc(t)}</option>`).join('')
      + `</select></label></div>${lista}`;
  }

  function parametrosHtml() {
    const linhas = Object.entries(DESEMPENHO).map(([codigo, d]) => {
      const c = CUSTOS_DO_MES[codigo];
      return `<tr><th scope="row">${esc(modelo(codigo).modelo)}</th><td class="num">${d.litrosPorHora} L/h</td><td>${COMBUSTIVEL[d.combustivel]}</td>`
        + `<td class="num">${reais(c.hangaragem * 100)}</td><td class="num">${reais(c.seguro * 12 * 100)}</td><td class="num">${reais(c.tripulacao * 100)}</td><td class="num">${reais(c.gestao * 100)}</td></tr>`;
    }).join('');
    return `<details class="fin-parametros"><summary>Valores ilustrativos: de onde vêm os números</summary>`
      + `<p class="h">Os lançamentos e os orçamentos da demonstração saem desta tabela e das horas voadas. Valores ilustrativos, não cotações.`
      + ` Litro: ${Object.entries(PRECO_DO_LITRO).map(([k, v]) => `${COMBUSTIVEL[k]} ${reais(v * 100)}`).join(' · ')}.`
      + ` Tarifas por perna: jato ${reais(TARIFAS_POR_PERNA.jato * 100)}, turbo-hélice ${reais(TARIFAS_POR_PERNA.turbo_helice * 100)}, convencional ${reais(TARIFAS_POR_PERNA.convencional * 100)}.`
      + ` Comissaria por viagem do proprietário: ${reais(COMISSARIA_POR_VIAGEM * 100)}.</p>`
      + '<div class="tw"><table class="fin-param"><caption class="sr">Valores ilustrativos por modelo</caption><thead><tr><th scope="col">Modelo</th><th scope="col" class="num">Consumo</th><th scope="col">Combustível</th>'
      + '<th scope="col" class="num">Hangar por mês</th><th scope="col" class="num">Seguro por ano</th><th scope="col" class="num">Tripulação por mês</th><th scope="col" class="num">Taxa de gestão por mês</th></tr></thead>'
      + `<tbody>${linhas}</tbody></table></div></details>`;
  }

  function desenhar() {
    $('#fin-mes').value = mes;
    $('#fin-vencidas').innerHTML = vencidasHtml();
    $('#fin-frota').innerHTML = frotaHtml();
    $('#fin-aeronave').innerHTML = aeronaveHtml();
  }

  // Os meses com lançamentos, do mais novo ao mais antigo
  const meses = [...new Set(dados.tabela('lancamentos').map(l => l.competencia))].sort().reverse();
  $('#fin-mes').innerHTML = meses.map(m => `<option value="${m}">${nomeDoMes(m)}${m === primeiroDoMes(hoje) ? ' (até hoje)' : ''}</option>`).join('');
  $('#fin-parametros').innerHTML = parametrosHtml();
  $('#fin-mes').addEventListener('change', e => { mes = e.target.value; desenhar(); });
  document.addEventListener('change', e => {
    if (e.target.id === 'fin-situacao') { filtro = e.target.value; desenhar(); }
  });
  document.addEventListener('click', e => {
    const botao = e.target.closest('#s-fin [data-aeronave]');
    if (botao) {
      aeronave = botao.dataset.aeronave;
      itemNoEndereco('fin', aeronave);
      desenhar();
      $('#fin-titulo').focus();
    }
    const vencida = e.target.closest('#s-fin a[data-mes]');
    if (vencida) mes = vencida.dataset.mes;
  });

  return {
    mostrar({ item }) {
      aeronave = item && dados.porId('aeronaves', item) ? item : aeronave;
      desenhar();
    }
  };
}
