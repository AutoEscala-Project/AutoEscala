// Fumaça (C12): o Gestor na data aprovada de um dia de tamanho real, com um voo cancelado por meteorologia e voos em
// conflito (o INVA que não veio): ele percorre todas as telas, vê os mesmos voos que o Operador (os status, os conflitos e
// os cancelados) no Lista e no mapa, nenhum controle de edição aparece, e exporta o CSV, o PDF e a planilha. Nada é
// gravado (o servidor não recebe nenhuma chamada que grava da conta dele) e o Histórico não muda
import { readFileSync } from 'node:fs';
import { test, expect, irPara, atualizarAEscala, abrirEscala, aprovar, alternarVem, telasVisiveis, exportar } from '../fixtures.js';
import { lerVoos, lerMapa, lerAvisos, mudarStatus, controlesDeEdicao } from '../telas/operacao.js';
import { CONTAS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, comHistorico, semGravacoes, conferirInvariantes, FUNCOES_QUE_GRAVAM } from './mundo.js';

test.describe.configure({ timeout: 60_000 });

const foto = v => `${v.aluno} ${v.inicio}–${v.fim} ${v.recurso} ${v.instrutor} ${v.status} ${v.detalhe} ${v.conflito} ${v.cancelado} ${v.fixo}`;

test('(C12) o Gestor vê a data aprovada inteira (os cancelados, os conflitos) em todas as telas, sem nenhum controle de edição, e exporta CSV, PDF e planilha: nada é gravado', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(24) });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const o = operador.page;
  await comHistorico(fonte, () => atualizarAEscala(o));
  await abrirEscala(o);
  await comHistorico(fonte, () => aprovar(o));
  const aprovada = await lerVoos(o);
  await comHistorico(fonte, () => mudarStatus(o, aprovada[0].aluno, 'Cancelado', { motivo: 'Meteorologia' }));
  const naoVem = aprovada.find(v => v.fKey !== aprovada[0].fKey).instrutor;
  await comHistorico(fonte, () => alternarVem(o, Number(naoVem.slice(-2)), false));
  await abrirEscala(o);
  const doOperador = await lerVoos(o);
  expect(doOperador.some(v => v.conflito) && doOperador.some(v => v.cancelado)).toBe(true);
  const conflitosDoOperador = (await lerAvisos(o)).filter(a => a.grupo === 'conflitos').map(a => a.texto).sort();
  await conferirInvariantes(o, fonte);
  // (o Operador tem os controles: a conferência acha o que procura)
  const doOperadorNaEscala = await controlesDeEdicao(o);
  expect(doOperadorNaEscala.visiveis.length && doOperadorNaEscala.status).toBeGreaterThan(0);

  const gestor = await abrirConta(browser, servidor, CONTAS.gestor);
  const g = gestor.page;
  await semGravacoes(fonte, async () => {
    // Todas as telas dele, sem nenhum controle de edição
    for (const tela of await telasVisiveis(g)) {
      await irPara(g, tela);
      expect(await controlesDeEdicao(g), `a tela ${tela} do Gestor`).toEqual({ visiveis: [], status: 0 });
    }
    // A Escala: os mesmos voos, conflitos e cancelados do Operador; no mapa também
    await abrirEscala(g);
    expect((await lerVoos(g)).map(foto)).toEqual(doOperador.map(foto));
    expect((await lerAvisos(g)).filter(a => a.grupo === 'conflitos').map(a => a.texto).sort()).toEqual(conflitosDoOperador);
    const mapa = (await lerMapa(g, 'eq')).flatMap(l => l.barras.map(b => b.chave)).sort();
    expect(mapa).toEqual((await lerMapa(o, 'eq')).flatMap(l => l.barras.map(b => b.chave)).sort());
    expect(await controlesDeEdicao(g)).toEqual({ visiveis: [], status: 0 });
    // As exportações: o CSV tem uma linha por voo; o PDF e a planilha baixam
    await abrirEscala(g);
    const [csv] = await exportar(g, 'csv');
    const linhas = readFileSync(await csv.path(), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n\r?\n/)[0].split(/\r?\n/);
    expect(linhas.length - 1).toBe(doOperador.length);
    const [pdf] = await exportar(g, 'pdf');
    expect(readFileSync(await pdf.path()).subarray(0, 4).toString()).toBe('%PDF');
    const [planilha] = await exportar(g, 'xlsx');
    expect(readFileSync(await planilha.path()).subarray(0, 2).toString()).toBe('PK');
  }, { paginas: [g] });
  // Nem tentou: nenhuma chamada que grava saiu da conta do Gestor
  expect(servidor.requisicoes.filter(r => r.perfil === 'gestor' && FUNCOES_QUE_GRAVAM.includes(r.funcao))).toEqual([]);
  await fecharContas(gestor, operador);
});
