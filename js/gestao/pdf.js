// O PDF do relatório do proprietário (Análise), com o jsPDF e o AutoTable que gestao.html carrega do mesmo endereço
// (bibliotecas/, as mesmas versões e a mesma integridade que index.html pede aos CDNs). A marca é a de js/marca.js: na
// prévia, a neutra. Desenha o modelo de js/gestao/regras/analise.js, como a tela.
import { MARCA } from '../marca.js';
import { nomeDoMes } from './datas.js';
import { dataBr, duracao } from './regras/lei-do-aeronauta.js';
import { textoDaFonte } from './regras/documentos.js';
import { reais } from './regras/financas.js';

const TIPO_DA_VIAGEM = { proprietario: 'Proprietário', translado: 'Translado', manutencao: 'Manutenção', treinamento: 'Treinamento' };
const AZUL = [18, 38, 58];
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '-');

/** O nome do arquivo: relatorio-proprietario-a-holding-2026-11.pdf */
const nomeDoPdf = r => `relatorio-${r.proprietario.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${r.competencia.slice(0, 7)}.pdf`;

/** Baixa o PDF do relatório. Devolve false se as bibliotecas não carregaram. */
export function exportarRelatorioEmPdf(r, { demonstracao = false } = {}) {
  if (!window.jspdf || typeof window.jspdf.jsPDF.API.autoTable !== 'function') return false;
  const doc = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const mes = nomeDoMes(r.competencia);
  doc.setProperties({ title: `Relatório do proprietário - ${r.proprietario.nome} - ${mes}`, creator: MARCA.nome });
  const H = { fillColor: AZUL };
  const tabela = (titulo, head, body, extra = {}) => {
    let y = doc.lastAutoTable ? doc.lastAutoTable.finalY + 9 : 52;
    if (y > 260) { doc.addPage(); y = 20; }
    doc.setFontSize(12); doc.setTextColor(...AZUL); doc.text(titulo, 14, y); doc.setTextColor(0);
    doc.autoTable({ startY: y + 2, head: [head], body, styles: { fontSize: 8.5 }, headStyles: H, margin: { left: 14, right: 14, bottom: 16 }, ...extra });
  };
  const nota = texto => {
    doc.setFontSize(8); doc.setTextColor(90);
    doc.text(doc.splitTextToSize(texto, 182), 14, doc.lastAutoTable.finalY + 4.5);
    doc.setTextColor(0);
    doc.lastAutoTable.finalY += 5;
  };

  doc.setFontSize(9); doc.setTextColor(90); doc.text(MARCA.nome, 14, 12); doc.setTextColor(0);
  doc.setFontSize(18); doc.text('Relatório do proprietário', 14, 22);
  doc.setFontSize(12); doc.text(`${r.proprietario.nome} · ${mes}`, 14, 30);
  doc.setFontSize(9);
  doc.text(`Emitido em ${dataBr(r.hoje)}${demonstracao ? ' · Demonstração: dados fictícios' : ''}`, 14, 36);
  const t = r.totais;
  doc.setFontSize(10);
  doc.text(`Viagens: ${t.viagens}     Horas voadas: ${duracao(t.minutos)}     Custo: ${reais(t.realizado)}     Orçado: ${reais(t.orcado)} (${pct(t.realizado, t.orcado)})`, 14, 44);

  tabela('Aeronaves', ['Aeronave', 'Cota', 'Viagens', 'Horas', 'Custo', 'Orçado', 'Do orçado', 'Custo por hora'],
    r.aeronaves.map(a => [`${a.matricula}\n${a.modelo}`, `${String(a.percentual).replace('.', ',')}%`, a.viagens.length, duracao(a.minutos), reais(a.parte.realizado), reais(a.parte.orcado),
      pct(a.parte.realizado, a.parte.orcado), a.minutos > 0 ? reais(Math.round(a.custos.realizado / (a.minutos / 60))) : '-']),
    { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } } });
  nota('Custos do Financeiro (Protótipo), com valores ilustrativos. Com cotistas, a cota de cada um divide o custo e o orçado; o custo por hora é o da aeronave.');

  tabela('Documentos que vencem em 90 dias', ['Aeronave', 'Documento', 'Validade', 'Situação', 'Fonte'],
    r.documentos.length ? r.documentos.map(d => [d.matricula, d.tipo, dataBr(d.validade), `${d.situacao.texto} (${d.situacao.prazo})`, textoDaFonte(d.fonte, { demonstracao })])
      : [[{ content: 'Nenhum documento das aeronaves vence nos próximos 90 dias.', colSpan: 5 }]]);

  tabela('Ordens de serviço abertas e previstas', ['Aeronave', 'Serviço', 'Oficina', 'Período', 'Previsto'],
    r.ordens.length ? r.ordens.map(o => [o.matricula, `${o.descricao} (${o.situacao === 'aberta' ? 'aberta' : 'prevista'})`, o.oficina || '-', `${dataBr(o.de)} a ${dataBr(o.ate)}`, o.valor_previsto ? reais(Math.round(o.valor_previsto * 100)) : '-'])
      : [[{ content: 'Nenhuma ordem de serviço aberta ou prevista.', colSpan: 5 }]]);

  if (r.inspecoes.length) {
    tabela('Próximas inspeções', ['Aeronave', 'Inspeção', 'Até', 'Ou em', 'Informada por'],
      r.inspecoes.map(i => [i.matricula, i.descricao, i.data_limite ? dataBr(i.data_limite) : '-', i.horas_restantes === null ? '-' : `${String(i.horas_restantes).replace('.', ',')} h`, `${i.oficina || 'o operador'} em ${dataBr(i.informada_em)}`]));
    nota('As próximas inspeções são como a oficina as passou: não é controle de manutenção.');
  }

  const viagens = r.aeronaves.flatMap(a => a.viagens.map(v => ({ ...v, matricula: a.matricula }))).sort((x, y) => x.data.localeCompare(y.data) || x.matricula.localeCompare(y.matricula));
  tabela(`As viagens de ${mes}`, ['Data', 'Aeronave', 'Rota', 'Tipo', 'Horas'],
    viagens.length ? viagens.map(v => [dataBr(v.data), v.matricula, v.rota, TIPO_DA_VIAGEM[v.tipo] || v.tipo, duracao(v.minutos)]) : [[{ content: 'Nenhuma viagem no mês.', colSpan: 5 }]],
    { columnStyles: { 4: { halign: 'right' } } });

  // O rodapé de cada página: a marca e a página
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFontSize(8); doc.setTextColor(90);
    doc.text(`${MARCA.nome} · ${r.proprietario.nome} · ${mes}${demonstracao ? ' · dados fictícios' : ''}`, 14, 289);
    doc.text(`Página ${i} de ${paginas}`, 196, 289, { align: 'right' });
  }
  doc.save(nomeDoPdf(r));
  return true;
}
