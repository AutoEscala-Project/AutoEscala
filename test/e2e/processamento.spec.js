// O Processamento (G2; modo local): a lista dos pedidos da data e dos voos sem pedido, com a situação de cada um ("em
// espera às 08:20 · 1º", N14), o detalhe só de leitura e as quatro ações ("Atualizar a escala", "Trazer de volta", "Pôr de
// volta na escala", "Recomeçar pelos pedidos"; sem a aprovação, Pedro, 30/11), cada uma respondendo como o N6
// pede: a linha de estado role="status" e o toast com o aluno e a data, o foco na linha, a linha marcada não só pela cor, 44
// px no toque. E as ações de Pedidos que mudam a escala na hora (o cancelado sai sozinho), o Gestor que só lê. O relógio dos
// testes está em 10/11/2026, 12:00 em São Paulo; a data aberta é amanhã, qua 11/11
import {
  test, expect, irPara, abrirComExemplo, registrarPedido, appPronto, AMANHA, abrirEscala, abrirHistorico, editarPelaLista, refazer, linhaDaLista, escolherPedido, confirmar, abrir, lerEscala, mudarData,
  linhaDoProcessamento, linhasDoProcessamento, situacaoNoProcessamento, escolherNoProcessamento, campoDoProcessamento, acaoDoProcessamento, acaoNaLinha, avisoDoProcessamento,
  botaoAtualizarAEscala, estadoDoProcessamento, contagemDoProcessamento, campoDoDetalhe, caixaDe
} from './fixtures.js';
import { documentosAtuais } from './supabase-falso.js';
import { aluno, cenario, instrutor } from '../helpers/montar.js';
import { gavetaDasRestricoes, restricoesPeloEditor } from './telas/restricoes.js';

const DATA = 'qua 11/11';
// Um pedido na agenda deste navegador (um Voo Local às 08:20 de amanhã, por padrão), do aluno dado; com as colunas da
// aprovação de antes (aprovado), que o app não lê mais
const pedido = (id, alunoId, extra = {}) => ({
  id, data: AMANHA, aluno: alunoId, aluno_nome: `Aluno ${alunoId}`, missao: 'Voo Local', janela: 'horario', horario: '08:20', horario2: null, horas: 1, recurso: 'C152',
  observacao: null, registrado_por: 'Maria', registrado_em: `2026-11-10T1${id % 10}:00:00.000Z`, conta: null, excecao: false, cancelada_em: null, cancelada_por: null,
  aprovada_em: '2026-11-10T15:00:00.000Z', aprovada_por: 'Operador', aprovacao_retirada_em: null, aprovacao_retirada_por: null, ...extra
});
// O pedido que nunca foi aprovado: é um pedido como os outros (Pedro, 30/11)
const semAprovacao = { aprovada_em: null, aprovada_por: null };
// As limitações do aluno que só pode às 08:20: sem lugar, ele espera o horário (sem elas, o motor o põe em outro)
const SO_AS_08_20 = { limitacoes: { horarios: [{ de: 500, ate: 510 }] } };
// Um pedido como a v1 o guardou: sem as colunas da aprovação (a conversão as acrescenta)
const COLUNAS_DA_APROVACAO = ['aprovada_em', 'aprovada_por', 'aprovacao_retirada_em', 'aprovacao_retirada_por'];
const pedidoDaV1 = (id, alunoId, extra = {}) => Object.fromEntries(Object.entries(pedido(id, alunoId, extra)).filter(([c]) => !COLUNAS_DA_APROVACAO.includes(c)));
// O registro do dia de um pedido: o aluno voa (ou não) com o pedido dele (solicitacao), às 08:20
const comPedido = (id, sol, extra = {}) => aluno(id, { p1: 500, p2: -1, jan: 'h500', solicitacao: sol, ...extra });

// Abre o app com o dia (os alunos, os instrutores e o que já está no dia: importadas) e os pedidos da agenda deste navegador
// (convertido: false, a agenda ainda não passou pela conversão dos pedidos de antes da aprovação, que o modo local faz na
// primeira leitura, como as migrações 20261129100000 e 20261129100100 no banco)
async function abrirComPedidos(page, { stu, ins = [instrutor(1, 9), instrutor(2, 9)], importadas = [], agenda = [], aprovacao = null, url = './', outrosDias = {}, convertido = true }) {
  const estado = cenario({ ins, stu });
  estado.importadas = importadas;
  if (aprovacao) estado.aprovacao = aprovacao;
  const { documentos: { cadastro }, dias } = documentosAtuais(estado, AMANHA);
  const docs = { acpm4_cadastro: cadastro, [`acpm4_dia_${AMANHA}`]: dias[AMANHA], acpm4_agenda: agenda, ...(convertido ? { acpm4_agenda_aprovacoes: '1', acpm4_agenda_aprovacoes_g: '1' } : {}) };
  // Outra data com o dia dela (os mesmos instrutores): { '2026-11-12': [alunos] }
  for (const [data, alunos] of Object.entries(outrosDias)) docs[`acpm4_dia_${data}`] = documentosAtuais(cenario({ ins, stu: alunos }), data).dias[data];
  await page.addInitScript(json => {
    if (localStorage.getItem('acpm4_cadastro')) return;
    for (const [chave, valor] of Object.entries(JSON.parse(json))) localStorage.setItem(chave, typeof valor === 'string' ? valor : JSON.stringify(valor));
  }, JSON.stringify(docs));
  await page.goto(url);
  await appPronto(page);
}
const diaGuardado = page => page.evaluate(d => JSON.parse(localStorage.getItem(`acpm4_dia_${d}`) || '{}'), AMANHA);
// O foco está no botão da linha da chave
const focoNaLinha = (page, chave) => expect(linhaDoProcessamento(page, chave).locator('.lista-botao')).toBeFocused();
// A resposta do N6: a linha de estado e o toast, com o aluno e a data
async function respondeu(page, texto) {
  await expect(estadoDoProcessamento(page)).toHaveText(`${texto} · ${DATA}`);
  await expect(estadoDoProcessamento(page)).toHaveAttribute('role', 'status');
  await expect(page.locator('#toast-box')).toContainText(`${texto} · ${DATA}.`);
}
// O botão tem 44 px no toque (o celular, 390 px), medido à vista: o detalhe é desenhado de novo logo depois do clique na
// linha (caixaDe)
async function alvoDeToque(locator) {
  const caixa = await caixaDe(locator);
  expect(caixa.height).toBeGreaterThanOrEqual(44);
  expect(caixa.width).toBeGreaterThanOrEqual(44);
}

