// As contas da gestão de aeronaves, sem DOM (o Financeiro e os Fornecedores, protótipos): a situação de um lançamento,
// o mês de uma aeronave (o realizado contra o orçado por categoria, as horas e o custo por hora), a divisão entre os
// cotistas e o gasto com um fornecedor. O dinheiro é contado em centavos inteiros (a soma de numeric(12,2) em ponto
// flutuante erra no último centavo).
import { hojeEmSaoPaulo, primeiroDoMes, somarMeses } from '../datas.js';
import { utilizacaoNoMes } from './aeronaves.js';

export const centavosDe = valor => Math.round(Number(valor) * 100);
const MOEDA = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
/** R$ de centavos: "R$ 48.500,00". */
export const reais = centavos => MOEDA.format(centavos / 100).replace(/\u00a0/g, ' ');

export const SITUACOES_DO_LANCAMENTO = Object.freeze({
  pago: 'Pago', 'a-reembolsar': 'A reembolsar pelo proprietário', 'a-pagar': 'A pagar', vencido: 'Vencido'
});

/**
 * A situação de um lançamento hoje. Pago: pago pelo proprietário, ou pago pelo operador e já reembolsado. A reembolsar:
 * o operador pagou e o proprietário ainda não devolveu. A pagar: não pago, vence hoje ou depois. Vencido: não pago,
 * venceu antes de hoje.
 */
export function situacaoDoLancamento(l, hoje) {
  if (l.pago_em) return l.pago_pelo_proprietario || l.reembolsado_em ? 'pago' : 'a-reembolsar';
  return l.vencimento < hoje ? 'vencido' : 'a-pagar';
}

/**
 * O mês (competencia: AAAA-MM-01) de uma aeronave: { porCategoria: [{ categoria, realizado, orcado }] na ordem das
 * categorias, realizado, orcado (centavos), minutos (voados no mês, calço a calço), custoPorHora (centavos, ou null sem
 * horas), extras (as viagens fora do programa do mês) }.
 */
export function resumoDoMes(tabelas, categorias, aeronave, competencia) {
  const doMes = linhas => linhas.filter(l => l.aeronave_id === aeronave && l.competencia === competencia);
  const lancamentos = doMes(tabelas.lancamentos), orcamentos = doMes(tabelas.orcamentos);
  const porCategoria = [...categorias].sort((a, b) => a.ordem - b.ordem).map(c => ({
    categoria: c.codigo,
    realizado: lancamentos.filter(l => l.categoria === c.codigo).reduce((s, l) => s + centavosDe(l.valor), 0),
    orcado: orcamentos.filter(o => o.categoria === c.codigo).reduce((s, o) => s + centavosDe(o.valor), 0)
  })).filter(c => c.realizado || c.orcado);
  const realizado = porCategoria.reduce((s, c) => s + c.realizado, 0);
  const orcado = porCategoria.reduce((s, c) => s + c.orcado, 0);
  const { minutos } = utilizacaoNoMes(tabelas, aeronave, competencia);
  // O mês de uma viagem: o da primeira perna em São Paulo (o banco devolve os instantes em UTC)
  const noMes = new Set(tabelas.pernas.filter(p => p.ordem === 1 && hojeEmSaoPaulo(new Date(p.partida_prevista)).slice(0, 7) === competencia.slice(0, 7)).map(p => p.viagem_id));
  const extras = tabelas.viagens.filter(v => v.aeronave_id === aeronave && v.situacao !== 'cancelado' && /^Viagem extra/.test(v.observacao || '') && noMes.has(v.id)).length;
  return { porCategoria, realizado, orcado, minutos, custoPorHora: minutos > 0 ? Math.round(realizado / (minutos / 60)) : null, extras };
}

/**
 * A divisão de um valor (centavos) pelas cotas ([{ nome, percentual }]): cada um com a parte inteira, e os centavos que
 * sobram para as maiores frações (a soma fecha com o total).
 */
export function dividirPelasCotas(total, cotas) {
  const partes = cotas.map(c => {
    const exata = (total * Number(c.percentual)) / 100;
    return { nome: c.nome, percentual: Number(c.percentual), centavos: Math.floor(exata), fracao: exata - Math.floor(exata) };
  });
  let sobra = total - partes.reduce((s, p) => s + p.centavos, 0);
  for (const p of [...partes].sort((a, b) => b.fracao - a.fracao)) {
    if (sobra <= 0) break;
    p.centavos++;
    sobra--;
  }
  return partes.map(({ nome, percentual, centavos }) => ({ nome, percentual, centavos }));
}

/** O gasto com um fornecedor nos últimos meses (o de hoje incluído), pela competência: [{ mes, centavos }], do mais antigo. */
export function gastoComOFornecedor(lancamentos, fornecedor, hoje, meses = 12) {
  const lista = Array.from({ length: meses }, (_, i) => somarMeses(primeiroDoMes(hoje), i - meses + 1));
  const porMes = new Map(lista.map(m => [m, 0]));
  for (const l of lancamentos) {
    if (l.fornecedor_id === fornecedor && porMes.has(l.competencia)) porMes.set(l.competencia, porMes.get(l.competencia) + centavosDe(l.valor));
  }
  return lista.map(mes => ({ mes, centavos: porMes.get(mes) }));
}
