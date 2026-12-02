// Fumaça (4): reprogramar voos durante o dia, nos dois modos, num dia de tamanho real: o editor do voo leva um voo para
// outro horário, outro avião e outro INVA; "+ Agendar voo" põe um aluno sem pedido, e o voo agendado fica fixo enquanto o
// resto da escala é refeito; um atraso (Atrasado, com a nova decolagem) e o andamento do dia (Em Voo, Pousou). Depois de
// aprovar a data, o editor muda só aquele voo. As invariantes depois de cada passo
import {
  test, expect, irPara, atualizarAEscala, editarPelaLista, refazer, aprovar, perguntaDoRefazer, confirmarAgendamento, abrirHistorico, entradasDoHistorico,
  escolherPedido
} from '../fixtures.js';
import { avisosDoApp, lerVoos, linhaDoVoo, mudarStatus, detalheDoStatus, campoDoEditor, salvarNoEditor, abrirAgendamento, previaDoAgendamento, fecharHistorico } from '../telas/operacao.js';
import { MODOS, mundo, pedidosDoDia, abrirOperador, idDoPedido, comHistorico, conferirInvariantes, conferirPinosDaAprovacao } from './mundo.js';
import { abrirRestricoes, gavetaDasRestricoes } from '../telas/restricoes.js';

// O dia mais longo dos testes de fumaça (uns 40–50 s aqui; o CI é até 1,4 vez mais lento): 90 s, como a carga
test.describe.configure({ timeout: 90_000 });

const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const vooDe = async (o, aluno) => (await lerVoos(o)).find(v => v.aluno === aluno);
const sobrepoe = (x, a, b) => x.a < b && a < x.b;

