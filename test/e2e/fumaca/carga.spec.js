// Fumaça: a carga. Um dia com 60 pedidos no modo compartilhado (64 alunos, a frota inteira, 40 INVAs): o tempo do motor (na
// página: "Atualizar a escala" até a resposta; fora dela: runAllocationEngine no dia gravado) e a resposta da página (abrir
// cada tela, a tarefa mais longa do navegador). Cada medida tem um orçamento com folga para a máquina do CI; as medidas
// vão para as anotações do teste (o relatório) e para a saída
import { performance } from 'node:perf_hooks';
import { test, expect, irPara, atualizarAEscala, aprovar, abrirEscala } from '../fixtures.js';
import { lerVoos } from '../telas/operacao.js';
import { CONTAS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, conferirInvariantes } from './mundo.js';
import { juntar } from '../../../js/dias.js';
import { runAllocationEngine } from '../../../js/engine.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

// Os orçamentos, em ms (as medidas locais ficam bem abaixo; ver o corpo do PR)
const ORCAMENTO = { atualizar: 4000, motorFora: 1500, tela: 2500, aprovar: 3000, tarefaMaisLonga: 2000 };

test('carga: 60 pedidos no modo compartilhado: o tempo do motor e a resposta da página cabem no orçamento', async ({ browser }) => {
  test.setTimeout(90_000);
  const servidor = servidorDoMundo({ estado: mundo({ alunos: 64 }), solicitacoes: pedidosDoDia(60) });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const o = operador.page;
  // As tarefas longas do navegador (mais de 50 ms), da página aberta em diante
  await o.evaluate(() => {
    window.__tarefas = [];
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__tarefas.push(e.duration); }).observe({ type: 'longtask', buffered: true });
  });
  const medidas = {};
  const medir = async (nome, passo) => { const t = performance.now(); await passo(); medidas[nome] = Math.round(performance.now() - t); };

  await medir('atualizar', () => atualizarAEscala(o));
  await medir('telaEscala', () => abrirEscala(o));
  const voos = await lerVoos(o);
  expect(voos.length).toBeGreaterThanOrEqual(50);
  await conferirInvariantes(o, fonte);
  for (const aba of ['age', 'proc', 'ins', 'rec', 'alu']) await medir(`tela-${aba}`, () => irPara(o, aba));
  await abrirEscala(o);
  await medir('aprovar', () => aprovar(o));
  await conferirInvariantes(o, fonte);

  // O motor fora da página, no dia gravado (a média de cinco rodadas)
  const estado = juntar(await fonte.cadastro(), await fonte.dia());
  const t = performance.now();
  for (let i = 0; i < 5; i++) runAllocationEngine(estado);
  medidas.motorFora = Math.round((performance.now() - t) / 5);
  medidas.tarefaMaisLonga = Math.round(Math.max(0, ...await o.evaluate(() => window.__tarefas)));
  medidas.voos = voos.length;

  test.info().annotations.push({ type: 'medidas', description: JSON.stringify(medidas) });
  console.log('carga (60 pedidos):', JSON.stringify(medidas));
  expect(medidas.atualizar, '"Atualizar a escala" com 60 pedidos').toBeLessThan(ORCAMENTO.atualizar);
  expect(medidas.motorFora, 'o motor no dia de 60 pedidos').toBeLessThan(ORCAMENTO.motorFora);
  expect(medidas.aprovar, 'aprovar a data').toBeLessThan(ORCAMENTO.aprovar);
  for (const [nome, ms] of Object.entries(medidas).filter(([n]) => n.startsWith('tela'))) expect(ms, `abrir ${nome}`).toBeLessThan(ORCAMENTO.tela);
  expect(medidas.tarefaMaisLonga, 'a tarefa mais longa do navegador').toBeLessThan(ORCAMENTO.tarefaMaisLonga);
  await fecharContas(operador);
});
