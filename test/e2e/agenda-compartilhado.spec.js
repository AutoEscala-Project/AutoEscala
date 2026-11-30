// Pedidos no modo compartilhado: a Secretaria registra pedidos (a escala ela só consulta), o
// Operador usa a exceção da coordenação e o Gestor só consulta. O servidor falso aplica o mesmo prazo do banco.
import { test, expect, entrar, preencherLogin, irPara, abrirMenuDaConta, AMANHA, URL_APP, botaoDaTela, campoDaAgenda, dataAberta, diaSeguinte, escolherNoCalendario, registrarPedido, contagemDoDia, prepararContexto, vigiarErros, atualizarAEscala, botaoAtualizarAEscala, avisoDoProcessamento, situacaoNoProcessamento, rotuloDaData, rotulosDasTelas,
  missaoDoCursoNaAgenda, enviarDaAgenda, estadoDoFormulario, linhasDosPedidos, linhaDaLista, grupoDosPedidos, botaoDosPedidos, escolherPedido, campoDoDetalhe,
  acaoDoPedido, detalheDoPedido, avisoDosPedidos, abrirHistorico, abrirOTrilho, diaDoCalendario, appPronto, editarPedido, tituloDoFormulario, escolherNoProcessamento, campoDoProcessamento, AGORA } from './fixtures.js';
import { instalarSupabaseFalso, criarSupabaseFalso, documentosAtuais, CONTAS } from './supabase-falso.js';
import { naDataAberta, emOutraData, SABADO_AO_MEIO_DIA } from './telas/pedido-em-outra-data.js';
import { estadoSintetico } from '../helpers/estado.js';
import { aluno, apenas } from '../helpers/montar.js';
import { cursosIniciais, novoCurso } from '../../js/programa.js';
import { MODELOS } from '../../js/modelos-de-curso.js';
import { fixosAoAprovar } from '../../js/fixos.js';
import { runAllocationEngine } from '../../js/engine.js';

const comAlunos = () => documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000), aluno(1001)] }, AMANHA);
const pedidoDe = (id, data, extra = {}) => ({
  id, data, aluno: 1000, aluno_nome: 'Aluno 1000', missao: 'Voo Local', janela: 'horario', horario: '08:20', horas: 1, observacao: null,
  registrado_por: 'Maria', registrado_em: '2026-11-10T14:00:00.000Z', conta: 'Secretaria de Teste', excecao: false, cancelada_em: null, cancelada_por: null, ...extra
});
// O pedido aprovado antes (as colunas da aprovação ficam no banco, sem uso: Pedro, 30/11, todo pedido não cancelado entra na
// escala, aprovado ou não)
const APROVADO = { aprovada_em: '2026-11-10T14:30:00.000Z', aprovada_por: 'Operador de Teste', aprovacao_retirada_em: null };
// Segura as leituras dos pedidos de uma data até soltar()
async function segurarPedidos(context, dia) {
  let soltar;
  const espera = new Promise(resolve => { soltar = resolve; });
  await context.route(url => url.pathname.endsWith('/rest/v1/solicitacoes') && url.searchParams.getAll('data').join() === `gte.${dia},lte.${dia}`, async route => { await espera; await route.fallback(); });
  return soltar;
}