test.describe('O Processamento', () => {
  // linha-fix-polimento-da-tela (Pedro, 28/11): a barra como a de Pedidos: a busca e o "Mais" numa fileira; os filtros na de
  // baixo, da mesma altura, todos da mesma largura e de ponta a ponta da coluna (revisão do polimento: o "Mais" ficava
  // sozinho numa fileira, e os filtros, cada um de uma largura)
  test('a barra: a busca e o "Mais" em cima, os filtros embaixo, da mesma altura, da mesma largura e alinhados', async ({ page }) => {
    for (const largura of [1280, 390]) {
      await page.setViewportSize({ width: largura, height: 844 });
      await abrirComExemplo(page);
      await irPara(page, 'proc');
      const caixas = await page.locator('#s-proc .lista-barra').evaluate(barra => {
        const r = el => el.getBoundingClientRect().toJSON();
        return { busca: r(barra.querySelector('[data-flt="proc"]')), mais: r(barra.querySelector('#btn-mais-proc')), filtros: [...barra.querySelectorAll('.filtro-botao')].map(r) };
      });
      const meio = c => (c.top + c.bottom) / 2;
      expect(Math.abs(meio(caixas.busca) - meio(caixas.mais)), `${largura} px`).toBeLessThanOrEqual(1);
      expect(caixas.filtros.every(f => f.top >= caixas.busca.bottom), `${largura} px`).toBe(true);
      const altura = largura === 390 ? 44 : 36;
      expect(new Set([caixas.busca, caixas.mais, ...caixas.filtros].map(c => Math.round(c.height))), `${largura} px`).toEqual(new Set([altura]));
      // Os filtros da mesma largura, de ponta a ponta: da esquerda da busca à direita do "Mais"
      expect(new Set(caixas.filtros.map(f => Math.round(f.width))).size, `${largura} px: ${JSON.stringify(caixas.filtros.map(f => f.width))}`).toBe(1);
      for (const f of caixas.filtros) {
        expect(Math.abs(f.left - caixas.busca.left), `${largura} px`).toBeLessThanOrEqual(1);
        expect(Math.abs(f.right - caixas.mais.right), `${largura} px`).toBeLessThanOrEqual(1);
      }
    }
  });

  test('a lista, a contagem e "Atualizar a escala": os pedidos entram (também o que nunca foi aprovado), com a linha de estado, o toast e o foco na linha marcada', async ({ page }) => {
    await abrirComPedidos(page, {
      stu: [aluno(1000, { fly: false }), aluno(1001, { fly: false }), aluno(1002, { fly: false })],
      agenda: [pedido(1, 1000), pedido(2, 1001, { horario: '10:10' }), pedido(3, 1002, { ...semAprovacao, horario: '12:40' }),
        pedido(4, 1002, { cancelada_em: '2026-11-10T16:00:00.000Z', cancelada_por: 'Maria' })]
    });
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, 'p:1')).toHaveText('Entra com Atualizar a escala');
    await expect(situacaoNoProcessamento(page, 'p:3')).toHaveText('Entra com Atualizar a escala');
    // Sem marca no filtro da situação, os cancelados não aparecem
    await expect(linhaDoProcessamento(page, 'p:4')).toHaveCount(0);
    await expect(avisoDoProcessamento(page)).toContainText('3 pedidos fora da escala.');
    await expect(contagemDoProcessamento(page)).toHaveText('0 na escala · 0 fora');
    await botaoAtualizarAEscala(page).click();
    await respondeu(page, 'Escala atualizada: entraram Aluno 1000, Aluno 1001, Aluno 1002');
    await focoNaLinha(page, '1000_0_1');
    await expect(linhaDoProcessamento(page, '1000_0_1')).toHaveAttribute('data-recente', '');
    // Não só a cor: a barra à esquerda e "agora" depois do nome
    expect(await linhaDoProcessamento(page, '1000_0_1').locator('.lista-titulo').evaluate(el => getComputedStyle(el, '::after').content)).toBe('" · agora"');
    await expect(situacaoNoProcessamento(page, '1000_0_1')).toHaveText(/^Na escala 08:20–09:20 · .+ · Instrutor 0\d$/);
    await expect(contagemDoProcessamento(page)).toHaveText('3 na escala · 0 fora');
    await expect(avisoDoProcessamento(page)).toBeHidden();
    await expect.poll(async () => (await diaGuardado(page)).importadas).toEqual([1, 2, 3]);
    // O Histórico diz quem entrou
    await abrirHistorico(page);
    await expect(page.locator('#audit-log-list .audit-item', { hasText: 'Pedidos: Aluno 1000 entrou na escala' })).toHaveCount(1);
  });

  test('o pedido que espera o horário cheio: "em espera às 08:20 · 1º", com a lista do horário no detalhe e a mesma situação em Pedidos', async ({ page }) => {
    // Seis locais às 08:20 e o 7º registrado sem a confirmação (U3), que só pode às 08:20 (as limitações dele): ele espera
    const stu = [1, 2, 3, 4, 5, 6, 7].map(n => comPedido(1000 + n, n, n === 7 ? SO_AS_08_20 : {}));
    await abrirComPedidos(page, {
      stu, ins: [1, 2, 3, 4, 5, 6, 7].map(id => instrutor(id, 9)), importadas: [1, 2, 3, 4, 5, 6, 7],
      agenda: [1, 2, 3, 4, 5, 6, 7].map(n => pedido(n, 1000 + n))
    });
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, '1007_0_1')).toHaveText('Em espera às 08:20 · 1º');
    await expect(situacaoNoProcessamento(page, '1007_0_1')).not.toContainText('Não coube');
    await escolherNoProcessamento(page, '1007_0_1');
    await expect(campoDoProcessamento(page, 'Lista de espera')).toHaveText('08:20: 1º Aluno 1007');
    await expect(contagemDoProcessamento(page)).toHaveText('6 na escala · 1 fora · 1 em espera');
    await irPara(page, 'age');
    await expect(linhaDaLista(page, 7)).toContainText('Em espera às 08:20 · 1º');
    await escolherPedido(page, 7);
    await expect(page.locator('#det-age')).toContainText('Em espera às 08:20 · 1º');
  });

  test('"Pôr de volta na escala" e "Trazer de volta" na linha: o voo volta, com a resposta do N6; 44 px no toque', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrirComPedidos(page, {
      stu: [comPedido(1000, 1, { fly: false }), aluno(1001, { fly: false })], importadas: [1, 2],
      agenda: [pedido(1, 1000), pedido(2, 1001, { horario: '10:10' })]
    });
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, '1000_0_1')).toHaveText('Tirado da escala nesta data');
    await expect(situacaoNoProcessamento(page, 'p:2')).toHaveText('Tirado desta data antes: Trazer de volta');
    await alvoDeToque(acaoNaLinha(page, '1000_0_1'));
    await alvoDeToque(acaoNaLinha(page, 'p:2'));
    await alvoDeToque(page.locator('#btn-mais-proc'));
    await acaoNaLinha(page, '1000_0_1').click();
    await respondeu(page, 'De volta à escala: Aluno 1000 (Voo Local)');
    await focoNaLinha(page, '1000_0_1');
    await expect(situacaoNoProcessamento(page, '1000_0_1')).toHaveText(/^Na escala 08:20/);
    await acaoNaLinha(page, 'p:2').click();
    await respondeu(page, 'Trazido de volta: Aluno 1001 (Voo Local)');
    await focoNaLinha(page, '1001_0_1');
    await expect(situacaoNoProcessamento(page, '1001_0_1')).toHaveText(/^Na escala 10:10/);
    await expect.poll(async () => { const d = await diaGuardado(page); return [d.pedidos[1000].fly, d.pedidos[1001].solicitacao, [...d.importadas].sort()]; }).toEqual([true, 2, [1, 2]]);
  });

  // Pedro, 30/11: "Make pedidos editable". O pedido editado depois de entrar no dia (em outro computador, ou com a escala
  // ainda não lida): a linha diz quem editou e que o voo muda com "Atualizar a escala", o aviso do alto o conta, o detalhe
  // diz "Editado por" (no lugar de "Aprovado por"); "Atualizar a escala" leva ao voo o horário e a duração editados. Sem a
  // aprovação, nada de "Aprovar pedido" nem "Tirar da escala"
  test('o pedido editado depois de entrar: "muda com Atualizar a escala", o aviso conta os editados, "Editado por" no detalhe; atualizada, o voo muda', async ({ page }) => {
    await abrirComPedidos(page, {
      stu: [comPedido(1000, 1)], importadas: [1],
      agenda: [pedido(1, 1000, { ...semAprovacao, horario: '10:10', horas: 1.5, editada_em: '2026-11-10T15:30:00.000Z', editada_por: 'Júlia' })]
    });
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, '1000_0_1')).toHaveText('Pedido editado por Júlia: muda com Atualizar a escala');
    await expect(avisoDoProcessamento(page)).toContainText('1 pedido editado');
    await escolherNoProcessamento(page, '1000_0_1');
    await expect(campoDoProcessamento(page, 'Editado por')).toHaveText('Júlia');
    await expect(campoDoProcessamento(page, 'Aprovado por')).toHaveCount(0);
    await expect(acaoDoProcessamento(page, 'aprovar')).toHaveCount(0);
    await expect(acaoDoProcessamento(page, 'tirar')).toHaveCount(0);
    // (a resposta na linha de estado é um achado no app, js/eventos/processamento.js: com só o pedido
    // editado, ela diz "Nada a atualizar na escala", embora a escala mude e seja gravada)
    await botaoAtualizarAEscala(page).click();
    await expect(estadoDoProcessamento(page)).not.toBeEmpty();
    await expect(situacaoNoProcessamento(page, '1000_0_1')).toHaveText(/^Na escala 10:10–11:40/);
    await expect.poll(async () => { const r = (await diaGuardado(page)).pedidos[1000]; return [r.jan, r.nb, r.edicao]; }).toEqual(['h610', 1.5, '2026-11-10T15:30:00.000Z']);
    await expect(avisoDoProcessamento(page)).toBeHidden();
    await abrirHistorico(page);
    await expect(page.locator('#audit-log-list .audit-item', { hasText: 'Pedidos: pedido de Aluno 1000 editado por Júlia (Voo Local · às 10:10 · 1,5 h)' })).toHaveCount(1);
  });

  // Sem a aprovação, o pedido da secretaria vai para a escala como o de todos: o Processamento não tem o grupo nem o filtro
  // "Aguardando aprovação", e a contagem do alto não os conta
  test('sem aprovação: o pedido que nunca foi aprovado "Entra com Atualizar a escala"; nada de "Aguardando aprovação" nos grupos, no filtro e na contagem', async ({ page }) => {
    await abrirComPedidos(page, { stu: [aluno(1000, { fly: false })], agenda: [pedido(1, 1000, { ...semAprovacao, conta: 'Secretaria de Teste' })] });
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, 'p:1')).toHaveText('Entra com Atualizar a escala');
    await expect(page.locator('#s-proc')).not.toContainText('Aguardando aprovação');
    await expect(page.locator('#s-proc option, #s-proc [role="option"], #s-proc label', { hasText: 'Aguardando aprovação' })).toHaveCount(0);
    await expect(contagemDoProcessamento(page)).toHaveText('0 na escala · 0 fora');
    await escolherNoProcessamento(page, 'p:1');
    await expect(acaoDoProcessamento(page, 'aprovar')).toHaveCount(0);
    await expect(campoDoProcessamento(page, 'Aprovado por')).toHaveCount(0);
    await botaoAtualizarAEscala(page).click();
    await respondeu(page, 'Escala atualizada: entrou Aluno 1000');
    await expect(campoDoProcessamento(page, 'Situação')).toHaveText(/^Na escala 08:20/);
  });

  test('"Recomeçar pelos pedidos": a frase do que vai acontecer, a confirmação e a resposta', async ({ page }) => {
    await abrirComPedidos(page, {
      stu: [aluno(1000, { mis: 'IFR', eq: 'C172', p1: 610 }), aluno(1001, { fly: false })],
      agenda: [pedido(1, 1001)]
    });
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, '1000_0_1')).toHaveText(/^Na escala/);
    await page.locator('#btn-mais-proc').click();
    await page.locator('#proc-recomecar').click();
    await expect(page.locator('#proc-recomecar-frase')).toHaveText('Recomeçar a data (1 sem pedido saiu, 1 entrou)');
    await page.locator('#proc-recomecar').click();
    await respondeu(page, 'Escala recomeçada (1 sem pedido saiu, 1 entrou): saiu Aluno 1000; entrou Aluno 1001');
    await expect(linhaDoProcessamento(page, '1000_0_1')).toHaveCount(0);
    await expect(situacaoNoProcessamento(page, '1001_1_1')).toHaveText(/^Na escala 08:20/);
  });

  test('Pedidos: registrar põe na escala na hora (sem aprovação); cancelar tira o voo sozinho (−1 passo)', async ({ page }) => {
    await abrirComPedidos(page, { stu: [aluno(1000, { fly: false })] });
    await irPara(page, 'age');
    await registrarPedido(page, { aluno: 'Aluno 1000', horario: '08:20' });
    await expect(page.locator('#toast-box')).toContainText('Pedido registrado: Aluno 1000 na escala 08:20.');
    await expect.poll(async () => (await diaGuardado(page)).pedidos[1000].fly).toBe(true);
    const { id } = (await page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_agenda')))).at(-1);
    await escolherPedido(page, id);
    await confirmar(page, '#det-age-cancelar');
    await expect(page.locator('#toast-box')).toContainText('Pedido cancelado. Aluno 1000 saiu da escala.');
    await expect.poll(async () => { const d = await diaGuardado(page); return [d.pedidos[1000].fly, d.importadas]; }).toEqual([false, []]);
    await irPara(page, 'proc');
    await expect(avisoDoProcessamento(page)).toBeHidden();
  });

  test('o Gestor lê a lista, o aviso e o detalhe como texto, sem as ações', async ({ page }) => {
    await abrirComPedidos(page, {
      stu: [comPedido(1000, 1, { fly: false }), aluno(1001, { fly: false })], importadas: [1], agenda: [pedido(1, 1000), pedido(2, 1001)], url: './?role=gestor'
    });
    await irPara(page, 'proc');
    await expect(avisoDoProcessamento(page)).toHaveText('1 pedido fora da escala: um Operador atualiza a escala.');
    await expect(botaoAtualizarAEscala(page)).toHaveCount(0);
    await expect(acaoNaLinha(page, '1000_0_1')).toHaveCount(0);
    await escolherNoProcessamento(page, '1000_0_1');
    await expect(acaoDoProcessamento(page, 'por-de-volta')).toHaveCount(0);
    await expect(campoDoProcessamento(page, 'Situação')).toHaveText('Tirado da escala nesta data');
  });

  test('"Pôr de volta" também pela Escala: o "✕" tira o voo, e a gaveta das restrições aberta pela Escala o põe de volta depois da pergunta', async ({ page }) => {
    await abrirComPedidos(page, { stu: [comPedido(1000, 1)], importadas: [1], agenda: [pedido(1, 1000)] });
    await abrirEscala(page);
    await editarPelaLista(page, '1000_0_1');
    await restricoesPeloEditor(page, 1000);
    // O "✕" do voo, na Lista: a pergunta da escala não aprovada (R6)
    await page.locator('#out button.x[data-act="rm-fly"][data-id="1000"]').dispatchEvent('click');
    await refazer(page);
    await expect(gavetaDasRestricoes(page)).toContainText('Fora da escala nesta data (tirado da escala)');
    await gavetaDasRestricoes(page).locator('[data-act="por-de-volta"]').click();
    await refazer(page);
    await expect(page.locator('#toast-box')).toContainText(`De volta à escala: Aluno 1000 (Voo Local) · ${DATA}.`);
    await expect.poll(async () => (await diaGuardado(page)).pedidos[1000].fly).toBe(true);
    // O botão sai com a gaveta redesenhada: o foco vai para a situação nova do voo na gaveta, não para o body (a revisão)
    await expect(gavetaDasRestricoes(page).locator('.restricoes-situacao')).toBeFocused();
    await expect(gavetaDasRestricoes(page).locator('.restricoes-situacao')).toContainText('Na escala:');
  });

  test('na escala aprovada, "Pôr de volta" devolve o voo ao pino dele, sem o motor e sem pergunta', async ({ page }) => {
    await abrirComPedidos(page, {
      stu: [comPedido(1000, 1, { fly: false })], importadas: [1], agenda: [pedido(1, 1000)],
      aprovacao: { em: '2026-11-10T18:00:00.000Z', por: 'Operador' }
    });
    await page.evaluate(d => {
      const dia = JSON.parse(localStorage.getItem(`acpm4_dia_${d}`));
      dia.fixos = { '1000_0_1': { a: 610, b: 670, r: 'PP-LJV', insId: 2 } };
      localStorage.setItem(`acpm4_dia_${d}`, JSON.stringify(dia));
    }, AMANHA);
    await page.reload();
    await appPronto(page);
    await irPara(page, 'proc');
    await acaoNaLinha(page, '1000_0_1').click();
    await respondeu(page, 'De volta à escala: Aluno 1000 (Voo Local)');
    await expect(situacaoNoProcessamento(page, '1000_0_1')).toHaveText('Na escala 10:10–11:10 · PP-LJV · Instrutor 02');
  });
});