for (const modo of MODOS) {
  test.describe(`Fumaça: reprogramar (${modo})`, () => {
    test(`(4) ${modo}: outro horário, outro avião, outro INVA, "+ Agendar voo" fixo, atraso e o andamento do dia; na data aprovada, só o voo muda`, async ({ browser, page }) => {
      const op = await abrirOperador({ modo, browser, page, estado: mundo({ alunos: 36 }), pedidos: pedidosDoDia(20) });
      const { o, fonte } = op;
      await atualizarAEscala(o);
      await conferirInvariantes(o, fonte);

      // Outro horário: Aluno 1000 vai para as 13:40 (fora da escala aprovada, a pergunta antes de refazer)
      await comHistorico(fonte, async () => {
        await editarPelaLista(o, '1000_0_1');
        await campoDoEditor(o, 'horario').selectOption('820');
        await salvarNoEditor(o);
        await refazer(o);
      });
      expect((await vooDe(o, 'Aluno 1000')).inicio).toBe('13:40');
      await conferirInvariantes(o, fonte);

      // Outro avião: um C152 livre no horário do Aluno 1001
      let voos = await lerVoos(o);
      const v1001 = voos.find(v => v.aluno === 'Aluno 1001');
      await editarPelaLista(o, '1001_0_1');
      const opcoes = await campoDoEditor(o, 'recurso').locator('option').evaluateAll(os => os.map(x => x.value));
      const livre = opcoes.find(r => r !== v1001.recurso && !voos.some(v => v.recurso === r && sobrepoe(v, v1001.a, v1001.b)));
      await comHistorico(fonte, async () => {
        await campoDoEditor(o, 'recurso').selectOption(livre);
        await salvarNoEditor(o);
        await refazer(o);
      });
      expect((await vooDe(o, 'Aluno 1001')).recurso).toBe(livre);
      await conferirInvariantes(o, fonte);

      // Outro INVA: um sem voo nenhum no dia, com todas as habilitações (os níveis A09: 9, 18, 27, 36)
      voos = await lerVoos(o);
      const semVoo = [9, 18, 27, 36].find(id => !voos.some(v => v.instrutor === `Instrutor ${String(id).padStart(2, '0')}`));
      await comHistorico(fonte, async () => {
        await editarPelaLista(o, '1002_0_1');
        await campoDoEditor(o, 'instrutor').selectOption(String(semVoo));
        await salvarNoEditor(o);
        await refazer(o);
      });
      expect((await vooDe(o, 'Aluno 1002')).instrutor).toBe(`Instrutor ${String(semVoo).padStart(2, '0')}`);
      await conferirInvariantes(o, fonte);

      // "+ Agendar voo": o Aluno 1030, sem pedido, entra fixo no lugar que o diálogo propõe
      await comHistorico(fonte, async () => {
        await abrirAgendamento(o, 1030);
        await expect(previaDoAgendamento(o)).toContainText('Entra:');
        await confirmarAgendamento(o);
      });
      await expect(avisosDoApp(o)).toContainText(/Voo agendado: Aluno 1030 às \d\d:\d\d/);
      await expect(linhaDoVoo(o, 'Aluno 1030').locator('.fixo')).toHaveAttribute('aria-label', 'Voo fixo: agendado na escala');
      const agendado = await vooDe(o, 'Aluno 1030');
      expect((await fonte.dia()).fixos['1030_0_1']).toMatchObject({ a: agendado.a, agendado: true });
      await conferirInvariantes(o, fonte);

      // O voo fixo fica: refeita a escala por outra mudança (Aluno 1003 para as 06:30), o agendado não sai do lugar
      await comHistorico(fonte, async () => {
        await editarPelaLista(o, '1003_0_1');
        await campoDoEditor(o, 'horario').selectOption('390');
        await salvarNoEditor(o);
        await refazer(o);
      });
      const depois = await vooDe(o, 'Aluno 1030');
      expect([depois.inicio, depois.recurso, depois.instrutor]).toEqual([agendado.inicio, agendado.recurso, agendado.instrutor]);
      await conferirInvariantes(o, fonte);

      // O atraso: Aluno 1004 decola 20 min depois; o voo fica fixo, com a nova decolagem
      const v1004 = await vooDe(o, 'Aluno 1004');
      await comHistorico(fonte, async () => {
        await mudarStatus(o, 'Aluno 1004', 'Atrasado', { decolagem: hm(v1004.a + 20) });
        await refazer(o);
      });
      await expect(detalheDoStatus(o, 'Aluno 1004')).toHaveText(`nova decolagem ${hm(v1004.a + 20)}`);
      expect((await fonte.dia()).fStatus['1004_0_1']).toBe('Atrasado');
      await conferirInvariantes(o, fonte);

      // O andamento: Aluno 1005 Em Voo e depois Pousou; o voo fica fixo, e cada mudança vai para o Histórico
      for (const status of ['Em Voo', 'Pousou']) {
        await comHistorico(fonte, async () => {
          await mudarStatus(o, 'Aluno 1005', status);
          await refazer(o);
        });
      }
      await expect(linhaDoVoo(o, 'Aluno 1005').locator('.fixo')).toHaveAttribute('aria-label', 'Voo fixo: Pousou');
      await conferirInvariantes(o, fonte);

      // Na data aprovada, o editor muda só aquele voo: sem a pergunta, e os outros voos ficam onde estavam
      await comHistorico(fonte, () => aprovar(o));
      await conferirPinosDaAprovacao(o, fonte);
      const antes = await lerVoos(o);
      await comHistorico(fonte, async () => {
        await editarPelaLista(o, '1006_0_1');
        await campoDoEditor(o, 'horario').selectOption('980');
        await salvarNoEditor(o);
      });
      await expect(perguntaDoRefazer(o)).toBeHidden();
      const agora = await lerVoos(o);
      expect(agora.find(v => v.aluno === 'Aluno 1006').inicio).toBe('16:20');
      for (const v of antes.filter(x => x.aluno !== 'Aluno 1006')) {
        const igual = agora.find(x => x.aluno === v.aluno);
        expect([igual.inicio, igual.recurso, igual.instrutor], v.aluno).toEqual([v.inicio, v.recurso, v.instrutor]);
      }
      await conferirInvariantes(o, fonte);
      await abrirHistorico(o);
      await expect(entradasDoHistorico(o, 'Voo editado: Aluno 1006')).toHaveCount(1);
      await fecharHistorico(o);

      // B1 (Pedro, 29/11): o voo que já pousou é história. No editor, só o status muda (o horário, o avião e o INVA
      // travados, com o motivo); o pedido dele não é cancelado nem editado (os botões desligados, com o motivo), e nada é
      // gravado
      await editarPelaLista(o, '1005_0_1');
      for (const campo of ['horario', 'recurso', 'instrutor', 'missao']) await expect(campoDoEditor(o, campo), campo).toBeDisabled();
      await expect(campoDoEditor(o, 'status')).toBeEnabled();
      await expect(o.locator('#voo-trava-tudo')).toContainText('O voo já decolou (Em Voo ou Pousou): só o status muda aqui.');
      await o.keyboard.press('Escape');
      const historico = await fonte.historico();
      await irPara(o, 'age');
      const id1005 = await idDoPedido(op, 1005);
      await escolherPedido(o, id1005);
      for (const botao of ['editar', 'cancelar']) await expect(o.locator(`#det-age-${botao}`), botao).toBeDisabled();
      await expect(o.locator('#det-age-retirar')).toHaveCount(0);
      await expect(o.locator('#det-age .det-rodape')).toContainText('O voo deste pedido já decolou (Em Voo ou Pousou): o pedido não é cancelado nem muda.');
      await o.locator('#det-age-cancelar').click({ force: true });
      await o.locator('#det-age-cancelar').click({ force: true });
      expect(await fonte.historico()).toBe(historico);
      expect((await op.pedidos()).find(p => p.id === id1005).cancelada_em ?? null, 'o pedido não foi cancelado').toBeNull();
      // No Processamento, as Restrições do pedido só para ler, com o motivo
      await irPara(o, 'proc');
      const restricoes = await abrirRestricoes(o, 1005);
      await expect(restricoes.locator('select, input')).toHaveCount(0);
      await expect(gavetaDasRestricoes(o)).toContainText('O voo deste pedido já decolou (Em Voo ou Pousou): o pedido não é cancelado nem muda.');
      await o.keyboard.press('Escape');
      const pousado = await vooDe(o, 'Aluno 1005');
      expect([pousado.status, pousado.inicio]).toEqual(['Pousou', antes.find(v => v.aluno === 'Aluno 1005').inicio]);
      await conferirInvariantes(o, fonte);
      await op.fechar();
    });
  });
}