test.describe('Agenda de Solicitações (modo compartilhado)', () => {
  // A Secretaria vai para a Agenda quando os dados terminam de carregar, a menos que já tenha saído da Escala
  const enquantoCarrega = async (page, context, escolher, conta = CONTAS.secretaria) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    const liberar = servidor.segurarLeiturasDeDias();
    await page.goto(URL_APP);
    await preencherLogin(page, conta);
    await expect(page.locator('#usuario')).toBeVisible();
    await escolher();
    liberar();
    await expect(page.locator('body[data-pronto]')).toBeAttached();
  };
  for (const [nome, secao, escolher] of [
    ['Alunos', '#s-alu', page => irPara(page, 'alu')],
    ['o Manual', '#s-manual', page => page.locator('#btn-manual').click()],
    ['Minha conta', '#s-conta', async page => { await abrirMenuDaConta(page); await page.locator('#btn-conta').click(); }]
  ]) {
    test(`a Secretaria que abriu ${nome} enquanto os dados carregavam continua lá`, async ({ page, context }) => {
      await enquantoCarrega(page, context, () => escolher(page));
      await expect(page.locator(secao)).toBeVisible();
      await expect(page.locator('#s-age')).toBeHidden();
    });
  }

  // Voltar enquanto os dados carregam também é uma escolha: a entrada de antes (sem tela no endereço) é a tela da abertura,
  // e ela fica quando os dados chegam
  test('Voltar enquanto os dados carregavam: a Secretaria volta para a tela da abertura dela, a Agenda, e fica lá', async ({ page, context }) => {
    await enquantoCarrega(page, context, async () => {
      await irPara(page, 'cur');
      await page.goBack();
      await expect(page.locator('#s-age')).toBeVisible();
    });
    await expect(page.locator('#s-age')).toBeVisible();
    await expect(page.locator('#s-cur')).toBeHidden();
    await expect(page).toHaveURL(/#\/age$/);
  });

  test('a Agenda aberta enquanto os dados carregavam é lida de novo quando eles chegam (com os alunos)', async ({ page, context }) => {
    await enquantoCarrega(page, context, () => irPara(page, 'age'));
    await expect(page.locator('#s-age')).toBeVisible();
    await expect(campoDaAgenda(page, 'aluno').locator('option', { hasText: 'Aluno 1001' })).toHaveCount(1);
  });

  test('a data escolhida no calendário enquanto os dados carregavam continua escolhida, na Agenda e no app', async ({ page, context }) => {
    await enquantoCarrega(page, context, async () => {
      await irPara(page, 'age');
      await escolherNoCalendario(page, '2026-11-13');
    }, CONTAS.operador);
    await expect(page.locator('#agenda-data')).toContainText('13/11');
    await expect(dataAberta(page)).toHaveAttribute('data-data', '2026-11-13');
  });

  test('a Secretaria abre na agenda, registra pedidos e só consulta a escala', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    await entrar(page, CONTAS.secretaria);
    await expect(page.locator('#usuario')).toHaveText('Secretaria de Teste · Secretaria');
    await expect(page.locator('#s-age')).toBeVisible();
    await expect(campoDaAgenda(page, 'aluno').locator('option', { hasText: 'Aluno 1001' })).toHaveCount(1);

    await campoDaAgenda(page, 'aluno').selectOption({ label: 'Aluno 1001' });
    await campoDaAgenda(page, 'missao').selectOption('Voo Local');
    await campoDaAgenda(page, 'recurso').selectOption('C152');
    await campoDaAgenda(page, 'horario').selectOption('12:40');
    await campoDaAgenda(page, 'horas').fill('2.5');
    await campoDaAgenda(page, 'por').fill('Maria');
    await page.locator('#form-agenda [type="submit"]').click();
    await expect(linhasDosPedidos(page)).toHaveCount(1);
    const pedido = linhasDosPedidos(page).first();
    await expect(pedido).toContainText('Registrado por Maria às 12:00');
    // Sem aprovação: o pedido dela é um pedido como os outros
    await expect(grupoDosPedidos(page, 'pedidos')).toBeVisible();
    await expect(grupoDosPedidos(page, 'aguardando')).toHaveCount(0);
    await escolherPedido(page, servidor.solicitacoes[0].id);
    await expect(campoDoDetalhe(page, 'Registrado por')).toHaveText('Maria em 10/11 12:00 (conta: Secretaria de Teste)');
    // Ela edita, cancela e registra de novo (nada de aprovar)
    await expect(acaoDoPedido(page, 'editar')).toBeVisible();
    await expect(acaoDoPedido(page, 'cancelar')).toBeVisible();
    await expect(acaoDoPedido(page, 'repetir')).toBeVisible();
    await expect(acaoDoPedido(page, 'aprovar')).toHaveCount(0);
    await botaoDosPedidos(page, 'novo').click();
    await expect(botaoDaTela(page, 'proc')).toBeHidden();
    expect(servidor.solicitacoes.map(s => [s.data, s.aluno, s.janela, s.horario, s.horas, s.recurso, s.registrado_por, s.usuario])).toEqual([[AMANHA, 1001, 'horario', '12:40', 2.5, 'C152', 'Maria', CONTAS.secretaria.id]]);

    // Só as datas que aceitam pedidos: hoje não está na lista dela
    await expect(campoDaAgenda(page, 'data').locator('option').first()).toHaveText('qua 11/11 (amanhã)');
    await expect(campoDaAgenda(page, 'data').locator('option', { hasText: 'prazo encerrado' })).toHaveCount(0);
    await expect(campoDaAgenda(page, 'excecao')).toBeHidden();

    // Ela vê a Agenda, a Escala e os Cursos (que só consulta) e, pelos dados pessoais, Instrutores e Alunos
    await expect(rotulosDasTelas(page, { visiveis: true })).toHaveText(['Escala', 'Alunos', 'INVAs', 'Cursos', 'Pedidos', 'Escala', 'Aprovar']);
    await irPara(page, 'esc');
    await expect(page.locator('body')).toHaveAttribute('data-role', 'gestor');
    expect(servidor.gravacoes).toEqual([]);
  });

  test('o Operador registra fora do prazo pela exceção da coordenação', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await campoDaAgenda(page, 'data').selectOption('2026-11-10');
    await campoDaAgenda(page, 'aluno').selectOption({ label: 'Aluno 1000' });
    await campoDaAgenda(page, 'missao').selectOption('Navegação');
    await campoDaAgenda(page, 'recurso').selectOption('PA-34');
    await campoDaAgenda(page, 'horario').selectOption('07:30');
    await campoDaAgenda(page, 'por').fill('Coordenação');
    await campoDaAgenda(page, 'excecao').click();
    await expect(page.locator('#toast-box')).toContainText('Pedido registrado para ter 10/11 pela Exceção da Coordenação.');
    expect(servidor.solicitacoes.map(s => [s.data, s.excecao, s.recurso])).toEqual([['2026-11-10', true, 'PA-34']]);
    // A lista é a da data aberta: aberta a data do pedido, ele aparece nela
    await escolherNoCalendario(page, '2026-11-10');
    await expect(linhasDosPedidos(page).first()).toContainText('Exceção da Coordenação');
  });

  test('a Agenda lê os pedidos da data uma vez e diz enquanto lê e quando não lê', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    await entrar(page, CONTAS.operador);
    let resposta;
    const erro = new Promise(resolve => { resposta = resolve; });
    let doDia12 = true;
    await context.route(url => url.pathname.endsWith('/rest/v1/solicitacoes') && url.searchParams.getAll('data').includes('gte.2026-11-12'), async route => {
      if (!doDia12) { await route.fallback(); return; }
      await erro;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{' });
    });
    await irPara(page, 'age');
    await expect(page.locator('#age')).toHaveText('Nenhum pedido para esta data.');
    await diaSeguinte(page);
    await expect(page.locator('#age')).toHaveText('Lendo os pedidos desta data…');
    resposta();
    await expect(page.locator('#age')).toHaveText('Não foi possível ler os pedidos desta data. Verifique a conexão. Tentar de novo');
    // O clique na tela já aberta lê de novo
    doDia12 = false;
    servidor.solicitacoes.push({ id: 1, data: '2026-11-12', aluno: 1000, aluno_nome: 'Aluno 1000', missao: 'Voo Local', janela: 'horario', horario: '08:20', horas: 1,
      observacao: null, registrado_por: 'Maria', registrado_em: '2026-11-10T14:00:00.000Z', conta: 'Secretaria de Teste', excecao: false, cancelada_em: null, cancelada_por: null });
    await irPara(page, 'age');
    await expect(linhasDosPedidos(page)).toHaveCount(1);
  });

  // As duas conferências do formulário são da data do pedido, lida uma vez quando o campo muda. Sem os pedidos dela, o
  // servidor recusa o 7º voo local (PT422), e o formulário diz o mesmo aviso, armado
  test('a data do pedido que não é a aberta: os pedidos dela são lidos uma vez; sem eles, o 7º voo local é avisado pela recusa do servidor', async ({ browser }) => {
    const context = await browser.newContext();
    await prepararContexto(context);
    const page = await context.newPage();
    // A recusa do servidor (PT422: o PostgREST responde 422)
    const erros = vigiarErros(page, { statusEsperados: [422] });
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    for (let i = 0; i < 6; i++) {
      servidor.solicitacoes.push({ id: 50 + i, data: '2026-11-13', aluno: 1001, aluno_nome: 'Aluno 1001', missao: 'Voo Local', janela: 'horario', horario: '08:20', horas: 1,
        observacao: null, registrado_por: 'Maria', registrado_em: '2026-11-10T14:00:00.000Z', conta: 'Secretaria de Teste', excecao: false, cancelada_em: null, cancelada_por: null });
    }
    let leituras = 0, falhar = false;
    await context.route(url => url.pathname.endsWith('/rest/v1/solicitacoes') && url.searchParams.getAll('data').join() === 'gte.2026-11-13,lte.2026-11-13', async route => {
      leituras++;
      if (falhar) await route.fulfill({ status: 200, contentType: 'application/json', body: '{' });
      else await route.fallback();
    });
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await campoDaAgenda(page, 'data').selectOption('2026-11-13');
    await registrarPedido(page, { horario: '08:20' });
    await expect(campoDaAgenda(page, 'erro')).toContainText('Horário cheio: já há 6 voos locais');
    expect(leituras).toBe(1);
    expect(servidor.solicitacoes).toHaveLength(6);
    // A leitura falha: as conferências não são feitas, o servidor recusa, e o aviso é o mesmo; confirmado, o 7º fica registrado
    falhar = true;
    await campoDaAgenda(page, 'data').selectOption('2026-11-12');
    await campoDaAgenda(page, 'data').selectOption('2026-11-13');
    await registrarPedido(page, { aluno: 'Aluno 1000', horario: '08:20' });
    await expect(campoDaAgenda(page, 'erro')).toHaveText('Horário cheio: já há 6 voos locais (Voo Local, Voo Solo e TGL) às 08:20, o máximo no mesmo horário (determinação da diretoria). Próximo horário com vaga: 10:10. Para este voar como o 7º, clique em “Registrar mesmo assim”; para a escala pôr o voo em outro horário (ou na lista de espera das 08:20, se o aluno só pode nele), em “Sem confirmar o 7º”.');
    expect(servidor.solicitacoes).toHaveLength(6);
    falhar = false;
    await page.locator('#form-agenda [type="submit"]').click();
    await expect(page.locator('#toast-box')).toContainText('Pedido registrado para sex 13/11.');
    expect(servidor.solicitacoes.map(s => [s.aluno, s.limite_confirmado_por])).toContainEqual([1000, 'Operador de Teste']);
    // Registrado, só duas leituras: os pedidos da data dele e os de cada dia do calendário
    await expect(contagemDoDia(page, '2026-11-13')).toHaveText('7');
    expect(erros).toEqual([]);
    await context.close();
  });

  // A Secretaria lê os programas dos cursos: o aluno de um curso tem as missões dele, e o pedido leva a missão do curso
  test('a Secretaria vê as missões do curso do aluno e registra a missão do curso', async ({ page, context }) => {
    let n = 0;
    const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    const pp = { ...novoCurso([], { sigla: 'PP', nome: 'Piloto Privado', modelo: MODELOS['pp-acpm'] }, uuid).curso, versao: 1 };
    const docs = documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000, {}, { nm: 'Maria', curso: 'PP' }), aluno(1001)] }, AMANHA);
    const servidor = await instalarSupabaseFalso(context, { ...docs, cursos: cursosIniciais().map(c => (c.sigla === 'PP' ? pp : c)) });
    await entrar(page, CONTAS.secretaria);
    await campoDaAgenda(page, 'aluno').selectOption({ label: 'Maria' });
    await expect(missaoDoCursoNaAgenda(page, 'NAV-150NM')).toHaveText('NAV-150NM · Navegação · C152 · 3 h');
    await registrarPedido(page, { aluno: 'Maria', codigo: 'NAV-150NM', horario: '10:10' });
    await expect(linhasDosPedidos(page).first()).toContainText('NAV-150NM · C152');
    expect(servidor.solicitacoes.map(s => [s.missao, s.recurso, s.horas, s.missao_do_curso])).toEqual([['Navegação', 'C152', 3, pp.missoes.find(m => m.codigo === 'NAV-150NM').id]]);
  });

  // O horário exato que o voo não guarda (antes das 06:30 ou depois das 17:30, os do dia: minutoExato): o servidor aceita
  // os dois (a coluna só confere o formato), o pedido entra sem ele, e o aviso não chama o das 18:00 de "antes do primeiro
  // horário do dia"
  test('"Atualizar a escala" com os pedidos das 06:00 e das 18:00: o aviso diz que estão fora dos horários exatos do dia, antes ou depois', async ({ browser }) => {
    const context = await browser.newContext();
    await prepararContexto(context);
    const page = await context.newPage();
    const docs = documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000, { fly: false }), aluno(1001, { fly: false })] }, AMANHA);
    const servidor = await instalarSupabaseFalso(context, docs);
    servidor.solicitacoes.push(pedidoDe(1, AMANHA, { horario: '06:00', recurso: 'C152', ...APROVADO }),
      pedidoDe(2, AMANHA, { aluno: 1001, aluno_nome: 'Aluno 1001', horario: '18:00', recurso: 'C152', ...APROVADO }));
    const erros = vigiarErros(page);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'proc');
    await atualizarAEscala(page);
    await expect(page.locator('#toast-box')).toContainText('Escala atualizada: entraram Aluno 1000, Aluno 1001 · 2 pedidos fora dos horários exatos do dia (das 06:30 às 17:30), ' +
      'sem o horário exato (qualquer horário): Voo Local às 06:00 no C152; Voo Local às 18:00 no C152 · qua 11/11.');
    await expect(page.locator('#toast-box')).not.toContainText('antes do primeiro horário do dia');
    await expect.poll(() => servidor.dias.get(AMANHA).conteudo.importadas.toSorted()).toEqual([1, 2]);
    expect(erros).toEqual([]);
    await context.close();
  });

  // Sem os programas lidos, a importação não sabe se a missão do curso do pedido saiu do programa: o pedido espera (não
  // conta como importado), o app diz, e ele entra com ela depois de "Tentar de novo"
  test('"Atualizar a escala" sem os programas dos cursos lidos: o pedido com a missão do curso espera e entra com ela depois', async ({ browser }) => {
    const context = await browser.newContext();
    await prepararContexto(context);
    const page = await context.newPage();
    let n = 0;
    const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    const pp = { ...novoCurso([], { sigla: 'PP', nome: 'Piloto Privado', modelo: MODELOS['pp-acpm'] }, uuid).curso, versao: 1 };
    const docs = documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000, { fly: false }, { nm: 'Maria', curso: 'PP' }), aluno(1001, { fly: false })] }, AMANHA);
    const servidor = await instalarSupabaseFalso(context, { ...docs, cursos: cursosIniciais().map(c => (c.sigla === 'PP' ? pp : c)) });
    servidor.solicitacoes.push(pedidoDe(1, AMANHA, { aluno_nome: 'Maria', missao: 'Navegação', horas: 3, recurso: 'C152', missao_do_curso: pp.missoes.find(m => m.codigo === 'NAV-150NM').id, ...APROVADO }),
      pedidoDe(2, AMANHA, { aluno: 1001, aluno_nome: 'Aluno 1001', horario: '10:10', recurso: 'C152', ...APROVADO }));
    servidor.falhar('/rpc/programa_dos_cursos');
    const erros = vigiarErros(page, { statusEsperados: [503] });
    await entrar(page, CONTAS.operador);
    await expect(page.locator('#aviso-dados')).toBeVisible();
    await irPara(page, 'proc');
    await atualizarAEscala(page);
    await expect(page.locator('#toast-box')).toContainText('Escala atualizada: entrou Aluno 1001 · 1 pedido com a missão do curso espera os programas dos cursos, que não foram lidos: atualize de novo depois de lê-los · qua 11/11.');
    await expect.poll(() => servidor.dias.get(AMANHA).conteudo.importadas).toEqual([2]);
    expect(servidor.dias.get(AMANHA).conteudo.pedidos[1000].fly).toBe(false);
    await page.locator('#btn-tentar-dados').click();
    await expect(page.locator('#aviso-dados')).toBeHidden();
    await atualizarAEscala(page);
    await expect(page.locator('#toast-box')).toContainText('Escala atualizada: entrou Maria · qua 11/11.');
    await expect.poll(() => { const p = servidor.dias.get(AMANHA).conteudo.pedidos[1000]; return [p.fly, p.etapa, p.cursoDaEtapa]; }).toEqual([true, 'NAV-150NM', 'PP']);
    expect(erros).toEqual([]);
    await context.close();
  });

  // Sem aprovação (Pedro, 30/11): o app registra sempre com p_aprovar false, e o servidor guarda o pedido sem ela; o do
  // operador e o da secretaria são iguais ("Registrar pedido"). A 2ª preferência vai com ele
  for (const [quem, conta] of [['do operador', CONTAS.operador], ['da secretaria', CONTAS.secretaria]]) {
    test(`o pedido ${quem} vai sem aprovação, com "Registrar pedido"`, async ({ page, context }) => {
      const servidor = await instalarSupabaseFalso(context, comAlunos());
      const enviados = [];
      page.on('request', r => { if (r.url().endsWith('/rpc/registrar_solicitacao')) enviados.push(r.postDataJSON().p_aprovar); });
      await entrar(page, conta);
      await irPara(page, 'age');
      await expect(enviarDaAgenda(page)).toHaveText('Registrar pedido');
      await expect(page.locator('#ag-registrar')).toHaveCount(0);
      await registrarPedido(page, { horario: '08:20', horario2: '10:10' });
      await expect(page.locator('#toast-box')).toContainText('Pedido registrado');
      await expect(page.locator('#toast-box')).not.toContainText('aprova');
      expect(enviados).toEqual([false]);
      expect(servidor.solicitacoes.map(s => [s.aluno, s.aprovada_por, s.horario2])).toEqual([[1000, null, '10:10']]);
    });
  }

  // O Pedro, na prévia: "I am making pedidos sem aprovar and they are not shown as requiring approval"; sem a aprovação, o
  // roteiro é o do pedido onde ele está (nos dois modos: test/e2e/telas/pedido-em-outra-data.js)
  test('na data aberta: o pedido é listado em "Pedidos", sem "Aprovar"; o cartão o conta; nada aguarda aprovação', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    await entrar(page, CONTAS.operador);
    await naDataAberta(page, { dia: AMANHA });
    expect(servidor.solicitacoes.map(s => [s.aluno, s.data, s.aprovada_por])).toEqual([[1000, AMANHA, null]]);
  });

  test('depois do prazo da data aberta: o pedido vai para a data do campo; o aviso diz a data, e o calendário a conta, que abre com ele listado', async ({ page, context }) => {
    await context.clock.setFixedTime(SABADO_AO_MEIO_DIA);
    const servidor = await instalarSupabaseFalso(context, documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000), aluno(1001)] }, '2026-11-30'));
    await entrar(page, CONTAS.operador);
    await emOutraData(page, { aberta: '2026-11-30', dia: '2026-12-01', rotulo: 'ter 01/12' });
    expect(servidor.solicitacoes.map(s => [s.aluno, s.data, s.aprovada_por])).toEqual([[1000, '2026-12-01', null]]);
  });

  // A Secretaria abre na primeira data que aceita pedidos (a terça, 01/12, no sábado depois das 10:00): o pedido de outra data
  // é o de uma escolhida; o calendário o conta no dia dele, sem marca de aprovação
  test('o pedido da Secretaria em outra data: o calendário conta o dia, sem marca de aprovação', async ({ page, context }) => {
    await context.clock.setFixedTime(SABADO_AO_MEIO_DIA);
    await instalarSupabaseFalso(context, documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000), aluno(1001)] }, '2026-12-01'));
    await entrar(page, CONTAS.secretaria);
    await irPara(page, 'age');
    await abrirOTrilho(page);
    await expect(dataAberta(page)).toHaveAttribute('data-data', '2026-12-01');
    await campoDaAgenda(page, 'data').selectOption('2026-12-02');
    await registrarPedido(page, { horario: '08:20' });
    await expect(page.locator('#toast-box')).toContainText('Pedido registrado para qua 02/12.');
    await expect(contagemDoDia(page, '2026-12-02')).toHaveText('1');
    await expect(diaDoCalendario(page, '2026-12-02')).not.toHaveClass(/\baguarda\b/);
    await expect(page.locator('#agenda-aguardando-outras')).toHaveCount(0);
  });

  // Outra pessoa registra para a data do campo, que não é a aberta: abrir a Agenda de novo lê os pedidos dela
  test('a Agenda aberta de novo lê também os pedidos da data do pedido', async ({ page, context }) => {
    await context.clock.setFixedTime(new Date('2026-11-10T13:30:00-03:00'));
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await expect(campoDaAgenda(page, 'data')).toHaveValue('2026-11-12');
    servidor.solicitacoes.push(pedidoDe(1, '2026-11-12'));
    await irPara(page, 'esc');
    await irPara(page, 'age');
    await registrarPedido(page, { horario: '10:10' });
    await expect(campoDaAgenda(page, 'erro')).toContainText('Aluno 1000 já tem voo marcado em 12/11: Voo Local às 08:20.');
    expect(servidor.solicitacoes).toHaveLength(1);
  });

  // A data acabou de abrir e os pedidos dela ainda chegam: o registro espera por eles
  test('registrar enquanto os pedidos da data aberta chegam espera por eles', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    servidor.solicitacoes.push(pedidoDe(1, '2026-11-12'));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    const soltar = await segurarPedidos(context, '2026-11-12');
    await diaSeguinte(page);
    await expect(page.locator('#age')).toHaveText('Lendo os pedidos desta data…');
    await registrarPedido(page, { horario: '10:10' });
    const registrar = page.locator('#form-agenda [type="submit"]');
    await expect(registrar).toHaveText('Registrando…');
    soltar();
    await expect(campoDaAgenda(page, 'erro')).toContainText('Aluno 1000 já tem voo marcado em 12/11: Voo Local às 08:20.');
    await expect(registrar).toHaveText('Registrar mesmo assim');
    expect(servidor.solicitacoes).toHaveLength(1);
  });

  test('dois cliques em Registrar enquanto os pedidos da outra data chegam registram um pedido só', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    const soltar = await segurarPedidos(context, '2026-11-13');
    await campoDaAgenda(page, 'data').selectOption('2026-11-13');
    await registrarPedido(page, { horario: '10:10' });
    const registrar = page.locator('#form-agenda [type="submit"]');
    await expect(registrar).toHaveText('Registrando…');
    await expect(page.locator('#form-agenda')).toHaveAttribute('aria-busy', 'true');
    await registrar.click();
    soltar();
    await expect(page.locator('#toast-box')).toContainText('Pedido registrado para sex 13/11.');
    await expect(registrar).toHaveText('Registrar pedido');
    await expect(page.locator('#form-agenda')).not.toHaveAttribute('aria-busy');
    await expect(contagemDoDia(page, '2026-11-13')).toHaveText('1');
    expect(servidor.solicitacoes).toHaveLength(1);
    // O seguinte já vê o registrado: o mesmo pedido (D5)
    await registrarPedido(page, { horario: '10:10' });
    await expect(campoDaAgenda(page, 'erro')).toContainText('Aluno 1000 já tem este mesmo pedido em 13/11: Voo Local · C152 às 10:10, registrado por Maria.');
    expect(servidor.solicitacoes).toHaveLength(1);
  });

  test('a exceção da coordenação também registra uma vez só, e o botão volta ao nome dele', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    const excecao = campoDaAgenda(page, 'excecao');
    const nome = await excecao.textContent();
    const soltar = await segurarPedidos(context, '2026-11-10');
    await campoDaAgenda(page, 'data').selectOption('2026-11-10');
    await campoDaAgenda(page, 'aluno').selectOption({ label: 'Aluno 1000' });
    await campoDaAgenda(page, 'missao').selectOption('Voo Local');
    await campoDaAgenda(page, 'recurso').selectOption('C152');
    await campoDaAgenda(page, 'horario').selectOption('06:30');
    await campoDaAgenda(page, 'por').fill('Coordenação');
    await excecao.click();
    await expect(excecao).toHaveText('Registrando…');
    await excecao.click();
    soltar();
    await expect(page.locator('#toast-box')).toContainText('Pedido registrado para ter 10/11 pela Exceção da Coordenação.');
    await expect(excecao).toHaveText(nome);
    expect(servidor.solicitacoes).toHaveLength(1);
  });

  test('cancelar lê de novo os pedidos da data e os de cada dia do calendário', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    servidor.solicitacoes.push(pedidoDe(1, AMANHA));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await campoDaAgenda(page, 'por').fill('Maria');
    await escolherPedido(page, 1);
    const cancelar = acaoDoPedido(page, 'cancelar');
    await expect(contagemDoDia(page, AMANHA)).toHaveText('1');
    await cancelar.click();
    // Enquanto isso, outra pessoa registrou para o dia 13
    servidor.solicitacoes.push(pedidoDe(2, '2026-11-13'));
    await cancelar.click();
    await expect(contagemDoDia(page, '2026-11-13')).toHaveText('1');
    await expect(contagemDoDia(page, AMANHA)).toHaveCount(0);
    await expect(linhaDaLista(page, 1)).toHaveClass(/\bapagado\b/);
    expect(servidor.solicitacoes[0].cancelada_por).toBe('Maria');
  });

  test('o Gestor vê a agenda, sem registrar, editar nem cancelar', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    servidor.solicitacoes.push({ id: 1, data: AMANHA, aluno: 1000, aluno_nome: 'Aluno 1000', missao: 'Voo Local', janela: 'manha', horario: null,
      observacao: null, registrado_por: 'Maria', registrado_em: '2026-11-10T14:00:00.000Z', conta: 'Secretaria de Teste', excecao: false, cancelada_em: null, cancelada_por: null });
    await entrar(page, CONTAS.gestor);
    await irPara(page, 'age');
    await expect(linhasDosPedidos(page)).toHaveCount(1);
    // O pedido de antes, sem o recurso: só a missão; de um período, sem horário
    await expect(linhasDosPedidos(page).first().locator('.lista-l2-texto')).toHaveText('Voo Local · 1 h');
    await expect(page.locator('#form-agenda')).toBeHidden();
    await expect(page.locator('#det-age')).toContainText('Escolha um pedido na lista.');
    await expect(botaoDosPedidos(page, 'novo')).toBeHidden();
    await escolherPedido(page, 1);
    await expect(detalheDoPedido(page)).toBeVisible();
    await expect(acaoDoPedido(page, 'editar')).toHaveCount(0);
    await expect(acaoDoPedido(page, 'cancelar')).toHaveCount(0);
    await expect(acaoDoPedido(page, 'repetir')).toHaveCount(0);
    await expect(acaoDoPedido(page, 'aprovar')).toHaveCount(0);
  });

  // Um clique a mais enquanto o servidor não respondeu não é outro pedido (nem outro voo na escala)
  test('o segundo clique em "Registrar pedido" antes da resposta não registra de novo', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    await entrar(page, CONTAS.secretaria);
    let chamadas = 0;
    page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/rpc/registrar_solicitacao')) chamadas++; });
    const liberar = servidor.segurar('/rpc/registrar_solicitacao');
    await registrarPedido(page, { aluno: 'Aluno 1000', missao: 'Navegação', recurso: 'PA-34', horario: '07:30' });
    await page.locator('#form-agenda [type="submit"]').click();
    await campoDaAgenda(page, 'por').press('Enter');
    liberar();
    await expect(linhasDosPedidos(page)).toHaveCount(1);
    await expect(campoDaAgenda(page, 'aluno')).toHaveValue('');
    expect(chamadas).toBe(1);
    // O pedido seguinte é registrado normalmente
    await registrarPedido(page, { aluno: 'Aluno 1001', missao: 'Navegação', recurso: 'PA-34', horario: '08:00' });
    await expect(linhasDosPedidos(page)).toHaveCount(2);
    expect(servidor.solicitacoes.map(s => [s.aluno, s.horario])).toEqual([[1000, '07:30'], [1001, '08:00']]);
  });

  // A rede que cai no meio do registro: não se sabe se ele chegou, e o app não tenta de novo sozinho
  // #125, a revisão: o app publicado antes da migração da chave (o PostgREST não acha a função de 17 argumentos)
  for (const perdida of [false, true]) {
    test(`com o banco ainda sem a chave do registro, ${perdida ? 'a resposta perdida não diz que o pedido não foi registrado' : 'o pedido é registrado'}`, async ({ browser }) => {
      const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
      await prepararContexto(contexto);
      const servidor = await instalarSupabaseFalso(contexto, comAlunos());
      const page = await contexto.newPage();
      const erros = vigiarErros(page, { statusEsperados: [404], ignorar: [/ERR_CONNECTION_RESET/, /Failed to fetch/] });
      await entrar(page, CONTAS.secretaria);
      await irPara(page, 'age');
      await page.route('**/rpc/registrar_solicitacao', rota => ('p_chave' in rota.request().postDataJSON()
        ? rota.fulfill({ status: 404, json: { code: 'PGRST202', message: 'Could not find the function' } }) : rota.fallback()));
      if (perdida) servidor.perderRespostas('registrar_solicitacao');
      await registrarPedido(page, { aluno: 'Aluno 1001', horario: '14:30', por: 'Maria' });
      if (perdida) {
        await expect(campoDaAgenda(page, 'erro')).toContainText('Sem resposta do servidor: não se sabe se o pedido foi registrado.');
        await expect(linhasDosPedidos(page)).toHaveCount(1);
        await enviarDaAgenda(page).click();
        await expect(campoDaAgenda(page, 'erro')).toContainText('já tem este mesmo pedido');
      } else await expect(page.locator('#toast-box')).toContainText('Pedido registrado.');
      expect(servidor.solicitacoes.map(p => p.aluno)).toEqual([1001]);
      expect(erros).toEqual([]);
      await contexto.close();
    });
  }

  test('o registro sem resposta não é repetido', async ({ browser }) => {
    const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await prepararContexto(contexto);
    const servidor = await instalarSupabaseFalso(contexto, comAlunos());
    const page = await contexto.newPage();
    const erros = vigiarErros(page, { statusEsperados: [503], ignorar: [/ERR_FAILED/] });
    let chamadas = 0;
    await page.route('**/rpc/registrar_solicitacao', async route => {
      chamadas++;
      await route.abort();
    });
    await entrar(page, CONTAS.secretaria);
    await registrarPedido(page, { aluno: 'Aluno 1000', missao: 'Navegação', recurso: 'C152', horario: '08:20' });
    await expect(campoDaAgenda(page, 'erro')).toHaveText('Não foi possível registrar o pedido. Verifique a conexão e tente de novo.');
    expect(chamadas).toBe(1);
    expect(servidor.solicitacoes).toEqual([]);
    expect(erros).toEqual([]);
    await contexto.close();
  });

  // D5 (fumaça, C13): o servidor grava o pedido, e a resposta se perde (a conexão cai). O app relê os pedidos da data, acha o
  // pedido igual que esta conta acabou de registrar e o trata como registrado (o aviso diz), em vez de pedir um segundo
  // clique que o registraria de novo. E o pedido igual que já está na data pede a confirmação antes de registrar outro
  test('a resposta perdida do registro: o pedido gravado no servidor é achado na releitura, e o segundo igual pede a confirmação', async ({ browser }) => {
    const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await prepararContexto(contexto);
    const servidor = await instalarSupabaseFalso(contexto, comAlunos());
    const page = await contexto.newPage();
    const erros = vigiarErros(page, { ignorar: [/ERR_CONNECTION_RESET/, /Failed to fetch/] });
    const doAluno = () => servidor.solicitacoes.filter(p => p.aluno === 1001 && !p.cancelada_em);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    servidor.perderRespostas('registrar_solicitacao');
    await registrarPedido(page, { aluno: 'Aluno 1001', horario: '14:30', por: 'Coordenação' });
    await expect(page.locator('#toast-box')).toContainText('A resposta do servidor não chegou, mas o pedido foi registrado (conferido na lista de pedidos).');
    await expect(page.locator('#toast-box')).toContainText('Aluno 1001');
    await expect(campoDaAgenda(page, 'erro')).toHaveText('');
    expect(doAluno()).toHaveLength(1);
    await expect(linhaDaLista(page, doAluno()[0].id)).toBeVisible();
    expect(servidor.requisicoes.filter(r => r.funcao === 'registrar_solicitacao').map(r => r.status)).toEqual(['perdida']);

    // O mesmo pedido de novo: o aviso diz que ele já está na data, e só "Registrar mesmo assim" registra outro
    await registrarPedido(page, { aluno: 'Aluno 1001', horario: '14:30', por: 'Coordenação' });
    await expect(campoDaAgenda(page, 'erro')).toContainText('Aluno 1001 já tem este mesmo pedido em 11/11: Voo Local · C152 às 14:30, registrado por Coordenação. É mais um voo igual?');
    expect(doAluno()).toHaveLength(1);
    await enviarDaAgenda(page).click();
    await expect(page.locator('#toast-box')).toContainText(/Pedido registrado: Aluno 1001/);
    expect(doAluno()).toHaveLength(2);
    // A chave é do envio (#125): o mesmo pedido, confirmado, é mais um, com outra
    const chaves = doAluno().map(p => p.chave_do_registro);
    for (const chave of chaves) expect(chave).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Set(chaves).size).toBe(2);
    expect(erros).toEqual([]);
    await contexto.close();
  });

  // D5, revisão: a lista dos pedidos da data que esta aba tem pode ser de antes (a vigia lê a cada minuto). O mesmo pedido,
  // registrado por outra aba (a mesma conta, a mesma pessoa) antes do clique e que esta aba não leu, não é o pedido sem
  // resposta: ele tem outra chave (#125). O app não diz que registrou, a lista é lida de novo, e o clique seguinte diz que o
  // mesmo pedido já está na data
  test('a resposta perdida depois do mesmo pedido de outra aba, que esta não leu: o app não diz que registrou, e o clique seguinte pede a confirmação', async ({ browser }) => {
    const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await prepararContexto(contexto);
    const servidor = await instalarSupabaseFalso(contexto, comAlunos());
    const page = await contexto.newPage();
    const erros = vigiarErros(page, { ignorar: [/ERR_CONNECTION_RESET/, /Failed to fetch/] });
    const doAluno = () => servidor.solicitacoes.filter(p => p.aluno === 1001 && !p.cancelada_em);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    // A outra aba (a mesma sessão) registra o pedido; esta ainda não o leu
    const outra = await contexto.newPage();
    const errosDaOutra = vigiarErros(outra);
    await outra.goto(URL_APP);
    await appPronto(outra);
    await irPara(outra, 'age');
    await registrarPedido(outra, { aluno: 'Aluno 1001', horario: '14:30', por: 'Coordenação' });
    await expect(outra.locator('#toast-box')).toContainText(/Pedido registrado: Aluno 1001/);
    expect(doAluno()).toHaveLength(1);
    await expect(linhaDaLista(page, doAluno()[0].id)).toHaveCount(0);

    // Um minuto depois, nesta aba, o mesmo pedido, e a conexão cai antes de chegar ao servidor
    const depois = new Date(AGORA).getTime() + 60000;
    await contexto.clock.setFixedTime(depois);
    servidor.acertarRelogio(depois);
    await page.route('**/rest/v1/rpc/registrar_solicitacao', rota => rota.abort('connectionreset'));
    await registrarPedido(page, { aluno: 'Aluno 1001', horario: '14:30', por: 'Coordenação' });
    await expect(campoDaAgenda(page, 'erro')).toHaveText('Não foi possível registrar o pedido. Verifique a conexão e tente de novo.');
    await expect(page.locator('#toast-box')).not.toContainText('o pedido foi registrado');
    expect(doAluno()).toHaveLength(1);
    // A lista, lida de novo, mostra o pedido da outra aba
    await expect(linhaDaLista(page, doAluno()[0].id)).toBeVisible();
    await page.unroute('**/rest/v1/rpc/registrar_solicitacao');
    await enviarDaAgenda(page).click();
    await expect(campoDaAgenda(page, 'erro')).toContainText('Aluno 1001 já tem este mesmo pedido em 11/11');
    expect(doAluno()).toHaveLength(1);
    expect(erros).toEqual([]);
    expect(errosDaOutra).toEqual([]);
    await contexto.close();
  });

  // #125: sem resposta, e a releitura também falha: não se sabe. A nova tentativa do mesmo pedido leva a mesma chave, e o
  // servidor devolve o que já registrou, mesmo com a lista mostrando o pedido (é o dela, e não "mais um voo igual")
  async function registroSemSaber(browser) {
    const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await prepararContexto(contexto);
    const servidor = await instalarSupabaseFalso(contexto, comAlunos());
    const page = await contexto.newPage();
    const erros = vigiarErros(page, { statusEsperados: [409, 500], ignorar: [/ERR_CONNECTION_RESET/, /Failed to fetch/] });
    const chaves = [];
    page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/rpc/registrar_solicitacao')) chaves.push(r.postDataJSON().p_chave); });
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await expect(linhasDosPedidos(page)).toHaveCount(0);
    // A leitura recusada (500: a biblioteca do Supabase repete sozinha, por segundos, a que fica sem resposta)
    await page.route('**/rest/v1/solicitacoes*', rota => rota.fulfill({ status: 500, json: { message: 'fora do ar' } }));
    servidor.perderRespostas('registrar_solicitacao');
    await registrarPedido(page, { aluno: 'Aluno 1001', horario: '14:30', por: 'Coordenação' });
    await expect(campoDaAgenda(page, 'erro')).toContainText('Sem resposta do servidor: não se sabe se o pedido foi registrado.');
    await page.unroute('**/rest/v1/solicitacoes*');
    const doAluno = () => servidor.solicitacoes.filter(p => p.aluno === 1001);
    expect(doAluno()).toHaveLength(1);
    const fim = async () => { expect(erros).toEqual([]); await contexto.close(); };
    return { page, chaves, doAluno, fim };
  }

  for (const lida of [false, true]) {
    test(`a nova tentativa do registro sem resposta leva a mesma chave: um pedido só${lida ? ', com a lista já lida de novo' : ''}`, async ({ browser }) => {
      const { page, chaves, doAluno, fim } = await registroSemSaber(browser);
      if (lida) {
        await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'acpm4_agenda' })));
        await expect(linhaDaLista(page, doAluno()[0].id)).toBeVisible();
      }
      await enviarDaAgenda(page).click();
      await expect(page.locator('#toast-box')).toContainText(/Pedido registrado: Aluno 1001/);
      await expect(campoDaAgenda(page, 'erro')).toHaveText('');
      expect(doAluno()).toHaveLength(1);
      expect(chaves).toHaveLength(2);
      expect(chaves[0]).toMatch(/^[0-9a-f-]{36}$/);
      expect(chaves[1]).toBe(chaves[0]);
      await fim();
    });
  }

  const MUDOU = 'Este pedido já foi registrado e mudou depois (ou foi cancelado)';
  test('a nova tentativa depois de o pedido ser cancelado em outro computador: o app diz, não registra outro, e o clique seguinte é outro envio', async ({ browser }) => {
    const { page, chaves, doAluno, fim } = await registroSemSaber(browser);
    doAluno()[0].cancelada_em = AGORA;
    await enviarDaAgenda(page).click();
    await expect(campoDaAgenda(page, 'erro')).toContainText(MUDOU);
    expect(doAluno()).toHaveLength(1);
    expect(chaves[1]).toBe(chaves[0]);
    await enviarDaAgenda(page).click();
    await expect(page.locator('#toast-box')).toContainText(/Pedido registrado: Aluno 1001/);
    expect(doAluno()).toHaveLength(2);
    expect(chaves[2]).not.toBe(chaves[0]);
    await fim();
  });

  test('"Registrar de novo…" do pedido sem resposta é outro envio: pede a confirmação e registra mais um', async ({ browser }) => {
    const { page, chaves, doAluno, fim } = await registroSemSaber(browser);
    await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'acpm4_agenda' })));
    await expect(linhaDaLista(page, doAluno()[0].id)).toBeVisible();
    await escolherPedido(page, doAluno()[0].id);
    await acaoDoPedido(page, 'repetir').click();
    await campoDaAgenda(page, 'por').fill('Coordenação');
    await enviarDaAgenda(page).click();
    await expect(campoDaAgenda(page, 'erro')).toContainText('já tem este mesmo pedido em 11/11');
    expect(chaves).toHaveLength(1);
    await enviarDaAgenda(page).click();
    await expect(page.locator('#toast-box')).toContainText(/Pedido registrado: Aluno 1001/);
    expect(doAluno()).toHaveLength(2);
    expect(chaves[1]).not.toBe(chaves[0]);
    await fim();
  });

  // "Atualizar a escala" que termina depois de trocar de data não grava nada na data nova
  test('trocar de data durante "Atualizar a escala" não grava nada', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000, { fly: false })] }, AMANHA));
    servidor.solicitacoes.push({
      id: 1, data: AMANHA, aluno: 1000, aluno_nome: 'Aluno 1000', missao: 'Voo Local', janela: 'tarde', horario: null, observacao: null,
      registrado_por: 'Secretaria', registrado_em: '2026-11-10T12:00:00.000Z', excecao: false, cancelada_em: null, cancelada_por: null, ...APROVADO
    });
    await entrar(page, CONTAS.operador);
    await irPara(page, 'proc');
    const liberar = servidor.segurar('/rest/v1/solicitacoes');
    await botaoAtualizarAEscala(page).click();
    await diaSeguinte(page);
    // A data nova já aberta (o rótulo muda depois de carregar)
    await expect(rotuloDaData(page)).toContainText('12/11');
    liberar();
    await expect(page.locator('#toast-box')).toContainText('A data mudou durante a atualização da escala: nada foi gravado. Atualize de novo na data certa.');
    const dia = servidor.dias.get('2026-11-12');
    expect(dia && dia.conteudo.pedidos[1000] && dia.conteudo.pedidos[1000].fly).toBeFalsy();
    expect(servidor.dias.get(AMANHA).conteudo.pedidos[1000].fly).toBe(false);
  });
});