// A revisão do G2: o detalhe aberto segue o pedido que mudou de chave; o "Mais" à vista; a marca e a linha de estado de uma
// data não passam para outra; a resposta diz onde o voo ficou (em espera); a gaveta não perde o foco; as buscas sem acentos
test.describe('O Processamento: a revisão', () => {
  for (const largura of [1280, 390]) {
    test(`${largura} px: "Trazer de volta" no detalhe: o detalhe segue o pedido, que ganhou um voo (nada de "saiu do cadastro")`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 844 });
      await abrirComPedidos(page, { stu: [aluno(1001, { fly: false })], importadas: [2], agenda: [pedido(2, 1001, { horario: '10:10' })] });
      await irPara(page, 'proc');
      await escolherNoProcessamento(page, 'p:2');
      await acaoDoProcessamento(page, 'trazer').click();
      await expect(page.locator('#toast-box')).toContainText(`Trazido de volta: Aluno 1001 (Voo Local) · ${DATA}.`);
      await expect(campoDoProcessamento(page, 'Situação')).toHaveText(/^Na escala 10:10/);
      await expect(page.locator('#det-proc')).not.toContainText('saiu do cadastro');
      await expect(page.locator('#anuncio')).not.toContainText('saiu do cadastro');
      await expect(page).toHaveURL(/#\/proc\/1001_0_1$/);
      if (largura === 1280) await focoNaLinha(page, '1001_0_1');
      else {
        await expect(page.locator('#s-proc')).toHaveAttribute('data-vendo', 'detalhe');
        await expect(page.locator('#det-proc')).toBeFocused();
      }
    });
  }

  test('"Atualizar a escala" com o detalhe do pedido aberto: o detalhe segue o pedido', async ({ page }) => {
    await abrirComPedidos(page, { stu: [aluno(1000, { fly: false })], agenda: [pedido(1, 1000)] });
    await irPara(page, 'proc');
    await escolherNoProcessamento(page, 'p:1');
    await botaoAtualizarAEscala(page).click();
    await respondeu(page, 'Escala atualizada: entrou Aluno 1000');
    await expect(campoDoProcessamento(page, 'Situação')).toHaveText(/^Na escala 08:20/);
    await expect(page.locator('#det-proc')).not.toContainText('saiu do cadastro');
    await expect(page.locator('#anuncio')).not.toContainText('saiu do cadastro');
  });

  // O ensaio do lançamento (01/12): os pedidos da v1 (sem as colunas da aprovação, que a conversão acrescenta) e os
  // aprovados por "importação anterior". Sem a aprovação (Pedro, 30/11), são pedidos como os outros: Pedidos diz quem os
  // registrou, e o Processamento não tem mais "Aprovado por"
  test('os pedidos da v1 e os aprovados pela conversão ("importação anterior") são pedidos como os outros: "Registrado por", sem "Aprovado por"', async ({ page }) => {
    await abrirComPedidos(page, {
      stu: [comPedido(1000, 1), aluno(1001, { fly: false }), aluno(1002, { fly: false }), comPedido(1003, 4, { p1: 560, jan: 'h560' })], importadas: [1, 4], convertido: false,
      // 1: importado e levado pelo registro do aluno; 2: não importado, de amanhã; 3: já com as colunas, aprovado pelo
      // Operador; 4: aprovado pela importação e cancelado depois, ainda voando
      agenda: [pedidoDaV1(1, 1000), pedidoDaV1(2, 1001, { horario: '10:10' }), pedido(3, 1002, { horario: '12:40' }),
        pedido(4, 1003, { horario: '09:20', aprovada_por: 'importação anterior', cancelada_em: '2026-11-10T16:00:00.000Z', cancelada_por: 'Maria' })]
    });
    await irPara(page, 'age');
    await expect(linhaDaLista(page, 1).locator('.lista-l3')).toHaveText(/^Registrado por Maria (às|em) /);
    await expect(linhaDaLista(page, 2)).toContainText('Registrado por Maria');
    await expect(linhaDaLista(page, 2)).toContainText('Entra com Atualizar a escala');
    await expect(linhaDaLista(page, 3)).toContainText('Registrado por Maria');
    await expect(page.locator('#age')).not.toContainText('Aprovado por');
    await escolherPedido(page, 1);
    await expect(campoDoDetalhe(page, 'Situação')).toHaveText(/^Registrado por Maria em 10\/11 /);
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, 'p:2')).toHaveText('Entra com Atualizar a escala');
    await expect(situacaoNoProcessamento(page, 'p:3')).toHaveText('Entra com Atualizar a escala');
    for (const chave of ['1000_0_1', 'p:3', '1003_0_1']) {
      await escolherNoProcessamento(page, chave);
      await expect(campoDoProcessamento(page, 'Aprovado por')).toHaveCount(0);
    }
  });

  for (const [largura, altura] of [[1280, 800], [390, 844], [375, 812]]) {
    test(`${largura} px: o "Mais" abre à vista, com a frase de "Recomeçar pelos pedidos"`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      await abrirComPedidos(page, { stu: [aluno(1000, { fly: false })], agenda: [pedido(1, 1000)] });
      await irPara(page, 'proc');
      await page.locator('#btn-mais-proc').click();
      await page.locator('#proc-recomecar').click();
      await expect(page.locator('#proc-recomecar-frase')).not.toBeEmpty();
      for (const el of ['#menu-mais-proc', '#proc-recomecar', '#proc-recomecar-frase']) {
        const caixa = await caixaDe(page.locator(el));
        expect(caixa.x, el).toBeGreaterThanOrEqual(0);
        expect(caixa.x + caixa.width, el).toBeLessThanOrEqual(largura);
      }
    });
  }

  test('a marca "agora" e a linha de estado ficam na data da ação: em outra data, a linha da mesma chave não é marcada', async ({ page }) => {
    await abrirComPedidos(page, {
      stu: [comPedido(1000, 1, { fly: false })], importadas: [1], agenda: [pedido(1, 1000)], outrosDias: { '2026-11-12': [aluno(1000)] }
    });
    await irPara(page, 'proc');
    await acaoNaLinha(page, '1000_0_1').click();
    await respondeu(page, 'De volta à escala: Aluno 1000 (Voo Local)');
    await expect(linhaDoProcessamento(page, '1000_0_1')).toHaveAttribute('data-recente', '');
    await mudarData(page, '2026-11-12');
    await expect(situacaoNoProcessamento(page, '1000_0_1')).toHaveText(/^Na escala/);
    await expect(linhaDoProcessamento(page, '1000_0_1')).not.toHaveAttribute('data-recente', '');
    await expect(estadoDoProcessamento(page)).toBeEmpty();
    await mudarData(page, AMANHA);
    await expect(linhaDoProcessamento(page, '1000_0_1')).not.toHaveAttribute('data-recente', '');
  });

  // Seis locais às 08:20 (o limite) e um 7º que espera (preso às 08:20 pelas limitações)
  const sete = [1, 2, 3, 4, 5, 6, 7];
  test('"Pôr de volta" de um voo que o motor deixa na lista de espera: a resposta diz "em espera às 08:20 · 2º"', async ({ page }) => {
    await abrirComPedidos(page, {
      stu: [...sete.map(n => comPedido(1000 + n, n, n === 7 ? SO_AS_08_20 : {})), comPedido(1010, 10, { fly: false, ...SO_AS_08_20 })], ins: sete.map(id => instrutor(id, 9)),
      importadas: [...sete, 10], agenda: [...sete.map(n => pedido(n, 1000 + n)), pedido(10, 1010)]
    });
    await irPara(page, 'proc');
    await acaoNaLinha(page, '1010_0_1').click();
    await respondeu(page, 'Posto de volta: Aluno 1010 (Voo Local), em espera às 08:20 · 2º');
    await expect(situacaoNoProcessamento(page, '1010_0_1')).toHaveText('Em espera às 08:20 · 2º');
  });

  test('"Atualizar a escala" com sete locais às 08:20: a resposta separa os que entraram do que ficou em espera', async ({ page }) => {
    // O 7º só pode às 08:20 (as limitações dele): sem elas, ele iria para outro horário
    await abrirComPedidos(page, { stu: sete.map(n => aluno(1000 + n, { fly: false }, n === 7 ? SO_AS_08_20 : {})), ins: sete.map(id => instrutor(id, 9)), agenda: sete.map(n => pedido(n, 1000 + n)) });
    await irPara(page, 'proc');
    await botaoAtualizarAEscala(page).click();
    await respondeu(page, 'Escala atualizada: entraram Aluno 1001, Aluno 1002, Aluno 1003 e mais 3; ficou em espera Aluno 1007');
    await expect(situacaoNoProcessamento(page, '1007_0_1')).toHaveText('Em espera às 08:20 · 1º');
  });

  test('"Pôr de volta na escala" na gaveta aberta pelo Processamento: a linha de estado responde e o foco fica na gaveta', async ({ page }) => {
    await abrirComPedidos(page, { stu: [comPedido(1000, 1, { fly: false })], importadas: [1], agenda: [pedido(1, 1000)] });
    await irPara(page, 'proc');
    await escolherNoProcessamento(page, '1000_0_1');
    await acaoDoProcessamento(page, 'restricoes').click();
    await gavetaDasRestricoes(page).locator('[data-act="por-de-volta"]').focus();
    await page.keyboard.press('Enter');
    await respondeu(page, 'De volta à escala: Aluno 1000 (Voo Local)');
    await expect(gavetaDasRestricoes(page).locator('.restricoes-situacao')).toBeFocused();
    await expect(gavetaDasRestricoes(page).locator('.restricoes-situacao')).toContainText('Na escala:');
  });

  // As buscas do Processamento, da Escala (o aluno, o instrutor ou a missão) e do BI acham o nome sem os acentos e sem
  // diferença de maiúsculas (eram testadas pela Demanda)
  test('as buscas do Processamento, da Escala e do BI acham o nome sem acentos', async ({ page }) => {
    const estado = cenario({ ins: [instrutor(1, 9, { nm: 'Ângelo Brandão' }), instrutor(2, 9)], stu: [aluno(1000, {}, { nm: 'João Conceição' }), aluno(1001)] });
    await abrir(page, { estado });
    await irPara(page, 'proc');
    await expect(linhasDoProcessamento(page)).toHaveCount(2);
    await page.locator('#flt-proc').fill('joao conceicao');
    await expect(linhasDoProcessamento(page)).toHaveCount(1);
    await expect(linhasDoProcessamento(page)).toHaveAttribute('data-proc', '1000_0_1');
    await page.locator('#flt-proc').fill('JOÃO');
    await expect(linhasDoProcessamento(page)).toHaveCount(1);
    await page.locator('#flt-proc').fill('');

    // As linhas dos voos (sem a do horário)
    await abrirEscala(page);
    const voos = async () => (await lerEscala(page)).linhas.filter(l => l.includes(' | '));
    expect(await voos()).toHaveLength(2);
    await page.locator('#flt-esc-q').fill('conceicao');
    await expect.poll(async () => (await voos()).map(l => l.includes('| João Conceição |'))).toEqual([true]);
    await page.locator('#flt-esc-q').fill('angelo brandao');
    await expect.poll(async () => (await voos()).map(l => l.includes('| Ângelo Brandão |'))).toEqual([true]);
    await page.locator('#flt-esc-q').fill('');

    await irPara(page, 'analise');
    const noBI = page.locator('#bi-content [data-bi="ins"] tbody tr');
    await expect(noBI).toHaveCount(2);
    await page.locator('#bi-flt-ins').fill('angelo');
    await expect(noBI).toHaveCount(1);
    await expect(noBI).toContainText('Ângelo Brandão');
  });
});

