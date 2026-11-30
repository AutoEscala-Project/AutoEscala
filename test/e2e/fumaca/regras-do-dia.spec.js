// Fumaça (5 a 10): as regras do dia num dia de tamanho real (modo local): o 7º voo local (o aviso que pede confirmação; sem
// ela, outro horário, e a lista de espera só para o aluno preso ao horário: Pedro, 30/11), os dois horários exatos do
// pedido (U1), as limitações do aluno (o tipo e o horário), os horários
// fechados na Escala (a tarde e o Noturno), as faixas e as pausas dos INVAs (C) com o almoço, e o Noturno de dois dias no
// mesmo avião. As invariantes depois de cada passo
import {
  test, expect, irPara, registrarPedido, campoDaAgenda, botaoDoFormulario, enviarDaAgenda, atualizarAEscala, situacaoNoProcessamento, abrirEscala, textosDaEscala,
  campoDoAluno, editarFaixas, faixasDoAberto, pausasDoAberto, fecharHorarios, abrirDeNovo, intervalosFechados, aprovar, diaSeguinte, dataAberta, abrirHistorico, entradasDoHistorico
} from '../fixtures.js';
import { avisosDoApp, lerVoos } from '../telas/operacao.js';
import { DIA, mundo, pedido, pedidosDoDia, abrirLocal, fonteLocal, comHistorico, conferirInvariantes } from './mundo.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

const AMANHA_DO_DIA = '2026-11-12';
const locais = (n, primeiroId, primeiroAluno, horario) => Array.from({ length: n }, (_, i) => pedido(primeiroId + i, primeiroAluno + i, { horario }));
const vooDe = async (page, aluno) => (await lerVoos(page)).filter(v => v.aluno === aluno && !v.cancelado);
const minutos = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

