// Fumaça (11): reabrir a data aprovada, mudar e aprovar de novo, no modo compartilhado, num dia de tamanho real: o selo e
// os pinos saem com a reabertura (quem reabriu fica no dia), um pedido novo entra e um voo muda de horário, e a segunda
// aprovação fixa a escala nova. O Histórico tem cada passo, e a Secretaria vê a escala aprovada de novo
import { test, expect, irPara, registrarPedido, atualizarAEscala, aprovar, reabrir, botaoAprovar, botaoReabrir, abrirEscala, editarPelaLista, refazer, abrirHistorico, entradasDoHistorico } from '../fixtures.js';
import { avisosDoApp, lerVoos, campoDoEditor, salvarNoEditor } from '../telas/operacao.js';
import { CONTAS, mundo, pedidosDoDia, servidorDoMundo, abrirConta, fecharContas, fonteDoServidor, comHistorico, conferirInvariantes } from './mundo.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

test('(11) reabrir a data aprovada, mudar e aprovar de novo', async ({ browser }) => {
  const servidor = servidorDoMundo({ estado: mundo(), solicitacoes: pedidosDoDia(18) });
  const fonte = fonteDoServidor(servidor);
  const operador = await abrirConta(browser, servidor, CONTAS.operador);
  const o = operador.page;
  await atualizarAEscala(o);
  await conferirInvariantes(o, fonte);
  await comHistorico(fonte, () => aprovar(o));
  const primeira = await fonte.dia();
  expect(primeira.aprovacao.por).toBe('Operador de Teste');
  const voosAprovados = await lerVoos(o);
  expect(Object.keys(primeira.fixos)).toHaveLength(voosAprovados.length);

  // Reabrir: o Aprovar volta e a aprovação sai (quem reabriu, no campo reabertura do dia, é do passo H, que não está aqui;
  // o Histórico diz)
  await comHistorico(fonte, () => reabrir(o));
  await irPara(o, 'apr');
  await expect(botaoAprovar(o)).toBeVisible();
  await abrirEscala(o);
  await expect.poll(async () => (await fonte.dia()).aprovacao).toBeNull();
  await conferirInvariantes(o, fonte);

  // Mudar: um pedido novo, aprovado na hora, e um voo para outro horário (a escala aberta refaz)
  await irPara(o, 'age');
  await comHistorico(fonte, () => registrarPedido(o, { aluno: 'Aluno 1030', horario: '11:30', por: 'Coordenação' }));
  await expect(avisosDoApp(o)).toContainText(/Pedido registrado e aprovado: Aluno 1030 na escala 11:30/);
  await abrirEscala(o);
  await comHistorico(fonte, async () => {
    await editarPelaLista(o, '1001_0_1');
    await campoDoEditor(o, 'horario').selectOption('980');
    await salvarNoEditor(o);
    await refazer(o);
  });
  const mudada = await lerVoos(o);
  expect(mudada.find(v => v.aluno === 'Aluno 1001').inicio).toBe('16:20');
  expect(mudada.some(v => v.aluno === 'Aluno 1030')).toBe(true);
  await conferirInvariantes(o, fonte);

  // Aprovar de novo: os pinos da escala nova, com o voo novo e o horário novo
  await comHistorico(fonte, () => aprovar(o));
  await irPara(o, 'apr');
  await expect(botaoReabrir(o)).toBeVisible();
  await abrirEscala(o);
  const segunda = await fonte.dia();
  expect(segunda.aprovacao.por).toBe('Operador de Teste');
  expect(Object.keys(segunda.fixos)).toHaveLength(mudada.length);
  expect(segunda.fixos['1001_0_1'].a).toBe(980);
  expect(segunda.fixos['1030_0_1']).toBeTruthy();
  await conferirInvariantes(o, fonte);
  await abrirHistorico(o);
  await expect(entradasDoHistorico(o, 'Escala aprovada')).toHaveCount(2);
  await expect(entradasDoHistorico(o, 'Escala reaberta')).toHaveCount(1);

  // A Secretaria vê a escala aprovada de novo, a mesma
  const secretaria = await abrirConta(browser, servidor, CONTAS.secretaria);
  expect((await lerVoos(secretaria.page)).map(v => `${v.aluno} ${v.inicio}`).sort()).toEqual(mudada.map(v => `${v.aluno} ${v.inicio}`).sort());
  await fecharContas(secretaria, operador);
});
