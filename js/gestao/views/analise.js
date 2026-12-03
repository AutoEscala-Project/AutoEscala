// A tela Análise da gestão de aeronaves: o relatório do proprietário (o proprietário e o mês escolhidos; o passado, ao
// abrir) com "Exportar PDF", e os indicadores da frota no mesmo mês. O modelo é o de js/gestao/regras/analise.js; os
// custos vêm do Financeiro, que é protótipo, e a tela diz isso.
import { $, showToast } from '../../dom.js';
import { esc } from '../../format.js';
import { nomeDoMes, primeiroDoMes, somarMeses } from '../datas.js';
import { dataBr, duracao } from '../regras/lei-do-aeronauta.js';
import { indicadoresDaFrota, relatorioDoProprietario, rotasMaisVoadas } from '../regras/analise.js';
import { textoDaFonte } from '../regras/documentos.js';
import { reais } from '../regras/financas.js';
import { exportarRelatorioEmPdf } from '../pdf.js';

const TIPO_DA_VIAGEM = { proprietario: 'Proprietário', translado: 'Translado', manutencao: 'Manutenção', treinamento: 'Treinamento' };
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const custoPorHora = (centavos, minutos) => (minutos > 0 ? reais(Math.round(centavos / (minutos / 60))) : '—');
const horas = h => `${String(h).replace('.', ',')} h`;

