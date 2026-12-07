// A tela Fornecedores da gestão de aeronaves (Protótipo): a lista e o detalhe do componente de sempre
// (js/views/mestre-detalhe.js). No detalhe: os serviços e as certificações (o número do RBAC 145 é fictício), as ordens
// de serviço com a aeronave (as abertas bloqueiam os dias dela em Voos), as cotações de que participou com as três
// propostas lado a lado, as avaliações (prazo, qualidade, comunicação) e o gasto dos últimos 12 meses, dos lançamentos
// do Financeiro. Só leitura.
import { esc, iniciais } from '../../format.js';
import { criarMestreDetalhe } from '../../views/mestre-detalhe.js';
import { dataBr } from '../regras/lei-do-aeronauta.js';
import { centavosDe, gastoComOFornecedor, reais } from '../regras/financas.js';

const SITUACAO_DA_OS = { prevista: 'Prevista', aberta: 'Aberta', concluida: 'Concluída', cancelada: 'Cancelada' };
const MES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const nota = n => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function criarTelaDeFornecedores({ dados, hoje }) {
  const servico = codigo => (dados.referencia('servicos').find(s => s.codigo === codigo) || {}).nome || codigo;
  const servicosDo = f => dados.tabela('servicos_do_fornecedor').filter(s => s.fornecedor_id === f.id).map(s => servico(s.servico));
  const rbac145 = id => dados.tabela('certificacoes_do_fornecedor').find(c => c.fornecedor_id === id && c.tipo === 'rbac_145') || null;
  const ordensDo = f => dados.tabela('ordens_de_servico').filter(o => o.fornecedor_id === f.id);
  const matricula = id => (dados.porId('aeronaves', id) || {}).matricula || '';
  const nomeDo = id => (dados.porId('fornecedores', id) || {}).nome || '';

  function mediaDas(f) {
    const avaliacoes = dados.tabela('avaliacoes').filter(a => a.fornecedor_id === f.id);
    if (!avaliacoes.length) return null;
    const media = campo => avaliacoes.reduce((s, a) => s + a[campo], 0) / avaliacoes.length;
    return { n: avaliacoes.length, prazo: media('prazo'), qualidade: media('qualidade'), comunicacao: media('comunicacao') };
  }
  const geral = m => (m ? (m.prazo + m.qualidade + m.comunicacao) / 3 : null);

  function itemDo(f) {
    const abertas = ordensDo(f).filter(o => o.situacao === 'aberta');
    return {
      id: f.id, titulo: f.nome, iniciais: iniciais(f.nome),
      linha2: servicosDo(f).join(' · '),
      alerta: abertas.length ? { texto: abertas.length === 1 ? 'OS aberta' : `${abertas.length} OS abertas`, rotulo: abertas.map(o => `${matricula(o.aeronave_id)}: ${o.descricao}`).join('; ') } : null,
      ponto: '', atributos: `data-id="${esc(f.id)}"`, busca: [f.nome, ...servicosDo(f)]
    };
  }

  function servicosHtml(f) {
    const certificacoes = dados.tabela('certificacoes_do_fornecedor').filter(c => c.fornecedor_id === f.id);
    return `<p>${servicosDo(f).map(esc).join(' · ')}</p>`
      + (certificacoes.length ? `<ul class="for-certificacoes">${certificacoes.map(c => `<li><strong>${c.tipo === 'rbac_145' ? 'RBAC 145' : esc(c.tipo)}</strong> · ${esc(c.descricao)} · nº ${esc(c.numero)} <span class="h">(número fictício)</span>${c.validade ? ` · válida até ${dataBr(c.validade)}` : ''}</li>`).join('')}</ul>`
        : '<p class="h">Nenhuma certificação cadastrada.</p>');
  }

  function ordensHtml(f) {
    const ordem = { aberta: 0, prevista: 1, concluida: 2, cancelada: 3 };
    const ordens = ordensDo(f).sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || b.de.localeCompare(a.de)).slice(0, 6);
    if (!ordens.length) return '<p class="h">Nenhuma ordem de serviço.</p>';
    return `<ul class="for-ordens">${ordens.map(o => `<li class="${o.situacao}"><span class="situacao ${o.situacao === 'aberta' ? 'aviso' : o.situacao === 'concluida' ? 'ok' : ''}">${SITUACAO_DA_OS[o.situacao]}</span> `
      + `<a href="#/aer/${esc(o.aeronave_id)}">${esc(matricula(o.aeronave_id))}</a> · ${esc(o.descricao)} · ${dataBr(o.de).slice(0, 5)} a ${dataBr(o.ate)}`
      + `${o.valor_previsto ? ` · previsto ${reais(centavosDe(o.valor_previsto))}` : ''}${o.situacao === 'aberta' ? ' <span class="h">(a aeronave não voa nesses dias)</span>' : ''}</li>`).join('')}</ul>`;
  }

  function cotacoesHtml(f) {
    const minhas = new Set(dados.tabela('propostas').filter(p => p.fornecedor_id === f.id).map(p => p.cotacao_id));
    const cotacoes = dados.tabela('cotacoes').filter(c => minhas.has(c.id));
    if (!cotacoes.length) return '<p class="h">Nenhuma cotação.</p>';
    return cotacoes.map(c => {
      const propostas = dados.tabela('propostas').filter(p => p.cotacao_id === c.id).sort((a, b) => a.valor - b.valor);
      const barata = propostas[0];
      const linhas = propostas.map(p => {
        const m = geral(mediaDas({ id: p.fornecedor_id }));
        return `<tr${p.fornecedor_id === f.id ? ' class="este"' : ''}><th scope="row">${esc(nomeDo(p.fornecedor_id))}${p.escolhida ? ' <span class="situacao ok">Escolhida</span>' : ''}</th>`
          + `<td class="num" data-rotulo="Valor">${reais(centavosDe(p.valor))}${p === barata ? ' <span class="h">a mais barata</span>' : ''}</td><td class="num" data-rotulo="Prazo">${p.prazo_dias} ${p.prazo_dias === 1 ? 'dia' : 'dias'}</td>`
          + `<td data-rotulo="RBAC 145">${rbac145(p.fornecedor_id) ? 'Sim' : '<span class="situacao erro">Não</span>'}</td><td class="num" data-rotulo="Avaliação">${m === null ? '—' : `${nota(m)} de 5`}</td></tr>`;
      }).join('');
      return `<p><strong>${esc(c.descricao)}</strong> · ${esc(matricula(c.aeronave_id))} · pedida em ${dataBr(c.pedida_em)}</p>`
        + `<div class="tw"><table class="for-propostas"><caption class="sr">As propostas da cotação: ${esc(c.descricao)}</caption>`
        + '<thead><tr><th scope="col">Fornecedor</th><th scope="col" class="num">Valor</th><th scope="col" class="num">Prazo</th><th scope="col">RBAC 145</th><th scope="col" class="num">Avaliação</th></tr></thead>'
        + `<tbody>${linhas}</tbody></table></div>`;
    }).join('');
  }

  function avaliacoesHtml(f) {
    const m = mediaDas(f);
    if (!m) return '<p class="h">Ainda sem avaliação.</p>';
    return `<ul class="for-notas">${[['Prazo', m.prazo], ['Qualidade', m.qualidade], ['Comunicação', m.comunicacao]].map(([rotulo, valor]) =>
      `<li><span>${rotulo}</span> <strong>${nota(valor)}</strong> de 5 <span class="pil-barra" aria-hidden="true"><span style="--parte:${Math.round((valor / 5) * 100)}%"></span></span></li>`).join('')}</ul>`
      + `<p class="h">${m.n} ${m.n === 1 ? 'avaliação' : 'avaliações'}, uma por ordem de serviço concluída.</p>`;
  }

  function gastoHtml(f) {
    const meses = gastoComOFornecedor(dados.tabela('lancamentos'), f.id, hoje);
    const total = meses.reduce((s, m) => s + m.centavos, 0);
    if (!total) return '<p class="h">Nenhum lançamento com este fornecedor nos últimos 12 meses.</p>';
    const maior = Math.max(...meses.map(m => m.centavos));
    return `<p><strong>${reais(total)}</strong> nos últimos 12 meses <span class="h">(dos lançamentos do Financeiro)</span></p>`
      + `<ol class="for-gasto" aria-label="O gasto mês a mês">${meses.map(m => `<li><span class="for-gasto-mes">${MES_CURTO[Number(m.mes.slice(5, 7)) - 1]}/${m.mes.slice(2, 4)}</span>`
        + `<span class="for-gasto-barra" aria-hidden="true"><span style="--parte:${Math.round((m.centavos / maior) * 100)}%"></span></span><span class="for-gasto-valor">${m.centavos ? reais(m.centavos) : '—'}</span></li>`).join('')}</ol>`;
  }

  function detalhe(id) {
    const f = dados.porId('fornecedores', id);
    if (!f) return null;
    return {
      atributos: `data-id="${esc(f.id)}"`, id: f.id, titulo: f.nome, subtitulo: `Base ${f.base}`, iniciais: iniciais(f.nome),
      secoes: [
        { id: 'servicos', titulo: 'Serviços e certificações', html: servicosHtml(f) },
        { id: 'ordens', titulo: 'Ordens de serviço', html: ordensHtml(f) },
        { id: 'cotacoes', titulo: 'Cotações', html: cotacoesHtml(f) },
        { id: 'avaliacoes', titulo: 'Avaliações', html: avaliacoesHtml(f) },
        { id: 'gasto', titulo: 'Gasto', escopo: 'últimos 12 meses', html: gastoHtml(f) }
      ]
    };
  }

  const md = criarMestreDetalhe({
    id: 'for', rotulo: 'Fornecedores', nomes: ['fornecedor', 'fornecedores'],
    vazio: 'Escolha um fornecedor para ver os serviços, as ordens de serviço, as cotações e o gasto.',
    modelo: () => ({ estado: 'pronto', itens: [...dados.tabela('fornecedores')].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(itemDo) }),
    detalhe,
    edita: () => false
  });

  return {
    mostrar({ item }) {
      md.aoMostrar(item);
      md.desenhar();
    }
  };
}
