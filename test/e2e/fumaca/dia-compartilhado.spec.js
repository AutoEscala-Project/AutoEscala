// Fumaça: um dia de operação inteiro no modo compartilhado, com duas contas no mesmo servidor (a Secretaria registra, o
// Operador aprova), num dia de tamanho real (36 alunos, a frota inteira, 40 INVAs, o PP com o programa). Cada passo
// confere o que o operador vê (Pedidos, o Processamento, a Escala, Aprovar, o Histórico, a exportação) e as invariantes
// da escala (test/e2e/fumaca/mundo.js)
import { readFileSync } from 'node:fs';
import {
  test, expect, irPara, registrarPedido, linhaDaLista, linhasDosPedidos, grupoDosPedidos, aprovarNaLinha, escolherPedido, campoDaAgenda,
  atualizarAEscala, situacaoNoProcessamento, contagemDoProcessamento, abrirEscala, aprovar, botaoReabrir, exportar, abrirHistorico, entradasDoHistorico, confirmar
} from '../fixtures.js';
import { avisosDoApp, lerVoos, lerProcessamento } from '../telas/operacao.js';
import { CONTAS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, comHistorico, soNoPedido, conferirInvariantes } from './mundo.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

test.describe('Fumaça: o dia no modo compartilhado', () => {
  test('(1) o dia do zero: a Secretaria registra, o Operador aprova, cancela, atualiza a escala, aprova a data e exporta', async ({ browser }) => {
    // Já registrados (outros computadores, mais cedo): 16 pedidos, 12 aprovados e 4 aguardando
    const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(16, { aprovado: i => i % 4 !== 3 }) });
    const fonte = fonteDoServidor(servidor);
    const secretaria = await abrirConta(browser, servidor, CONTAS.secretaria);
    const operador = await abrirConta(browser, servidor, CONTAS.operador);

    // A Secretaria registra quatro pedidos: todos aguardam a aprovação
    const s = secretaria.page;
    await expect(linhasDosPedidos(s)).toHaveCount(16);
    for (const [aluno, extra] of [
      ['Aluno 1020', { missao: 'Voo Local', horario: '06:30' }],
      ['Aluno 1021', { missao: 'Navegação', recurso: 'C172', horario: '10:10', horas: 2 }],
      ['Aluno 1022', { missao: 'Simulador', recurso: 'Sim. Mono', horario: '13:40' }],
      ['Aluno 1023', { missao: 'IFR', recurso: 'C172', horario: '08:20' }]
    ]) {
      await registrarPedido(s, { aluno, ...extra, por: 'Maria' });
      await expect(avisosDoApp(s)).toContainText('Pedido registrado: aguardando aprovação.');
    }
    await expect(linhasDosPedidos(s)).toHaveCount(20);
    expect(servidor.solicitacoes.filter(p => !p.aprovada_em)).toHaveLength(8);
    await expect(grupoDosPedidos(s, 'aguardando')).toBeVisible();

    // O Operador: os 20 pedidos, 8 aguardando. Ele registra dois aprovados (cada um entra na escala gravada e deixa a
    // entrada dele no Histórico) e um sem aprovar (só o pedido é gravado)
    const o = operador.page;
    await irPara(o, 'age');
    await expect(linhasDosPedidos(o)).toHaveCount(20);
    await comHistorico(fonte, () => registrarPedido(o, { aluno: 'Aluno 1024', missao: 'Voo Local', horario: '12:40', por: 'Coordenação' }));
    await expect(avisosDoApp(o)).toContainText(/Pedido registrado e aprovado: Aluno 1024 na escala \d\d:\d\d/);
    await comHistorico(fonte, () => registrarPedido(o, { aluno: 'Aluno 1025', missao: 'Multimotor', recurso: 'PA-34', horario: '09:00', por: 'Coordenação' }));
    await expect(avisosDoApp(o)).toContainText(/Pedido registrado e aprovado: Aluno 1025/);
    await soNoPedido(fonte, () => registrarPedido(o, { aluno: 'Aluno 1026', missao: 'Voo Local', horario: '14:30', por: 'Coordenação', botao: 'sem-aprovar' }), 'registrar_solicitacao', { paginas: [o] });
    await expect(avisosDoApp(o)).toContainText('Pedido registrado: aguardando aprovação.');
    // O pedido sem aprovar aparece entre os que aguardam (o que o Pedro viu faltar)
    const semAprovar = servidor.solicitacoes.find(p => p.aluno === 1026);
    expect(semAprovar.aprovada_em).toBeNull();
    await expect(grupoDosPedidos(o, 'aguardando')).toBeVisible();
    await expect(aprovarNaLinha(o, semAprovar.id)).toBeVisible();

    // Aprova dois da Secretaria (cada um entra na escala), cancela um que aguardava (só o pedido) e um aprovado
    const daSecretaria = id => servidor.solicitacoes.find(p => p.aluno === id).id;
    await comHistorico(fonte, () => aprovarNaLinha(o, daSecretaria(1020)).click());
    await expect(avisosDoApp(o)).toContainText('Pedido aprovado');
    await comHistorico(fonte, () => aprovarNaLinha(o, daSecretaria(1021)).click());
    await expect.poll(() => servidor.solicitacoes.find(p => p.aluno === 1021).aprovada_por).toBe('Operador de Teste');
    await campoDaAgenda(o, 'por').fill('Coordenação');
    await escolherPedido(o, daSecretaria(1022));
    await soNoPedido(fonte, () => confirmar(o, '#det-age-cancelar'), 'cancelar_solicitacao', { paginas: [o] });
    await expect.poll(() => servidor.solicitacoes.find(p => p.aluno === 1022).cancelada_por).toBe('Coordenação');
    // (o pedido 1 ainda não está na escala gravada: a data não foi atualizada com ele)
    expect((await fonte.dia()).importadas).not.toContain(1);
    await escolherPedido(o, 1);
    await soNoPedido(fonte, () => confirmar(o, '#det-age-cancelar'), 'cancelar_solicitacao', { paginas: [o] });
    await expect.poll(() => servidor.solicitacoes.find(p => p.id === 1).cancelada_em).not.toBeNull();
    await expect(linhaDaLista(o, 1)).toHaveClass(/\bapagado\b/);

    // "Atualizar a escala": os aprovados entram; os que aguardam ficam de fora
    await comHistorico(fonte, () => atualizarAEscala(o));
    const aprovados = servidor.solicitacoes.filter(p => p.aprovada_em && !p.cancelada_em);
    const aguardando = servidor.solicitacoes.filter(p => !p.aprovada_em && !p.cancelada_em);
    await expect(contagemDoProcessamento(o)).toContainText(`${aguardando.length} aguardando aprovação`);
    for (const p of aguardando) await expect(situacaoNoProcessamento(o, `p:${p.id}`)).toHaveText('Aguardando aprovação');
    await expect.poll(async () => (await fonte.dia()).importadas.length).toBe(aprovados.length);

    // A escala: cada aprovado voa ou, no Processamento, espera ou diz por que não coube; nenhum que aguarda voa; as
    // invariantes valem
    await conferirInvariantes(o, fonte);
    const voos = await lerVoos(o);
    const nomes = new Set(voos.map(v => v.aluno));
    for (const p of aguardando) expect(nomes.has(p.aluno_nome), `${p.aluno_nome} aguarda aprovação e não pode voar`).toBe(false);
    expect(nomes.has('Aluno 1000'), 'o pedido cancelado não voa').toBe(false);
    const processamento = await lerProcessamento(o);
    for (const p of aprovados.filter(x => !nomes.has(x.aluno_nome))) {
      const linha = processamento.find(l => l.nome === p.aluno_nome);
      expect(linha && linha.situacao, `${p.aluno_nome} aprovado e fora da escala: o Processamento diz por quê`).toMatch(/^(Em espera às \d\d:\d\d · \d+º|Não coube na escala: .+)$/);
    }

    // Aprovar a data: o selo, os pinos de todos os voos, uma entrada no Histórico
    await abrirEscala(o);
    await comHistorico(fonte, () => aprovar(o));
    await irPara(o, 'apr');
    await expect(botaoReabrir(o)).toBeVisible();
    await abrirEscala(o);
    await expect.poll(async () => (await fonte.dia()).aprovacao?.por).toBe('Operador de Teste');
    expect(Object.keys((await fonte.dia()).fixos)).toHaveLength(voos.length);
    await conferirInvariantes(o, fonte);

    // A exportação: o CSV tem uma linha por voo, com os nomes da escala
    await abrirEscala(o);
    const [download] = await exportar(o, 'csv');
    // (a tabela dos voos vai até a linha em branco; depois dela, os alertas)
    const csv = readFileSync(await download.path(), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n\r?\n/)[0].split(/\r?\n/);
    expect(csv.length - 1).toBe(voos.length);
    for (const v of voos) expect(csv.some(l => l.includes(`"${v.aluno}"`)), v.aluno).toBe(true);
    await abrirHistorico(o);
    await expect(entradasDoHistorico(o, 'Escala aprovada')).not.toHaveCount(0);

    // A Secretaria vê a escala aprovada (só consulta)
    await s.reload();
    await abrirEscala(s);
    expect((await lerVoos(s)).map(v => v.aluno).sort()).toEqual(voos.map(v => v.aluno).sort());
    await fecharContas(secretaria, operador);
  });
});