test.describe('Fumaça: as regras do dia', () => {
  test('(5) o 7º voo local: o aviso pede confirmação; "Sem confirmar o 7º" vai para outro horário (ou espera, o aluno preso ao horário), "Registrar mesmo assim" voa como o 7º', async ({ page }) => {
    // (os pedidos do dia não têm locais às 08:20; o Aluno 1028 só pode às 08:20, as limitações dele)
    await abrirLocal(page, { estado: mundo({ presos: { 1028: '08:20' } }), agenda: [...pedidosDoDia(14), ...locais(6, 100, 1020, '08:20')] });
    const fonte = fonteLocal(page);
    await atualizarAEscala(page);
    await conferirInvariantes(page, fonte);
    await irPara(page, 'age');
    // O 7º às 08:20: o aviso e os dois caminhos
    await registrarPedido(page, { aluno: 'Aluno 1026', horario: '08:20' });
    await expect(campoDaAgenda(page, 'erro')).toContainText('Horário cheio: já há 6 voos locais (Voo Local, Voo Solo e TGL) às 08:20');
    await expect(enviarDaAgenda(page)).toHaveText('Registrar mesmo assim');
    await expect(botaoDoFormulario(page, 'esperar')).toHaveText('Sem confirmar o 7º');
    await comHistorico(fonte, () => botaoDoFormulario(page, 'esperar').click());
    await expect(avisosDoApp(page)).toContainText(/Pedido registrado: Aluno 1026 na escala (?!08:20)\d\d:\d\d\. Sem a confirmação do 7º local às 08:20 \(já há 6\): a escala o põe em outro horário\./);
    const [v1026] = await vooDe(page, 'Aluno 1026');
    expect(v1026.inicio).not.toBe('08:20');
    await expect(textosDaEscala(page, 'avisos').filter({ hasText: 'Aluno 1026' })).toContainText([/Pedido às 08:20, escalado às \d\d:\d\d/]);
    // O seguinte confirma (o formulário conta o pedido sem a confirmação, ainda às 08:20: "o 8º"): voa às 08:20 como o 7º
    // local que voa no horário
    await irPara(page, 'age');
    await registrarPedido(page, { aluno: 'Aluno 1027', horario: '08:20' });
    await expect(campoDaAgenda(page, 'erro')).toContainText('Para este voar como o 8º, clique em “Registrar mesmo assim”');
    await comHistorico(fonte, () => enviarDaAgenda(page).click());
    await expect(avisosDoApp(page)).toContainText('Pedido registrado: Aluno 1027 na escala 08:20');
    const das0820 = (await lerVoos(page)).filter(v => v.inicio === '08:20' && /^Voo Local/.test(v.missao) && !v.cancelado);
    expect(das0820.map(v => v.aluno)).toContain('Aluno 1027');
    expect(das0820).toHaveLength(7);
    // O aluno preso às 08:20 (as limitações dele), sem a confirmação: espera o horário, o 1º da lista de espera
    await irPara(page, 'age');
    await registrarPedido(page, { aluno: 'Aluno 1028', horario: '08:20' });
    await expect(campoDaAgenda(page, 'erro')).toContainText('Horário cheio');
    await comHistorico(fonte, () => botaoDoFormulario(page, 'esperar').click());
    await expect(avisosDoApp(page)).toContainText('Pedido registrado: Aluno 1028 em espera às 08:20 · 1º.');
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, 'Aluno 1028')).toHaveText('Em espera às 08:20 · 1º');
    expect(await vooDe(page, 'Aluno 1028')).toEqual([]);
    await conferirInvariantes(page, fonte);
  });

  test('(6) dois horários exatos (U1): com o 1º cheio, o pedido voa no 2º; com vaga no 1º, no 1º', async ({ page }) => {
    // Seis locais às 08:20; Aluno 1026 pede 08:20 e, na 2ª preferência, 12:40
    await abrirLocal(page, { agenda: [...pedidosDoDia(14), ...locais(6, 100, 1020, '08:20'), pedido(106, 1026, { horario: '08:20', horario2: '12:40' })] });
    const fonte = fonteLocal(page);
    await atualizarAEscala(page);
    const [v1026] = await vooDe(page, 'Aluno 1026');
    expect(v1026.inicio).toBe('12:40');
    await expect(page.locator('#out tbody tr', { hasText: 'Aluno 1026' })).toContainText('2ª preferência');
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, 'Aluno 1026')).toHaveText(/^Na escala 12:40/);
    // Pelo formulário: 06:30 e, na 2ª, 10:10; o 06:30 tem vaga, e ele voa nele
    await irPara(page, 'age');
    await registrarPedido(page, { aluno: 'Aluno 1027', horario: '06:30', horario2: '10:10' });
    await expect(avisosDoApp(page)).toContainText('Pedido registrado: Aluno 1027 na escala 06:30');
    const [v1027] = await vooDe(page, 'Aluno 1027');
    expect(v1027.inicio).toBe('06:30');
    await conferirInvariantes(page, fonte);
  });

  test('(7) as limitações do aluno: "Só voa no" C172 recusa o voo de fora, com o motivo; "Pode voar" de manhã leva o pedido da tarde para um horário da manhã; o formulário oferece só o que serve', async ({ page }) => {
    await abrirLocal(page, { agenda: [...pedidosDoDia(14), pedido(100, 1031, { horario: '08:20' }), pedido(101, 1032, { horario: '14:30' })] });
    const fonte = fonteLocal(page);
    await atualizarAEscala(page);
    expect(await vooDe(page, 'Aluno 1031')).toHaveLength(1);
    expect(await vooDe(page, 'Aluno 1032')).toHaveLength(1);
    // O tipo: Aluno 1031 só voa no C172 (o pedido é no C152)
    await comHistorico(fonte, async () => (await campoDoAluno(page, 1031, 'limRecurso')).selectOption('C172'));
    await expect.poll(async () => (await fonte.cadastro()).stu.find(s => s.id === 1031).limitacoes).toEqual({ recursos: ['C172'] });
    // O horário: Aluno 1032 só voa das 06:30 às 12:00 (o pedido é às 14:30)
    await comHistorico(fonte, async () => {
      await expect(await campoDoAluno(page, 1032, 'limRecurso')).toBeVisible();
      await page.getByRole('button', { name: '+ Horário' }).click();
      await (await campoDoAluno(page, 1032, 'limDe')).first().selectOption('390');
      await (await campoDoAluno(page, 1032, 'limAte')).first().selectOption('720');
    });
    await expect.poll(async () => (await fonte.cadastro()).stu.find(s => s.id === 1032).limitacoes?.horarios?.[0]).toMatchObject({ de: 390, ate: 720 });
    await abrirEscala(page);
    expect(await vooDe(page, 'Aluno 1031')).toEqual([]);
    await expect(textosDaEscala(page, 'erros').filter({ hasText: 'Aluno 1031' })).toContainText(['o aluno só voa no C172']);
    // O horário pedido (14:30) está fora das limitações: o motor o põe num horário da manhã que elas deixam, e avisa
    const [v1032] = await vooDe(page, 'Aluno 1032');
    expect(minutos(v1032.inicio)).toBeLessThan(720);
    await expect(textosDaEscala(page, 'avisos').filter({ hasText: 'Aluno 1032' })).toContainText([/Pedido às 14:30, escalado às \d\d:\d\d/]);
    await expect(textosDaEscala(page, 'erros').filter({ hasText: 'Aluno 1032' })).toHaveCount(0);
    await conferirInvariantes(page, fonte);
    // O formulário: o C152 vem desligado, com o porquê; no C172 às 10:10, ele voa
    await irPara(page, 'age');
    await campoDaAgenda(page, 'aluno').selectOption({ label: 'Aluno 1031' });
    await campoDaAgenda(page, 'missao').selectOption('Voo Local');
    await expect(campoDaAgenda(page, 'recurso').locator('option:disabled')).toContainText(['C152 (o aluno só voa no C172)']);
    await expect(campoDaAgenda(page, 'recurso')).toHaveValue('C172');
  });

  test('(8) os horários fechados na Escala: a tarde fechada tira os voos dela; das 17:30 em diante, o Noturno; aberto de novo, eles voltam; na data aprovada, os fixos ficam em conflito', async ({ page }) => {
    await abrirLocal(page, { agenda: [...pedidosDoDia(20), pedido(100, 1030, { missao: 'Noturno', recurso: 'C172', horario: '17:30', horas: 4 })] });
    const fonte = fonteLocal(page);
    await atualizarAEscala(page);
    expect(await vooDe(page, 'Aluno 1030')).toHaveLength(1);
    const daTarde = (await lerVoos(page)).filter(v => v.a >= minutos('12:40') && v.a < minutos('17:30') && !v.cancelado);
    expect(daTarde.length).toBeGreaterThan(0);
    // A tarde fechada: nenhum voo decola entre 12:40 e 17:30; os que não cabem de manhã ficam de fora, com o porquê
    await comHistorico(fonte, () => fecharHorarios(page, { de: '12:40', ate: '17:30' }));
    await expect(intervalosFechados(page)).toHaveText(['12:40–17:30 · todos os recursos']);
    const depois = (await lerVoos(page)).filter(v => !v.cancelado);
    expect(depois.filter(v => v.a >= minutos('12:40') && v.a < minutos('17:30')).map(v => `${v.aluno} ${v.inicio}`)).toEqual([]);
    for (const v of daTarde.filter(x => !depois.some(y => y.aluno === x.aluno))) {
      await expect(textosDaEscala(page, 'erros').filter({ hasText: v.aluno }), `${v.aluno} saiu e diz por quê`).toHaveCount(1);
    }
    await conferirInvariantes(page, fonte);
    // Das 17:30 em diante: o Noturno sai
    await comHistorico(fonte, () => fecharHorarios(page, { de: '17:30', ate: '24:00' }));
    expect(await vooDe(page, 'Aluno 1030')).toEqual([]);
    await conferirInvariantes(page, fonte);
    // Os dois intervalos encostados viram um só (12:40–24:00); aberto de novo, o Noturno e a tarde voltam
    await expect(intervalosFechados(page)).toHaveText(['12:40–24:00 · todos os recursos']);
    await abrirDeNovo(page, 0);
    await expect(intervalosFechados(page)).toHaveCount(0);
    expect(await vooDe(page, 'Aluno 1030')).toHaveLength(1);
    await conferirInvariantes(page, fonte);
    // Na data aprovada, a tarde fechada não tira os voos fixos: eles ficam no lugar, em conflito, com o porquê
    await abrirEscala(page);
    await aprovar(page);
    const aprovados = (await lerVoos(page)).filter(v => v.a >= minutos('12:40') && v.a < minutos('17:30'));
    await comHistorico(fonte, () => fecharHorarios(page, { de: '12:40', ate: '17:30' }));
    const emConflito = (await lerVoos(page)).filter(v => v.a >= minutos('12:40') && v.a < minutos('17:30'));
    expect(emConflito.map(v => `${v.aluno} ${v.inicio} ${v.conflito}`)).toEqual(aprovados.map(v => `${v.aluno} ${v.inicio} true`));
    for (const v of emConflito) {
      await expect(textosDaEscala(page, 'conflitos').filter({ hasText: v.aluno })).toContainText([`Conflito na escala aprovada: o horário está fechado nesta data (12:40–17:30).`]);
    }
    await conferirInvariantes(page, fonte);
  });

  test('(9) as faixas e as pausas dos INVAs (C) e o almoço: nenhum voo fora da faixa ou numa pausa; quem fica sem almoço é avisado, e só ele', async ({ page }) => {
    // Oito INVAs vêm na data (01 a 08); os outros, não. O meio-dia cheio: mais seis locais às 11:30 e seis às 12:40, para
    // o motor ter de desistir do almoço de alguém (para nenhum pedido ficar fora)
    const estado = mundo({ extra: e => { e.ins.forEach(x => { x.on = x.id <= 8; }); } });
    await abrirLocal(page, { estado, agenda: [...pedidosDoDia(16), ...locais(6, 100, 1016, '11:30'), ...locais(6, 110, 1022, '12:40')] });
    const fonte = fonteLocal(page);
    await atualizarAEscala(page);
    await conferirInvariantes(page, fonte);
    // Instrutor 01 só de manhã; Instrutor 02 à tarde, com uma pausa; Instrutor 03 o dia inteiro com o almoço
    await comHistorico(fonte, () => editarFaixas(page, 1, { faixas: [{ de: '06:30', ate: '12:00' }] }));
    await expect(faixasDoAberto(page)).toHaveText('06:30–12:00');
    await comHistorico(fonte, () => editarFaixas(page, 2, { faixas: [{ de: '12:40', ate: '17:30' }], pausas: [{ de: '15:00', ate: '15:30' }] }));
    await expect(pausasDoAberto(page)).toHaveText('15:00–15:30');
    await comHistorico(fonte, () => editarFaixas(page, 3, { faixas: [{ de: '06:30', ate: '17:30' }], pausas: [{ de: '12:00', ate: '13:00' }] }));
    const dia = await fonte.dia();
    expect([dia.ins[1].faixas, dia.ins[2].pausas, dia.ins[3].pausas]).toEqual([[{ de: 390, ate: 720 }], [{ de: 900, ate: 930 }], [{ de: 720, ate: 780 }]]);
    await conferirInvariantes(page, fonte);
    // O almoço (macio): a hora livre seguida mais longa de cada INVA que vem, entre 11:00 e 14:00 (a pausa e o tempo fora
    // das faixas são livres; encostar não ocupa). Quem não a tem é avisado na Escala ("Sem almoço"), uma vez; quem a tem,
    // não. Com o meio-dia cheio, alguém fica sem
    const voos = (await lerVoos(page)).filter(v => !v.cancelado);
    const livreDe = nome => {
      const ocupado = voos.filter(v => v.instrutor === nome).map(v => [Math.max(v.ea, 660), Math.min(v.eb, 840)]).filter(([a, b]) => a < b).sort((x, y) => x[0] - y[0]);
      let livre = 0, desde = 660;
      for (const [a, b] of ocupado) { livre = Math.max(livre, a - desde); desde = Math.max(desde, b); }
      return Math.max(livre, 840 - desde);
    };
    const quemVem = Array.from({ length: 8 }, (_, i) => `Instrutor ${String(i + 1).padStart(2, '0')}`);
    const semAlmoco = quemVem.filter(nome => livreDe(nome) < 60);
    expect(semAlmoco.length, 'com o meio-dia cheio, algum INVA fica sem almoço').toBeGreaterThan(0);
    const avisosDoAlmoco = textosDaEscala(page, 'avisos').filter({ hasText: 'Sem almoço' });
    for (const nome of quemVem) {
      await expect(avisosDoAlmoco.filter({ hasText: nome }), `${nome} (${livreDe(nome)} min livres seguidos no almoço)`).toHaveCount(semAlmoco.includes(nome) ? 1 : 0);
    }
  });

  test('(10) o Noturno de dois dias: no dia seguinte, a volta no mesmo avião e com o mesmo INVA, e ninguém dela voa antes das 10:10', async ({ page }) => {
    const agenda = [
      ...pedidosDoDia(14), pedido(100, 1030, { missao: 'Noturno', recurso: 'C172', horario: '17:30', horas: 4 }),
      // No dia seguinte: o aluno do Noturno pede um local às 08:20, e mais o dia de outros alunos
      pedido(200, 1030, { data: AMANHA_DO_DIA, horario: '08:20' }),
      ...pedidosDoDia(10, { primeiroId: 201, primeiroAluno: 1014 }).map(p => ({ ...p, data: AMANHA_DO_DIA }))
    ];
    await abrirLocal(page, { agenda });
    const fonte = fonteLocal(page);
    await atualizarAEscala(page);
    const [noturno] = await vooDe(page, 'Aluno 1030');
    expect([noturno.inicio, noturno.fim, noturno.tipo]).toEqual(['17:30', '21:30', 'C172']);
    await abrirEscala(page);
    await comHistorico(fonte, () => aprovar(page));
    expect((await fonte.dia()).fixos['1030_0_1']).toMatchObject({ r: noturno.recurso });

    await diaSeguinte(page);
    await expect(dataAberta(page)).toHaveAttribute('data-data', AMANHA_DO_DIA);
    await atualizarAEscala(page);
    await abrirEscala(page);
    const voos = await lerVoos(page);
    const volta = voos.find(v => v.aluno === 'Aluno 1030' && /volta de BH/.test(v.missao));
    expect([volta.inicio, volta.recurso, volta.instrutor]).toEqual(['07:30', noturno.recurso, noturno.instrutor]);
    expect(volta.missao).toContain('livres às 10:10');
    // Ninguém da volta (o aluno, o avião, o INVA) voa antes das 10:10: o local das 08:20 do aluno fica de fora
    for (const v of voos.filter(x => x !== volta && !x.cancelado && x.a < minutos('10:10'))) {
      expect([v.aluno, v.recurso, v.instrutor].some(c => [volta.aluno, volta.recurso, volta.instrutor].includes(c)), `${v.aluno} ${v.inicio} ${v.recurso} ${v.instrutor}`).toBe(false);
    }
    await conferirInvariantes(page, fonte, { data: AMANHA_DO_DIA });
    await abrirHistorico(page);
    await expect(entradasDoHistorico(page, 'Pedidos:')).not.toHaveCount(0);
    expect(DIA).not.toBe(AMANHA_DO_DIA);
  });
});