export function criarTelaDeAnalise({ dados, hoje }) {
  const proprietarios = [...dados.tabela('proprietarios')].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  let proprietario = (proprietarios[0] || {}).id;
  let mes = somarMeses(primeiroDoMes(hoje), -1);
  const demonstracao = () => Boolean(dados.organizacao.demonstracao);
  const modelo = () => relatorioDoProprietario(dados.todas().tabelas, dados.todas().referencias, { proprietario, competencia: mes, hoje });

  const tabela = (classe, legenda, colunas, linhas) => `<div class="tw"><table class="${classe}"><caption class="sr">${esc(legenda)}</caption>`
    + `<thead><tr>${colunas.map(([t, num]) => `<th scope="col"${num ? ' class="num"' : ''}>${esc(t)}</th>`).join('')}</tr></thead>`
    + `<tbody>${linhas.map(celulas => `<tr>${celulas.map((c, i) => (i === 0 ? `<th scope="row">${c}</th>` : `<td${colunas[i][1] ? ' class="num"' : ''} data-rotulo="${esc(colunas[i][0])}">${c}</td>`)).join('')}</tr>`).join('')}</tbody></table></div>`;

  function relatorioHtml(r) {
    if (!r) return '<p class="h">Nenhum proprietário cadastrado.</p>';
    if (!r.aeronaves.length) return `<p class="h">${esc(r.proprietario.nome)} não tinha aeronave em ${nomeDoMes(mes)}.</p>`;
    const t = r.totais;
    const viagens = r.aeronaves.flatMap(a => a.viagens.map(v => ({ ...v, matricula: a.matricula }))).sort((x, y) => x.data.localeCompare(y.data) || x.matricula.localeCompare(y.matricula));
    const rotas = rotasMaisVoadas(viagens);
    const numeros = [['Viagens', String(t.viagens)], ['Horas voadas', duracao(t.minutos)], ['Custo (a parte do proprietário)', reais(t.realizado)], ['Do orçado', pct(t.realizado, t.orcado)]];
    return `<h3 id="ana-titulo" tabindex="-1">${esc(r.proprietario.nome)} · ${nomeDoMes(mes)}</h3>`
      + `<p class="h">Relatório do proprietário, emitido em ${dataBr(hoje)}${demonstracao() ? ' · dados fictícios da demonstração' : ''}.</p>`
      + `<dl class="ana-numeros">${numeros.map(([n, v]) => `<div><dt>${esc(n)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`
      + '<h4>Aeronaves</h4>'
      + tabela('ana-aeronaves', `As aeronaves de ${r.proprietario.nome} em ${nomeDoMes(mes)}`,
        [['Aeronave'], ['Cota', true], ['Viagens', true], ['Horas', true], ['Custo', true], ['Orçado', true], ['Do orçado', true], ['Custo por hora', true]],
        r.aeronaves.map(a => [`${esc(a.matricula)} <span class="h">${esc(a.modelo)}</span>`, `${String(a.percentual).replace('.', ',')}%`, String(a.viagens.length), duracao(a.minutos),
          reais(a.parte.realizado), reais(a.parte.orcado),
          `<span class="situacao ${a.parte.realizado > a.parte.orcado ? 'erro' : 'ok'}">${pct(a.parte.realizado, a.parte.orcado)}</span>${a.custos.extras ? ` <span class="h">${a.custos.extras} ${a.custos.extras === 1 ? 'viagem extra' : 'viagens extras'}</span>` : ''}`,
          custoPorHora(a.custos.realizado, a.minutos)]))
      + '<p class="h ana-nota">Custos do Financeiro (Protótipo), com valores ilustrativos. Com cotistas, a cota de cada um divide o custo e o orçado; o custo por hora é o da aeronave.</p>'
      + '<h4>Voos e rotas</h4>'
      + (viagens.length ? `<p>As rotas mais voadas: ${rotas.map(x => `<strong>${esc(x.rota)}</strong> (${x.vezes}×)`).join(', ')}.</p>`
        + `<details class="ana-viagens"><summary>As ${viagens.length} viagens do mês</summary>`
        + tabela('ana-lista-viagens', `As viagens de ${nomeDoMes(mes)}`, [['Data'], ['Aeronave'], ['Rota'], ['Tipo'], ['Horas', true]],
          viagens.map(v => [dataBr(v.data), esc(v.matricula), esc(v.rota), TIPO_DA_VIAGEM[v.tipo] || esc(v.tipo), duracao(v.minutos)]))
        + '</details>' : '<p class="h">Nenhuma viagem no mês.</p>')
      + '<h4>Documentos que vencem em 90 dias</h4>'
      + (r.documentos.length ? tabela('ana-documentos', 'Documentos das aeronaves que vencem em 90 dias', [['Aeronave'], ['Documento'], ['Validade'], ['Situação'], ['Fonte']],
        r.documentos.map(d => [esc(d.matricula), esc(d.tipo), dataBr(d.validade), `<span class="situacao ${d.situacao.ponto}">${esc(d.situacao.texto)}</span> <span class="h">${esc(d.situacao.prazo)}</span>`,
          esc(textoDaFonte(d.fonte, { demonstracao: demonstracao() }))]))
        : '<p class="h">Nenhum documento das aeronaves vence nos próximos 90 dias.</p>')
      + '<h4>Próximas inspeções e ordens de serviço</h4>'
      + (r.ordens.length ? `<ul class="ana-ordens">${r.ordens.map(o => `<li><span class="situacao aviso">${o.situacao === 'aberta' ? 'Aberta' : 'Prevista'}</span> <strong>${esc(o.matricula)}</strong> · ${esc(o.descricao)} · ${esc(o.oficina || '')} · ${dataBr(o.de).slice(0, 5)} a ${dataBr(o.ate)}${o.valor_previsto ? ` · previsto ${reais(Math.round(o.valor_previsto * 100))}` : ''}</li>`).join('')}</ul>` : '<p class="h">Nenhuma ordem de serviço aberta ou prevista.</p>')
      + (r.inspecoes.length ? tabela('ana-inspecoes', 'As próximas inspeções, como a oficina informou', [['Aeronave'], ['Inspeção'], ['Até'], ['Ou em', true], ['Informada por']],
        r.inspecoes.map(i => [esc(i.matricula), esc(i.descricao), i.data_limite ? dataBr(i.data_limite) : '—', i.horas_restantes === null ? '—' : horas(i.horas_restantes),
          `${esc(i.oficina || 'o operador')} em ${dataBr(i.informada_em)}`]))
        + '<p class="h ana-nota">As próximas inspeções são como a oficina as passou: não é controle de manutenção.</p>' : '');
  }

  function indicadoresHtml() {
    const f = indicadoresDaFrota(dados.todas().tabelas, dados.todas().referencias, { competencia: mes, hoje });
    const maior = Math.max(1, ...f.cancelamentos.map(c => c.vezes));
    return tabela('ana-frota', `Os indicadores da frota em ${nomeDoMes(mes)}`, [['Aeronave'], ['Viagens', true], ['Horas', true], ['Disponível', true], ['Canceladas', true]],
      f.aeronaves.map(a => [`${esc(a.matricula)} <span class="h">${esc(a.modelo)}</span>`, String(a.viagens), duracao(a.minutos),
        `<span class="situacao ${a.disponibilidade === 100 ? 'ok' : 'aviso'}">${a.disponibilidade}%</span> <span class="h">${a.diasDisponiveis} de ${a.dias} dias</span>`, String(a.canceladas)]))
      + '<p class="h ana-nota">Disponível: os dias sem ordem de serviço, indisponibilidade, CVA ou CA vencidos ou restrição no RAB (num mês em curso, até hoje).</p>'
      + '<h4>Cancelamentos pelo motivo</h4>'
      + (f.cancelamentos.length ? `<ul class="ana-motivos">${f.cancelamentos.map(c => `<li><span>${esc(c.texto)}</span><span class="for-gasto-barra" aria-hidden="true"><span style="--parte:${Math.round((c.vezes / maior) * 100)}%"></span></span><strong>${c.vezes}</strong></li>`).join('')}</ul>`
        : '<p class="h">Nenhuma viagem cancelada no mês.</p>');
  }

  function desenhar() {
    $('#ana-proprietario').value = proprietario;
    $('#ana-mes').value = mes;
    $('#ana-relatorio').innerHTML = relatorioHtml(modelo());
    $('#ana-frota-titulo').textContent = `Indicadores da frota · ${nomeDoMes(mes)}`;
    $('#ana-indicadores').innerHTML = indicadoresHtml();
  }

  $('#ana-proprietario').innerHTML = proprietarios.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('');
  const meses = [...new Set(dados.tabela('lancamentos').map(l => l.competencia))].sort().reverse();
  $('#ana-mes').innerHTML = meses.map(m => `<option value="${m}">${nomeDoMes(m)}${m === primeiroDoMes(hoje) ? ' (até hoje)' : ''}</option>`).join('');
  $('#ana-proprietario').addEventListener('change', e => { proprietario = e.target.value; desenhar(); });
  $('#ana-mes').addEventListener('change', e => { mes = e.target.value; desenhar(); });
  $('#btn-exportar-pdf').addEventListener('click', () => {
    const r = modelo();
    if (!r || !r.aeronaves.length) { showToast('Não há relatório para exportar.'); return; }
    if (exportarRelatorioEmPdf(r, { demonstracao: demonstracao() })) showToast('PDF exportado.', 'ok');
    else showToast('A biblioteca de PDF não carregou. Recarregue a página.');
  });

  return { mostrar: () => desenhar() };
}