// A revisão do G2 (#114): "Recomeçar pelos pedidos" não tem "↶", e só age na data em que foi armado, com os pedidos, os
// resultados e os programas lidos
test.describe('As ações só valem na data e com os dados lidos', () => {
  const OUTRA = '2026-11-12';
  const voando = id => aluno(id, { mis: 'IFR', eq: 'C172', p1: 610 });
  const abrirData = (page, data) => page.evaluate(async d => { const { carregarData } = await import('./js/actions.js'); await carregarData(d); }, data);
  const dataAberta = page => page.evaluate(async () => { const { DATA } = await import('./js/state.js'); return DATA; });
  const voam = page => page.evaluate(async () => { const { S } = await import('./js/state.js'); return S.stu.filter(a => a.fly).map(a => a.id); });
  const botao = page => page.locator('#proc-recomecar');
  const frase = page => page.locator('#proc-recomecar-frase');
  // A leitura dos pedidos passa a falhar, sem perder a lista lida antes
  const falharALeitura = page => page.evaluate(async () => {
    const { ApiClient } = await import('./js/storage.js');
    ApiClient.agenda = () => Promise.reject(new TypeError('Failed to fetch'));
  });

  test('armado numa data, o segundo acionamento em outra só arma: nada recomeça, e a frase é a da data aberta', async ({ page }) => {
    await abrirComPedidos(page, { stu: [voando(1000), voando(1001)], outrosDias: { [OUTRA]: [voando(1000), aluno(1001, { fly: false })] } });
    await irPara(page, 'proc');
    await page.locator('#btn-mais-proc').click();
    await botao(page).click();
    await expect(frase(page)).toHaveText('Recomeçar a data (2 sem pedido saíram)');
    // A troca e o acionamento numa tarefa só, dentro dos 3,5 s
    const estado = await page.evaluate(async outra => {
      const { carregarData } = await import('./js/actions.js');
      const b = document.querySelector('#proc-recomecar'), f = document.querySelector('#proc-recomecar-frase');
      const armado = b.dataset.arm;
      await carregarData(outra);
      const depois = [b.textContent, f.textContent];
      b.click();
      return [armado, depois, [b.textContent, f.textContent]];
    }, OUTRA);
    expect(await dataAberta(page)).toBe(OUTRA);
    expect(await voam(page)).toEqual([1000]);
    expect(estado).toEqual(['1', ['Recomeçar pelos pedidos', ''], ['Confirmar: recomeçar a data', 'Recomeçar a data (1 sem pedido saiu)']]);
  });

  test('sem trocar a data, o segundo acionamento recomeça (o controle)', async ({ page }) => {
    await abrirComPedidos(page, { stu: [voando(1000)] });
    await irPara(page, 'proc');
    await page.locator('#btn-mais-proc').click();
    await botao(page).click();
    await botao(page).click();
    expect(await voam(page)).toEqual([]);
  });

  test('"Recomeçar" com a última leitura dos pedidos com erro não recomeça', async ({ page }) => {
    await abrirComPedidos(page, { stu: [voando(1000), aluno(1001, { fly: false })], agenda: [pedido(1, 1001)] });
    await irPara(page, 'proc');
    await falharALeitura(page);
    await page.evaluate(async () => { const { lerSolicitacoesDaData } = await import('./js/solicitacoes-da-data.js'); await lerSolicitacoesDaData(); });
    await page.locator('#btn-mais-proc').click();
    await botao(page).click();
    await expect(frase(page)).toHaveText('Os pedidos desta data não foram lidos: clique em “Tentar de novo” em Pedidos.');
    await expect(botao(page)).toHaveText('Recomeçar pelos pedidos');
    expect(await voam(page)).toEqual([1000]);
  });

  // Armado com tudo lido, o segundo acionamento confere de novo
  test('"Recomeçar" armado, e a leitura seguinte falha: nada recomeça, e o botão desarma', async ({ page }) => {
    await abrirComPedidos(page, { stu: [voando(1000)] });
    await irPara(page, 'proc');
    await page.locator('#btn-mais-proc').click();
    await botao(page).click();
    await falharALeitura(page);
    await page.evaluate(async () => {
      const { lerSolicitacoesDaData } = await import('./js/solicitacoes-da-data.js');
      await lerSolicitacoesDaData();
      document.querySelector('#proc-recomecar').click();
    });
    await expect(frase(page)).toHaveText('Os pedidos desta data não foram lidos: clique em “Tentar de novo” em Pedidos.');
    await expect(botao(page)).toHaveText('Recomeçar pelos pedidos', { timeout: 1000 });
    expect(await voam(page)).toEqual([1000]);
  });

  for (const [parte, texto] of [['resultados', 'Os resultados dos cursos não foram lidos: clique em “Tentar de novo” no aviso do alto.'], ['cursos', 'Os programas dos cursos não foram lidos: clique em “Tentar de novo” no aviso do alto.']]) {
    test(`"Recomeçar" sem os dados (${parte}) diz o que falta e não arma`, async ({ page }) => {
      await abrirComPedidos(page, { stu: [voando(1000)] });
      await irPara(page, 'proc');
      await page.evaluate(async p => { const { S } = await import('./js/state.js'); S.indisponiveis = [p]; }, parte);
      await page.locator('#btn-mais-proc').click();
      await botao(page).click();
      await expect(frase(page)).toHaveText(texto);
      await expect(botao(page)).toHaveText('Recomeçar pelos pedidos');
    });
  }

  test('"Atualizar a escala": a resposta "mudou" que chega com outra data aberta não volta para a de antes', async ({ page }) => {
    await abrirComPedidos(page, { stu: [aluno(1000, { fly: false })], agenda: [pedido(1, 1000)], outrosDias: { [OUTRA]: [voando(1000)] } });
    await irPara(page, 'proc');
    await page.evaluate(async amanha => {
      const { ApiClient } = await import('./js/storage.js');
      ApiClient.diaMudou = data => (data === amanha ? new Promise(r => { window.responder = r; }) : Promise.resolve(false));
    }, AMANHA);
    await botaoAtualizarAEscala(page).click();
    await expect.poll(() => page.evaluate(() => typeof window.responder)).toBe('function');
    await abrirData(page, OUTRA);
    await page.evaluate(() => window.responder(true));
    await expect(page.locator('#toast-box')).toContainText('A data mudou durante a atualização da escala: nada foi gravado.');
    expect(await dataAberta(page)).toBe(OUTRA);
  });

  test('Pedidos: cancelado com a releitura falhando, a resposta não diz que o voo saiu: pede "Atualizar a escala"', async ({ page }) => {
    await abrirComPedidos(page, { stu: [comPedido(1000, 1)], importadas: [1], agenda: [pedido(1, 1000)] });
    await irPara(page, 'age');
    await escolherPedido(page, 1);
    await falharALeitura(page);
    await confirmar(page, '#det-age-cancelar');
    await expect(page.locator('#toast-box')).toContainText('O voo continua na escala até “Atualizar a escala”, no Processamento.');
    expect(await voam(page)).toEqual([1000]);
  });

  // Os menores da revisão do #129
  test('a frase da recusa sai quando a leitura dá certo, e fica enquanto ela falha', async ({ page }) => {
    await abrirComPedidos(page, { stu: [voando(1000), aluno(1001, { fly: false })], agenda: [pedido(1, 1001)] });
    await irPara(page, 'proc');
    const ler = falha => page.evaluate(async f => {
      const { ApiClient } = await import('./js/storage.js');
      const { lerSolicitacoesDaData } = await import('./js/solicitacoes-da-data.js');
      if (!window.agendaDeVerdade) window.agendaDeVerdade = ApiClient.agenda;
      ApiClient.agenda = f ? () => Promise.reject(new TypeError('Failed to fetch')) : window.agendaDeVerdade;
      await lerSolicitacoesDaData();
    }, falha);
    await ler(true);
    await page.locator('#btn-mais-proc').click();
    await botao(page).click();
    await expect(frase(page)).toContainText('Os pedidos desta data não foram lidos');
    await ler(true);
    await expect(frase(page), 'o controle').toContainText('Os pedidos desta data não foram lidos');
    await ler(false);
    await expect(frase(page)).toHaveText('');
  });

  for (const outra of [false, true]) {
    test(`"Atualizar a escala" enquanto a data relê (${outra ? 'com outra data: o controle' : 'a mesma data'}): ${outra ? 'diz que a data mudou' : 'só o aviso de que a escala ainda não abriu'}`, async ({ page }) => {
      await abrirComPedidos(page, { stu: [aluno(1000, { fly: false })], agenda: [pedido(1, 1000)], outrosDias: { [OUTRA]: [voando(1000)] } });
      await irPara(page, 'proc');
      const avisos = [];
      await page.exposeFunction('__aviso', t => avisos.push(t));
      await page.evaluate(async () => {
        const { ApiClient } = await import('./js/storage.js');
        new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => window.__aviso(n.textContent)))).observe(document.querySelector('#toast-box'), { childList: true, subtree: true });
        ApiClient.diaMudou = () => new Promise(r => { window.responder = r; });
      });
      await botaoAtualizarAEscala(page).click();
      await expect.poll(() => page.evaluate(() => typeof window.responder)).toBe('function');
      await page.evaluate(async data => {
        const { carregarData } = await import('./js/actions.js');
        const { DATA } = await import('./js/state.js');
        if (data) { await carregarData(data); window.responder(false); return; }
        const lendo = carregarData(DATA);
        window.responder(false);
        await lendo;
      }, outra ? OUTRA : null);
      await expect.poll(() => avisos.length).toBeGreaterThan(0);
      await page.waitForTimeout(300);
      expect(avisos.some(t => t.includes('A data mudou durante'))).toBe(outra);
      expect(avisos.some(t => t.includes('A escala ainda não abriu'))).toBe(!outra);
      if (!outra) expect(avisos.filter(t => !t.includes('A escala ainda não abriu'))).toEqual([]);
      if (!outra) await expect(estadoDoProcessamento(page)).toBeEmpty();
    });
  }
});