// A página dos pedidos (D2) no modo compartilhado: "Registrar pedido" e "Sem confirmar o 7º" só pelo teclado (o aviso, a
// linha de estado do formulário e a linha do pedido à vista), a Secretaria e o Operador que editam pedidos (sem
// aprovação: Pedro, 30/11). D3: os pedidos em dia (a vigia a cada minuto, com o relógio dos testes: nada espera o
// tempo de verdade) e o aviso das novidades
test.describe('A página dos pedidos (modo compartilhado)', () => {
  // Um pedido já no servidor, com as colunas do banco (as da aprovação, vazias e sem uso; as da edição)
  const noServidor = (id, extra = {}) => ({
    ...pedidoDe(id, AMANHA, { recurso: 'C152', horario2: null, missao_do_curso: null, usuario: null, limite_confirmado_por: null, limite_confirmado_em: null }),
    aprovada_em: null, aprovada_por: null, aprovada_usuario: null, aprovacao_retirada_em: null, aprovacao_retirada_por: null, aprovacao_retirada_usuario: null,
    editada_em: null, editada_por: null, editada_usuario: null, ...extra
  });
  // Escolhe a opção pelo texto digitado no campo (a busca do próprio campo), e vai para o seguinte com Tab
  const digitarETab = async (page, texto) => { await page.keyboard.type(texto); await page.keyboard.press('Tab'); };
  // O formulário inteiro pelo teclado, do Aluno até o botão (a 2ª preferência e a duração ficam como estão)
  async function preencherPeloTeclado(page, { aluno, horario, por = 'Maria' }) {
    await campoDaAgenda(page, 'aluno').focus();
    await digitarETab(page, aluno);
    await digitarETab(page, 'Voo Local');
    await digitarETab(page, 'C152');
    await digitarETab(page, horario);
    await page.keyboard.press('Tab'); // a 2ª preferência
    await page.keyboard.press('Tab'); // a duração
    await digitarETab(page, por);
    await page.keyboard.press('Tab'); // a observação
  }

  test('"Registrar pedido" só pelo teclado: o aviso, a linha de estado e a linha à vista; dois alunos com o mesmo nome', async ({ page, context }) => {
    const docs = documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000, { fly: false }, { nm: 'Maria Silva' }), aluno(1001, { fly: false }, { nm: 'Maria Silva' }),
      ...Array.from({ length: 24 }, (_, i) => aluno(1002 + i, { fly: false }))] }, AMANHA);
    const servidor = await instalarSupabaseFalso(context, docs);
    // A outra Maria Silva já tem pedido, e a lista é comprida: a linha nova fica embaixo
    servidor.solicitacoes.push(noServidor(1, { aluno: 1001, aluno_nome: 'Maria Silva', horario: '06:30' }),
      ...Array.from({ length: 24 }, (_, i) => noServidor(2 + i, { aluno: 1002 + i, aluno_nome: `Aluno ${1002 + i}`, horario: '06:30' })));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await expect(linhasDosPedidos(page)).toHaveCount(25);
    await preencherPeloTeclado(page, { aluno: 'Maria Silva', horario: '16:20' });
    await expect(enviarDaAgenda(page)).toBeFocused();
    await expect(enviarDaAgenda(page)).toHaveText('Registrar pedido');
    await page.keyboard.press('Enter');
    await expect(page.locator('#toast-box')).toContainText(/Pedido registrado: .+ na escala \d\d:\d\d\./);
    await expect(estadoDoFormulario(page)).toHaveText('Último pedido: Maria Silva · Voo Local · C152 às 16:20 · na escala 16:20.');
    const novo = servidor.solicitacoes.at(-1);
    expect([novo.aluno, novo.horario, novo.aprovada_por]).toEqual([1000, '16:20', null]);
    await expect(linhaDaLista(page, novo.id)).toHaveAttribute('data-recente', '');
    await expect(linhaDaLista(page, novo.id)).toBeInViewport();
    await expect(page.locator('#age > li[data-recente]')).toHaveCount(1);
    await expect(linhaDaLista(page, novo.id)).toContainText('16:20');
    // Entrou na escala da data (gravada), com o aluno certo
    await expect.poll(() => servidor.dias.get(AMANHA).conteudo.importadas).toEqual([novo.id]);
    expect(servidor.dias.get(AMANHA).conteudo.pedidos[1000].solicitacao).toBe(novo.id);
    // O formulário fica para o próximo, com o foco no Aluno
    await expect(campoDaAgenda(page, 'aluno')).toHaveValue('');
  });

  test('"Sem confirmar o 7º" pelo teclado, com o aviso dele; a recusa do servidor (o 6º registrado em outro computador) arma os dois botões; "Registrar mesmo assim" ainda registra a confirmação', async ({ browser }) => {
    const context = await browser.newContext();
    await prepararContexto(context);
    const page = await context.newPage();
    const erros = vigiarErros(page, { statusEsperados: [422] });
    const docs = documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000, { fly: false }), aluno(1001, { fly: false }), ...Array.from({ length: 6 }, (_, i) => aluno(1010 + i, { fly: false }))] }, AMANHA);
    const servidor = await instalarSupabaseFalso(context, docs);
    servidor.solicitacoes.push(...Array.from({ length: 5 }, (_, i) => noServidor(1 + i, { aluno: 1010 + i, aluno_nome: `Aluno ${1010 + i}` })));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await expect(linhasDosPedidos(page)).toHaveCount(5);
    // O 6º, em outro computador: este não leu de novo, e quem recusa é o servidor
    servidor.solicitacoes.push(noServidor(6, { aluno: 1015, aluno_nome: 'Aluno 1015' }));
    await preencherPeloTeclado(page, { aluno: 'Aluno 1000', horario: '08:20' });
    await page.keyboard.press('Enter');
    await expect(campoDaAgenda(page, 'erro')).toHaveText('Horário cheio: já há 6 voos locais (Voo Local, Voo Solo e TGL) às 08:20, o máximo no mesmo horário (determinação da diretoria). Próximo horário com vaga: 10:10. Para este voar como o 7º, clique em “Registrar mesmo assim”; para a escala pôr o voo em outro horário (ou na lista de espera das 08:20, se o aluno só pode nele), em “Sem confirmar o 7º”.');
    await expect(enviarDaAgenda(page)).toHaveText('Registrar mesmo assim');
    await expect(campoDaAgenda(page, 'esperar')).toBeVisible();
    expect(servidor.solicitacoes).toHaveLength(6);
    // Pelo teclado: de "Registrar mesmo assim", Tab chega a "Sem confirmar o 7º"
    await expect(enviarDaAgenda(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(campoDaAgenda(page, 'esperar')).toBeFocused();
    await expect(campoDaAgenda(page, 'esperar')).toHaveText('Sem confirmar o 7º');
    await page.keyboard.press('Enter');
    await expect(page.locator('#toast-box')).toContainText('Sem a confirmação do 7º local às 08:20 (já há 6): a escala o põe em outro horário.');
    await expect(estadoDoFormulario(page)).toContainText('Último pedido: Aluno 1000 · Voo Local · C152 às 08:20');
    const semConfirmar = servidor.solicitacoes.at(-1);
    expect([semConfirmar.aluno, semConfirmar.limite_confirmado_por, semConfirmar.aprovada_em]).toEqual([1000, null, null]);
    await expect(campoDaAgenda(page, 'esperar')).toBeHidden();
    // O seguinte confirma o 8º: a confirmação fica registrada
    await preencherPeloTeclado(page, { aluno: 'Aluno 1001', horario: '08:20' });
    await page.keyboard.press('Enter');
    await expect(campoDaAgenda(page, 'erro')).toContainText('já há 7 voos locais');
    await expect(enviarDaAgenda(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#toast-box')).toContainText(/Pedido registrado: .+ na escala \d\d:\d\d\./);
    const confirmado = servidor.solicitacoes.at(-1);
    expect([confirmado.aluno, confirmado.limite_confirmado_por]).toEqual([1001, 'Operador de Teste']);
    expect(erros).toEqual([]);
    await context.close();
  });

  // Pedro, 30/11: "there should only be pedidos from now on" e "Make pedidos editable". A Secretaria registra (sem
  // "Aprovar" na lista) e edita o pedido dela: nada muda na escala (quem a opera é o Operador); o Operador vê o pedido
  // editado, que o Processamento diz que entra com "Atualizar a escala", e o põe na escala no horário editado
  test('a Secretaria registra e edita o pedido dela (sem aprovação); o Operador o vê editado, e "Atualizar a escala" o põe na escala no horário novo', async ({ browser }) => {
    const servidor = criarSupabaseFalso(comAlunos());
    const abrirComo = async conta => {
      const context = await browser.newContext();
      await prepararContexto(context);
      await servidor.instalar(context);
      const page = await context.newPage();
      await entrar(page, conta);
      await irPara(page, 'age');
      return { context, page };
    };
    const secretaria = await abrirComo(CONTAS.secretaria);
    const s = secretaria.page;
    await expect(enviarDaAgenda(s)).toHaveText('Registrar pedido');
    await registrarPedido(s, { horario: '08:20' });
    await expect(s.locator('#toast-box')).toContainText('Pedido registrado');
    await expect(s.locator('#toast-box')).not.toContainText('aprova');
    const { id } = servidor.solicitacoes.at(-1);
    await expect(grupoDosPedidos(s, 'pedidos')).toBeVisible();
    await expect(grupoDosPedidos(s, 'aguardando')).toHaveCount(0);
    await expect(linhaDaLista(s, id)).toBeVisible();
    await expect(linhaDaLista(s, id).locator('[data-act="aprovar-pedido"]')).toHaveCount(0);
    // Ela edita: o horário e a duração; a data e o aluno ficam travados
    await escolherPedido(s, id);
    await acaoDoPedido(s, 'editar').click();
    await expect(tituloDoFormulario(s)).toHaveText('Editar o pedido de Aluno 1000 (qua 11/11)');
    await expect(campoDaAgenda(s, 'data')).toBeDisabled();
    await expect(campoDaAgenda(s, 'aluno')).toBeDisabled();
    await expect(enviarDaAgenda(s)).toHaveText('Salvar alterações');
    await campoDaAgenda(s, 'horario').selectOption('10:10');
    await campoDaAgenda(s, 'horas').fill('1.5');
    await campoDaAgenda(s, 'por').fill('Júlia');
    await enviarDaAgenda(s).click();
    await expect(s.locator('#toast-box')).toContainText('Pedido editado');
    await expect(linhaDaLista(s, id)).toContainText('Editado por Júlia às 12:00');
    expect(servidor.solicitacoes).toHaveLength(1);
    expect(servidor.solicitacoes[0]).toMatchObject({ id, horario: '10:10', horas: 1.5, registrado_por: 'Maria', editada_por: 'Júlia', editada_usuario: CONTAS.secretaria.id, aprovada_em: null });
    // A secretaria não opera a escala: nada foi gravado no dia
    expect(servidor.gravacoes).toEqual([]);
    await secretaria.context.close();

    const operador = await abrirComo(CONTAS.operador);
    const o = operador.page;
    await expect(linhaDaLista(o, id)).toContainText('Editado por Júlia às 12:00');
    await escolherPedido(o, id);
    await expect(campoDoDetalhe(o, 'Editado por')).toHaveText('Júlia em 10/11 12:00');
    await expect(campoDoDetalhe(o, '1ª preferência')).toHaveText('10:10');
    await irPara(o, 'proc');
    await expect(situacaoNoProcessamento(o, 'p:' + id)).toHaveText('Entra com Atualizar a escala');
    await atualizarAEscala(o);
    await expect(o.locator('#toast-box')).toContainText('Escala atualizada: entrou Aluno 1000');
    await expect(situacaoNoProcessamento(o, '1000_0_1')).toHaveText(/^Na escala 10:10–11:40/);
    await expect.poll(() => servidor.dias.get(AMANHA).conteudo.importadas).toEqual([id]);
    await operador.context.close();
  });

  // O Operador edita o pedido que já voa (a data aberta, gravada): o voo muda na hora (a conciliação "editados"), com a
  // linha do Histórico; o mesmo pedido no servidor (editar_solicitacao, sem registrar outro)
  test('o Operador edita o horário e a duração do pedido que já voa: o voo muda na hora, e o Histórico diz', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000, { fly: false }), aluno(1001, { fly: false })] }, AMANHA));
    const funcoes = [];
    page.on('request', r => { const m = r.url().match(/\/rpc\/(registrar_solicitacao|editar_solicitacao)$/); if (m) funcoes.push(m[1]); });
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await registrarPedido(page, { aluno: 'Aluno 1001', horario: '08:20', por: 'Coordenação' });
    await expect(page.locator('#toast-box')).toContainText('Pedido registrado: Aluno 1001 na escala 08:20.');
    const { id } = servidor.solicitacoes.at(-1);
    await expect.poll(() => servidor.dias.get(AMANHA).conteudo.importadas).toEqual([id]);
    await editarPedido(page, id, { horario: '10:10', horas: 1.5, por: 'Coordenação' });
    await expect(page.locator('#toast-box')).toContainText('Pedido editado: Aluno 1001 na escala 10:10.');
    await expect(estadoDoFormulario(page)).toHaveText('Último pedido editado: Aluno 1001 · Voo Local · C152 às 10:10 · na escala 10:10.');
    expect(funcoes).toEqual(['registrar_solicitacao', 'editar_solicitacao']);
    expect(servidor.solicitacoes).toHaveLength(1);
    expect(servidor.solicitacoes[0]).toMatchObject({ id, horario: '10:10', horas: 1.5, editada_por: 'Coordenação' });
    await expect.poll(() => { const r = servidor.dias.get(AMANHA).conteudo.pedidos[1001]; return [r.jan, r.nb, r.solicitacao]; }).toEqual(['h610', 1.5, id]);
    await expect.poll(() => servidor.historico.map(h => h.descricao)).toContainEqual('Pedidos: pedido de Aluno 1001 editado por Coordenação (Voo Local · às 10:10 · 1,5 h)');
    await expect(linhaDaLista(page, id)).toContainText('Editado por Coordenação às 12:00 · Na escala 10:10');
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, '1001_0_1')).toHaveText(/^Na escala 10:10–11:40/);
    // O detalhe do Processamento diz quem editou (no lugar de "Aprovado por")
    await escolherNoProcessamento(page, '1001_0_1');
    await expect(campoDoProcessamento(page, 'Editado por')).toHaveText('Coordenação');
    await expect(campoDoProcessamento(page, 'Aprovado por')).toHaveCount(0);
  });

  test('dois alunos com o mesmo nome: o pedido do segundo é dele, na agenda e na escala (o nome não vira o primeiro)', async ({ page, context }) => {
    const docs = documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000, { fly: false }, { nm: 'Maria Silva' }), aluno(1001, { fly: false }, { nm: 'Maria Silva' })] }, AMANHA);
    const servidor = await instalarSupabaseFalso(context, docs);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await campoDaAgenda(page, 'aluno').selectOption('1001');
    await campoDaAgenda(page, 'missao').selectOption('Voo Local');
    await campoDaAgenda(page, 'recurso').selectOption('C152');
    await campoDaAgenda(page, 'horario').selectOption('08:20');
    await campoDaAgenda(page, 'por').fill('Maria');
    await enviarDaAgenda(page).click();
    await expect(page.locator('#toast-box')).toContainText(/Pedido registrado: .+ na escala \d\d:\d\d\./);
    const novo = servidor.solicitacoes.at(-1);
    expect([novo.aluno, novo.aluno_nome]).toEqual([1001, 'Maria Silva']);
    await expect.poll(() => servidor.dias.get(AMANHA).conteudo.importadas).toEqual([novo.id]);
    const { pedidos } = servidor.dias.get(AMANHA).conteudo;
    expect([pedidos[1001].solicitacao, pedidos[1000]?.solicitacao ?? null]).toEqual([novo.id, null]);
  });

  test('a escala mudou em outro computador: o pedido editado não entra na hora, o aviso pede "Atualizar"; depois dele, "Atualizar a escala" o põe lá', async ({ browser }) => {
    const docs = documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000, { fly: false }), aluno(1001, { fly: false }), aluno(1002, { fly: false })] }, AMANHA);
    const servidor = criarSupabaseFalso(docs);
    servidor.solicitacoes.push(noServidor(1), noServidor(2, { aluno: 1001, aluno_nome: 'Aluno 1001', horario: '10:10' }),
      noServidor(3, { aluno: 1002, aluno_nome: 'Aluno 1002', horario: '12:40' }));
    const abrirComo = async conta => {
      const context = await browser.newContext();
      await prepararContexto(context);
      await servidor.instalar(context);
      const page = await context.newPage();
      await entrar(page, conta);
      await irPara(page, 'age');
      return { context, page };
    };
    const a = await abrirComo(CONTAS.operador);
    const b = await abrirComo(CONTAS.operador);
    // B edita o 1 (fora da escala até aqui): ele entra, e a escala desta data é gravada
    await editarPedido(b.page, 1, { horario: '06:30', por: 'Coordenação' });
    await expect(b.page.locator('#toast-box')).toContainText(/Pedido editado: .+ na escala 06:30/);
    await expect.poll(() => servidor.dias.get(AMANHA).conteudo.importadas).toEqual([1]);
    // A, que leu a escala antes, edita o 2: ele não entra por cima da escala de B
    await editarPedido(a.page, 2, { horario: '11:30', por: 'Coordenação' });
    await expect(a.page.locator('#toast-box')).toContainText('Pedido editado. A escala desta data mudou em outro computador: “Atualizar” e depois “Atualizar a escala”, no Processamento.');
    await expect(avisoDosPedidos(a.page)).toContainText('A escala desta data mudou em outro computador.');
    await expect(botaoDosPedidos(a.page, 'atualizar-data')).toBeVisible();
    expect(servidor.solicitacoes.find(s => s.id === 2)).toMatchObject({ horario: '11:30', editada_por: 'Coordenação' });
    expect(servidor.dias.get(AMANHA).conteudo.importadas).toEqual([1]);
    // No Processamento, o aviso pede "Atualizar" (a escala desta data é a de antes); lida de novo, "Atualizar a escala" põe os
    // pedidos fora da escala (o 2, no horário editado, e o 3), sem apagar o 1
    await irPara(a.page, 'proc');
    await expect(botaoAtualizarAEscala(a.page)).toHaveCount(0);
    await a.page.locator('#proc-atualizar-data').click();
    await atualizarAEscala(a.page);
    await expect(a.page.locator('#toast-box')).toContainText('Escala atualizada: entraram Aluno 1001, Aluno 1002 · qua 11/11.');
    await expect.poll(() => [...servidor.dias.get(AMANHA).conteudo.importadas].sort()).toEqual([1, 2, 3]);
    await expect(situacaoNoProcessamento(a.page, '1001_0_1')).toHaveText(/^Na escala 11:30/);
    await a.context.close();
    await b.context.close();
  });

  test('outra data aberta enquanto o servidor diz se a escala mudou: o pedido fica editado, fora da escala, e o aviso diz', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    servidor.solicitacoes.push(noServidor(1));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    // Segura a pergunta "a escala mudou?" (a versão gravada da data) até a outra data abrir
    let soltar, perguntas = 0;
    const espera = new Promise(resolve => { soltar = resolve; });
    await context.route(url => url.pathname.endsWith('/rest/v1/dias') && url.searchParams.get('select') === 'versao', async route => { perguntas++; await espera; await route.fallback(); });
    await editarPedido(page, 1, { horario: '10:10', por: 'Coordenação' });
    await expect.poll(() => perguntas).toBe(1);
    await diaSeguinte(page);
    soltar();
    await expect(page.locator('#toast-box')).toContainText('Pedido editado. Outra data foi aberta enquanto isso: na data dele, “Atualizar a escala”, no Processamento, atualiza a escala.');
    expect(servidor.solicitacoes[0]).toMatchObject({ horario: '10:10', editada_por: 'Coordenação' });
    expect(servidor.dias.get(AMANHA).conteudo.importadas || []).toEqual([]);
  });

  // D3. O relógio dos testes (fixtures.js) anda os temporizadores: runFor passa um minuto sem esperar um
  const umMinuto = page => page.clock.runFor(60_000);

  test('D3: um pedido registrado em outro computador aparece em até um minuto, com o aviso; a escala da data gravada em outro computador, também', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await expect(linhasDosPedidos(page)).toHaveCount(0);
    // Outro computador registra um pedido: esta tela ainda não leu
    servidor.solicitacoes.push(noServidor(1));
    await expect(linhasDosPedidos(page)).toHaveCount(0);
    await umMinuto(page);
    await expect(linhaDaLista(page, 1)).toBeVisible();
    await expect(grupoDosPedidos(page, 'pedidos')).toBeVisible();
    await expect(page.locator('#toast-box')).toContainText('Pedidos de qua 11/11: 1 novo.');
    // Outro computador edita o pedido e grava a escala da data: a vigia pergunta pela escala, e o aviso pede "Atualizar"
    Object.assign(servidor.solicitacoes[0], { horario: '10:10', editada_em: '2026-11-10T15:00:00.000Z', editada_por: 'Outro Operador' });
    servidor.dias.get(AMANHA).versao++;
    await umMinuto(page);
    await expect(page.locator('#toast-box')).toContainText('Pedidos de qua 11/11: 1 editado.');
    await expect(avisoDosPedidos(page)).toContainText('A escala desta data mudou em outro computador.');
    await expect(linhaDaLista(page, 1)).toContainText('Editado por Outro Operador');
    await expect(linhaDaLista(page, 1).locator('.lista-meta')).toHaveText('10:10');
    await botaoDosPedidos(page, 'atualizar-data').click();
    await expect(avisoDosPedidos(page)).not.toContainText('mudou em outro computador');
    // A vigia só lê: nada foi gravado
    expect(servidor.gravacoes).toEqual([]);
  });

  test('D3: a página escondida não lê a cada minuto; de volta a ela, lê', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    let leituras = 0;
    page.on('request', r => { if (new URL(r.url()).pathname.endsWith('/rest/v1/solicitacoes')) leituras++; });
    const visibilidade = estado => page.evaluate(v => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
      document.dispatchEvent(new Event('visibilitychange'));
    }, estado);
    await visibilidade('hidden');
    servidor.solicitacoes.push(noServidor(1));
    await umMinuto(page);
    await umMinuto(page);
    await expect(linhasDosPedidos(page)).toHaveCount(0);
    expect(leituras).toBe(0);
    await visibilidade('visible');
    await expect(linhaDaLista(page, 1)).toBeVisible();
    await expect(page.locator('#toast-box')).toContainText('Pedidos de qua 11/11: 1 novo.');
    expect(leituras).toBe(1);
  });

  // Um C152 só e dois pedidos da agenda às 08:20, na escala: o 1º voa, o 2º espera a vaga (a espera da recusa, F1h; o 2º
  // só pode às 08:20, as limitações dele: Pedro, 30/11, sem elas o motor o poria em outro horário)
  // Aprovada (E): a escala aprovada com o voo do 1º fixo
  // extra(estado): o que o teste muda no dia antes de gravá-lo (o status de um voo, um aluno a mais)
  const SO_AS_08_20 = { limitacoes: { horarios: [{ de: 500, ate: 510 }] } };
  const comListaDeEspera = ({ espera, aprovada = false, extra = () => {} }) => {
    const estado = { ...estadoSintetico(), stu: [1000, 1001].map((id, i) => aluno(id, { p1: 500, p2: -1, jan: 'h500', solicitacao: i + 1 }, i ? SO_AS_08_20 : {})) };
    for (const r of espera ? apenas('C152', 'PP-LJV') : apenas('C152', 'PP-LJV', 'PR-BTB')) estado.av[r] = false;
    estado.importadas = [1, 2];
    if (aprovada) Object.assign(estado, { fixos: fixosAoAprovar({}, runAllocationEngine(estado).out), aprovacao: { em: '2026-11-10T18:00:00.000Z', por: 'Operador de Teste' } });
    extra(estado);
    return documentosAtuais(estado, AMANHA);
  };
  for (const espera of [true, false]) {
    test(`D3: o pedido cancelado em outro computador ${espera ? 'diz o 1º da lista de espera do horário dele, sem pôr ninguém na escala' : 'sem ninguém na lista de espera: só o cancelamento'}`, async ({ page, context }) => {
      const servidor = await instalarSupabaseFalso(context, comListaDeEspera({ espera }));
      servidor.solicitacoes.push(noServidor(1), noServidor(2, { aluno: 1001, aluno_nome: 'Aluno 1001' }));
      await entrar(page, CONTAS.operador);
      await irPara(page, 'age');
      await expect(linhasDosPedidos(page)).toHaveCount(2);
      Object.assign(servidor.solicitacoes[0], { cancelada_em: '2026-11-10T15:00:00.000Z', cancelada_por: 'Maria' });
      await umMinuto(page);
      await expect(page.locator('#toast-box')).toContainText('Pedidos de qua 11/11: 1 cancelado.');
      if (espera) await expect(page.locator('#toast-box')).toContainText('A vaga de Aluno 1000 às 08:20 fica livre quando o voo sair da escala; 1º na lista de espera: Aluno 1001.');
      // Os avisos de agora (o "não contém" do expect esperaria o aviso sair sozinho)
      else expect((await page.locator('#toast-box .toast').allTextContents()).join(' ')).not.toContain('lista de espera');
      // A revisão: o aviso que ninguém pediu fica o tempo de ler (o longo, mais que os 2,8 s de sempre), e depois sai
      if (espera) {
        await page.clock.runFor(5_000);
        await expect(page.locator('#toast-box')).toContainText('1º na lista de espera: Aluno 1001.');
        await page.clock.runFor(20_000);
        await expect(page.locator('#toast-box')).not.toContainText('1º na lista de espera');
      }
      // Ninguém foi posto na escala: o voo do cancelado continua lá até "Atualizar a escala" (o cancelamento de outro
      // computador não se aplica sozinho aqui), e nada foi gravado
      await irPara(page, 'proc');
      await expect(avisoDoProcessamento(page)).toContainText('1 cancelado ainda na escala.');
      await expect(situacaoNoProcessamento(page, '1000_0_1')).toHaveText('Pedido cancelado por Maria: sai com Atualizar a escala');
      expect(servidor.gravacoes).toEqual([]);
    });
  }

  // E (N14): o voo do pedido cancelado sai pela conciliação ("Atualizar a escala", no Processamento, G2), e a escala refeita em volta dos fixos (o padrão do R5, também na aprovada) dá
  // a vaga ao 1º da lista de espera do horário; o Histórico diz quem saiu e quem entrou. Na aprovada, quem entrou não fica fixo
  for (const aprovada of [false, true]) {
    test(`E: o pedido cancelado sai pela conciliação e a vaga vai ao 1º da lista de espera${aprovada ? ', na escala aprovada, sem fixar quem entrou' : ''}`, async ({ page, context }) => {
      const servidor = await instalarSupabaseFalso(context, comListaDeEspera({ espera: true, aprovada }));
      servidor.solicitacoes.push(noServidor(1, { cancelada_em: '2026-11-10T15:00:00.000Z', cancelada_por: 'Maria' }), noServidor(2, { aluno: 1001, aluno_nome: 'Aluno 1001' }));
      const erros = vigiarErros(page);
      await entrar(page, CONTAS.operador);
      await atualizarAEscala(page);
      await expect(page.locator('#toast-box')).toContainText('1 pedido cancelado saiu da escala: Aluno 1000 (no lugar entrou Aluno 1001)');
      await expect.poll(() => servidor.historico.map(h => h.descricao)).toContainEqual(
        expect.stringMatching(/^Pedidos: Aluno 1000 saiu da escala, pedido cancelado \(Voo Local · estava às 08:20–09:20 no PP-LJV com .+\); no lugar entrou Aluno 1001 \(1º da lista de espera das 08:20\)$/));
      const dia = servidor.dias.get(AMANHA).conteudo;
      expect([dia.pedidos[1000].fly, dia.importadas]).toEqual([false, [2]]);
      expect(dia.resultado.out.map(o => [o.fKey, o.a, o.r])).toEqual([['1001_0_1', 500, 'PP-LJV']]);
      // O fixo do cancelado sai com ele ("deixa de ser fixo"); quem entrou não fica fixo por esta rodada
      expect(dia.fixos).toEqual({});
      expect(Boolean(dia.aprovacao)).toBe(aprovada);
      await expect(avisoDoProcessamento(page)).toBeHidden();
      expect(erros).toEqual([]);
    });
  }

  // Decisão do Pedro (2026-11-28; N14): a lista de espera vem antes do pedido que o motor poria no lugar livre vindo de outro
  // horário. Escala não aprovada, um C152: o Aluno 1001 (registrado antes, "às 08:20 ou às 06:30", U1) voa às 06:30 e o
  // Aluno 1002 espera as 08:20. Cancelado o 1000, antes o motor dava as 08:20 ao 1001 e o 1002 continuava esperando; agora o
  // 1002 entra, fixo no lugar (a escala gravada já é a do motor refeito com esse pino), e o 1001 fica às 06:30
  test('E: na escala não aprovada, a vaga do cancelado vai ao 1º da lista de espera, não ao pedido que estava em outro horário', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comListaDeEspera({
      espera: true,
      extra: e => {
        // O 1001 pode às 08:20 e às 06:30 (a 2ª preferência); o 1002, só às 08:20
        Object.assign(e.stu[1], { jan: 'h500|h390', p2: 390, limitacoes: { horarios: [{ de: 390, ate: 400 }, { de: 500, ate: 510 }] } });
        e.stu.push(aluno(1002, { p1: 500, p2: -1, jan: 'h500', solicitacao: 3 }, SO_AS_08_20));
        e.importadas.push(3);
      }
    }));
    servidor.solicitacoes.push(noServidor(1, { cancelada_em: '2026-11-10T15:00:00.000Z', cancelada_por: 'Maria' }), noServidor(2, { aluno: 1001, aluno_nome: 'Aluno 1001', horario2: '06:30' }),
      noServidor(3, { aluno: 1002, aluno_nome: 'Aluno 1002' }));
    const erros = vigiarErros(page);
    await entrar(page, CONTAS.operador);
    await atualizarAEscala(page);
    await expect(page.locator('#toast-box')).toContainText('1 pedido cancelado saiu da escala: Aluno 1000 (no lugar entrou Aluno 1002)');
    await expect.poll(() => servidor.historico.map(h => h.descricao)).toContainEqual(
      expect.stringMatching(/^Pedidos: Aluno 1000 saiu da escala, pedido cancelado \(Voo Local · estava às 08:20–09:20 no PP-LJV com (.+)\); no lugar entrou Aluno 1002 \(1º da lista de espera das 08:20 · fica fixo às 08:20 no PP-LJV com \1\)$/));
    const dia = servidor.dias.get(AMANHA).conteudo;
    expect([dia.pedidos[1000].fly, dia.importadas]).toEqual([false, [2, 3]]);
    expect(dia.resultado.out.map(o => [o.fKey, o.a, o.r]).sort()).toEqual([['1001_0_1', 390, 'PP-LJV'], ['1002_0_1', 500, 'PP-LJV']]);
    expect(Object.keys(dia.fixos)).toEqual(['1002_0_1']);
    expect([dia.fixos['1002_0_1'].a, dia.fixos['1002_0_1'].r, Boolean(dia.aprovacao)]).toEqual([500, 'PP-LJV', false]);
    expect(erros).toEqual([]);
  });

  // A revisão do E (os achados 2, 6 e 7): o voo do pedido cancelado que a conciliação deixa na escala (aqui, com o status
  // Cancelado: a meteorologia) não ganha "Atualizar a escala", que nada faria; o aviso do cancelamento e a linha do
  // Processamento dizem que ele fica e por quê
  test('E: o voo que fica na escala (o status Cancelado): sem “Atualizar a escala”; o aviso e a linha dizem por que ele fica', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comListaDeEspera({ espera: true, extra: e => { e.fStatus = { '1000_0_1': 'Cancelado' }; } }));
    servidor.solicitacoes.push(noServidor(1), noServidor(2, { aluno: 1001, aluno_nome: 'Aluno 1001' }));
    const erros = vigiarErros(page);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await campoDaAgenda(page, 'por').fill('Maria');
    await escolherPedido(page, 1);
    const cancelar = acaoDoPedido(page, 'cancelar');
    await cancelar.click();
    await cancelar.click();
    await expect(page.locator('#toast-box')).toContainText('Pedido cancelado. O voo fica na escala: com o status Cancelado.');
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, '1000_0_1')).toHaveText('Pedido cancelado por Maria; o voo fica na escala: com o status Cancelado');
    await expect(botaoAtualizarAEscala(page)).toHaveCount(0);
    expect(servidor.gravacoes).toEqual([]);
    expect(erros).toEqual([]);
  });

  // A revisão do E (o achado 3): o pedido cancelado que só esperava na lista saiu da lista de espera, no aviso como no
  // Histórico (não "saiu da escala")
  test('E: o pedido cancelado que esperava na lista: o aviso diz que ele saiu da lista de espera', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comListaDeEspera({ espera: true }));
    servidor.solicitacoes.push(noServidor(1), noServidor(2, { aluno: 1001, aluno_nome: 'Aluno 1001', cancelada_em: '2026-11-10T15:00:00.000Z', cancelada_por: 'Maria' }));
    await entrar(page, CONTAS.operador);
    await atualizarAEscala(page);
    await expect(page.locator('#toast-box')).toContainText('Escala atualizada: saiu Aluno 1001 · 1 pedido cancelado saiu da lista de espera: Aluno 1001 · qua 11/11.');
    await expect.poll(() => servidor.historico.map(h => h.descricao)).toEqual(['Pedidos: Aluno 1001 saiu da lista de espera das 08:20, pedido cancelado (Voo Local · era o 1º)']);
  });

  // A revisão do E (o achado 9): nada a pôr na escala, mas um aprovado de aluno fora do cadastro espera: o Processamento
  // não oferece "Atualizar a escala" (nada a fazer) e a linha dele diz por que ele não entra (G2)
  test('E: sem nada a pôr na escala e um aprovado de aluno fora do cadastro: a linha diz por que ele não entra', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, documentosAtuais({ ...estadoSintetico(), stu: [aluno(1000, { fly: false })] }, AMANHA));
    servidor.solicitacoes.push(noServidor(7, { aluno: 4242, aluno_nome: 'Fora do Cadastro' }));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'proc');
    await expect(situacaoNoProcessamento(page, 'p:7')).toHaveText('O aluno não está no cadastro: entra depois de cadastrado');
    await expect(botaoAtualizarAEscala(page)).toHaveCount(0);
    expect(servidor.gravacoes).toEqual([]);
  });

  // A revisão do E (o achado 1): o "↶ Reverter" de uma alteração de antes do voo (o editor, as Sugestões) não põe de volta
  // na escala o voo do pedido cancelado que a conciliação tirou: o aviso diz por quê, e nada muda
  test('E: reverter uma alteração de antes não põe de volta o voo do pedido cancelado que a conciliação tirou', async ({ page, context }) => {
    const edicao = {
      id: 1, data: AMANHA, registrado_em: '2026-11-10T14:01:00.000Z', autor: null, tipo: 'mod', descricao: 'Voo editado: Aluno 1000 (Instrutor)',
      reverter: { kind: 'desfazerEdicao', voos: [{ fKey: '1000_0_1', fixo: null, status: null, detalhe: null, statusDepois: null }],
        pedidos: [{ stuId: 1000, mid: 0, pedido: { fly: true, mis: 'Voo Local', eq: 'C152', p1: 500, p2: -1, nb: 1, ss: 1, pr: 3, jan: 'h500', solicitacao: 1 } }], recusas: [], label: '↶ Reverter' },
      reverte: null, importado: false
    };
    const servidor = await instalarSupabaseFalso(context, { ...comListaDeEspera({ espera: true }), historico: [edicao] });
    servidor.solicitacoes.push(noServidor(1, { cancelada_em: '2026-11-10T15:00:00.000Z', cancelada_por: 'Maria' }), noServidor(2, { aluno: 1001, aluno_nome: 'Aluno 1001' }));
    const erros = vigiarErros(page);
    await entrar(page, CONTAS.operador);
    await atualizarAEscala(page);
    await expect.poll(() => servidor.historico.length).toBe(2);
    const gravacoes = servidor.gravacoes.length;
    await abrirHistorico(page);
    await page.locator('#audit-log-list .audit-item', { hasText: 'Voo editado' }).locator('[data-act="rev-log"]').click();
    await expect(page.locator('#toast-box')).toContainText('O pedido da agenda deste voo saiu da escala (cancelado): desfazer o poria de volta nela.');
    const dia = servidor.dias.get(AMANHA).conteudo;
    expect([dia.pedidos[1000].fly, dia.importadas, dia.resultado.out.map(o => o.fKey)]).toEqual([false, [2], ['1001_0_1']]);
    expect([servidor.gravacoes.length, servidor.historico.length]).toEqual([gravacoes, 2]);
    expect(erros).toEqual([]);
  });

  // A revisão do D3
  // Duas ações do detalhe (o formulário espera a leitura da data: a 2ª edição esperaria a 1ª), cada uma com a releitura dela
  test('D3: dois cancelamentos seguidos deste navegador, a leitura do 1º trocada pela do 2º: nenhum vira novidade de outro computador', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    servidor.solicitacoes.push(noServidor(1), noServidor(2, { aluno: 1001, aluno_nome: 'Aluno 1001', horario: '10:10' }));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await expect(linhasDosPedidos(page)).toHaveCount(2);
    let leituras = 0;
    page.on('request', r => { if (new URL(r.url()).pathname.endsWith('/rest/v1/solicitacoes') && r.method() === 'GET') leituras++; });
    await campoDaAgenda(page, 'por').fill('Maria');
    // As releituras dos dois cancelamentos esperam juntas no servidor: a do 2º vale, a do 1º é trocada
    const soltar = servidor.segurar('/rest/v1/solicitacoes');
    for (const [id, vez] of [[1, 1], [2, 2]]) {
      await escolherPedido(page, id);
      await acaoDoPedido(page, 'cancelar').click();
      await acaoDoPedido(page, 'cancelar').click();
      await expect.poll(() => leituras).toBe(vez);
    }
    soltar();
    await expect(page.locator('#toast-box .toast', { hasText: 'Pedido cancelado' })).toHaveCount(2);
    // Os avisos de agora (o "não contém" do expect esperaria o aviso sair sozinho)
    const cancelado = expect.stringMatching(/^Pedido cancelado\./);
    expect(await page.locator('#toast-box .toast').allTextContents()).toEqual([cancelado, cancelado]);
  });

  test('D3: a resposta da vigia "a escala mudou?" que chega depois de uma gravação deste navegador não diz que ela mudou em outro computador', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    servidor.solicitacoes.push(noServidor(1));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await expect(linhasDosPedidos(page)).toHaveCount(1);
    let soltar, foto = null, entregue = false;
    const espera = new Promise(r => { soltar = r; });
    await page.route(url => url.pathname.endsWith('/rest/v1/dias') && url.searchParams.get('select') === 'versao', async route => {
      if (foto !== null) return route.fallback();
      // A resposta do servidor no instante da pergunta (a versão de então), entregue depois
      foto = servidor.dias.get(AMANHA).versao;
      await espera;
      await route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': '*', 'Content-Type': 'application/json' }, body: JSON.stringify([{ versao: foto }]) });
      entregue = true;
    });
    await umMinuto(page);
    await expect.poll(() => foto).not.toBeNull();
    // Este navegador edita: o pedido entra na escala e a escala da data é gravada (a versão sobe)
    await editarPedido(page, 1, { horario: '10:10', por: 'Coordenação' });
    await expect(page.locator('#toast-box')).toContainText(/Pedido editado: .+ na escala/);
    await expect.poll(() => servidor.dias.get(AMANHA).versao).toBe(foto + 1);
    soltar();
    await expect.poll(() => entregue).toBe(true);
    // Um pedido de outro computador, lido no minuto seguinte: a resposta de antes já chegou
    servidor.solicitacoes.push(noServidor(2, { aluno: 1001, aluno_nome: 'Aluno 1001', horario: '10:10' }));
    await umMinuto(page);
    await expect(page.locator('#toast-box')).toContainText('Pedidos de qua 11/11: 1 novo.');
    await expect(avisoDosPedidos(page)).not.toContainText('mudou em outro computador');
  });

  test('D3: o 1º da lista de espera é o que ainda espera: o que espera com o pedido cancelado junto não é dito', async ({ page, context }) => {
    const estado = { ...estadoSintetico(), stu: [1000, 1001, 1002].map((id, i) => aluno(id, { p1: 500, p2: -1, jan: 'h500', solicitacao: i + 1 }, i ? SO_AS_08_20 : {})) };
    for (const r of apenas('C152', 'PP-LJV')) estado.av[r] = false;
    estado.importadas = [1, 2, 3];
    const servidor = await instalarSupabaseFalso(context, documentosAtuais(estado, AMANHA));
    servidor.solicitacoes.push(noServidor(1), noServidor(2, { aluno: 1001, aluno_nome: 'Aluno 1001' }), noServidor(3, { aluno: 1002, aluno_nome: 'Aluno 1002' }));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await expect(linhasDosPedidos(page)).toHaveCount(3);
    // Outro computador cancela o que voa (Aluno 1000) e o 1º da lista de espera (Aluno 1001) no mesmo minuto
    for (const i of [0, 1]) Object.assign(servidor.solicitacoes[i], { cancelada_em: '2026-11-10T15:00:00.000Z', cancelada_por: 'Maria' });
    await umMinuto(page);
    await expect(page.locator('#toast-box')).toContainText('Pedidos de qua 11/11: 2 cancelados. A vaga de Aluno 1000 às 08:20 fica livre quando o voo sair da escala; 1º na lista de espera: Aluno 1002.');
    expect(servidor.gravacoes).toEqual([]);
  });

  test('D3: o pedido aberto no detalhe que outro computador cancela: o foco que estava no botão que saiu fica no detalhe', async ({ page, context }) => {
    const servidor = await instalarSupabaseFalso(context, comAlunos());
    servidor.solicitacoes.push(noServidor(1));
    await entrar(page, CONTAS.operador);
    await irPara(page, 'age');
    await escolherPedido(page, 1);
    await acaoDoPedido(page, 'cancelar').focus();
    await expect(acaoDoPedido(page, 'cancelar')).toBeFocused();
    Object.assign(servidor.solicitacoes[0], { cancelada_em: '2026-11-10T15:00:00.000Z', cancelada_por: 'Maria' });
    await umMinuto(page);
    await expect(page.locator('#toast-box')).toContainText('Pedidos de qua 11/11: 1 cancelado.');
    await expect(acaoDoPedido(page, 'cancelar')).toHaveCount(0);
    await expect(page.locator('#det-age .det-rodape button').first()).toBeFocused();
  });
});
