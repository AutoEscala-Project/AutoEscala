// "ANAC e CIV" no detalhe de um aluno (js/views/analise-anac.js): a CIV do SACI arrastada para a seção (ou escolhida no
// clique), o curso homologado e "Analisar", que chama a função anac do servidor (no servidor falso, a rota
// /functions/v1/anac: test/e2e/falso/anac.js) com o tipo, o id e a CIV; o CPF, o CANAC e o nascimento o servidor lê de
// Dados pessoais. A resposta aparece em cartões. Operadores, administradores e a secretaria consultam; o Gestor e o modo
// local (sem servidor) não veem a seção. Dados fictícios
import { test, expect, abrir, irPara, prepararContexto, vigiarErros, AMANHA, entrar as entrarNoApp, abrirAluno } from './fixtures.js';
import { criarSupabaseFalso, documentosAtuais, CONTAS } from './supabase-falso.js';
import { aluno, cenario, instrutor } from '../helpers/montar.js';

const estado = () => cenario({ ins: [instrutor(1, 9)], stu: [aluno(1000, {}, { curso: 'PP' }), aluno(1001)] });
const DADOS = { cpf: '52998224725', canac: '123456', nascimento: '1990-07-15', atualizado_em: '2026-11-10T12:00:00.000Z', atualizado_por: 'Operador 01' };
const CIV = { name: 'LANCAMENTO_CIV_ANAC_FULANA.xlt.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from('<table><tr><td>Data</td></tr></table>') };

const secao = page => page.locator('#sec-alu-anac-corpo');
const analisar = page => page.locator('#det-alu-anac-analisar');
const estadoDaAnalise = page => page.locator('#det-alu-anac-estado');

// Cada conta no seu navegador, todas no mesmo servidor (com os dados pessoais do aluno 1000)
async function entrar(browser, conta, servidor, { statusEsperados = [] } = {}) {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  await prepararContexto(context);
  await servidor.instalar(context);
  const page = await context.newPage();
  const erros = vigiarErros(page, { statusEsperados });
  await entrarNoApp(page, conta);
  return { context, page, erros };
}
function novoServidor() {
  const servidor = criarSupabaseFalso(documentosAtuais(estado(), AMANHA));
  servidor.dadosPessoais.set('aluno:1000', { ...DADOS });
  return servidor;
}
async function abrirAnalise(page, id = 1000) {
  await irPara(page, 'alu');
  await abrirAluno(page, id);
  await expect(page.locator('#sec-alu-anac')).toContainText('ANAC e CIV');
  // A pessoa lida: os dados pessoais usados não estão mais em espera
  await expect(secao(page).locator('.anac-dados li')).toHaveCount(3);
  await expect(secao(page).locator('.anac-dados li.lendo')).toHaveCount(0);
}
// "Escolher arquivo" (ou "Trocar") abre a janela do sistema, e o arquivo é escolhido nela
async function escolher(page, arquivo, botao = '#det-alu-anac-escolher') {
  const [janela] = await Promise.all([page.waitForEvent('filechooser'), page.locator(botao).click()]);
  await janela.setFiles(arquivo);
}
// Solta um arquivo na seção, como o navegador faz ao arrastar do Finder (o dragover acende a área)
async function soltar(page, { name, mimeType, buffer }, alvo = '#det-alu [data-anac]') {
  const transferencia = await page.evaluateHandle(({ name: nome, mimeType: tipo, conteudo }) => {
    const dt = new DataTransfer();
    dt.items.add(new File([conteudo], nome, { type: tipo }));
    return dt;
  }, { name, mimeType, conteudo: buffer.toString() });
  await page.locator(alvo).dispatchEvent('dragenter', { dataTransfer: transferencia });
  await page.locator(alvo).dispatchEvent('dragover', { dataTransfer: transferencia });
  await expect(page.locator('#det-alu [data-anac]')).toHaveClass(/arrastando/);
  await page.locator(alvo).dispatchEvent('drop', { dataTransfer: transferencia });
}

test.describe('ANAC e CIV (modo compartilhado)', () => {
  test('o Operador arrasta a CIV, analisa e vê a prontidão, o CMA e os exames; o servidor recebe o aluno, a CIV e o curso homologado', async ({ browser }) => {
    const servidor = novoServidor();
    const { context, page, erros } = await entrar(browser, CONTAS.operador, servidor);
    await abrirAnalise(page);
    // Os dados pessoais que o servidor vai usar, depois da leitura da pessoa
    await expect(secao(page).locator('.anac-dados li.tem')).toHaveText(['CPF', 'CANAC', 'Nascimento'].map(t => new RegExp(t)));
    // O aluno do PP começa com o curso homologado PP
    await expect(page.locator('#det-alu-anac-curso')).toHaveValue('PPA');
    // A licença mostrada começa com a do curso homologado
    await expect(page.locator('#det-alu-anac-licenca')).toHaveValue('PPA');
    await expect(page.locator('#det-alu-anac-soltar')).toContainText('Arraste a CIV do aluno aqui');
    await expect(page.locator('#det-alu-anac-escolher')).toHaveText('Escolher arquivo');

    await soltar(page, CIV);
    await expect(page.locator('#det-alu [data-anac]')).not.toHaveClass(/arrastando/);
    await expect(page.locator('#det-alu-anac-escolhido')).toContainText('LANCAMENTO_CIV_ANAC_FULANA.xlt.xls');
    await expect(page.locator('#det-alu-anac-soltar')).toHaveCount(0);

    const gravacoesAntes = servidor.gravacoes.length;
    const soltarResposta = servidor.segurar('/functions/v1/anac');
    await analisar(page).click();
    await expect(analisar(page)).toHaveText('Analisando…');
    await expect(analisar(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(estadoDaAnalise(page)).toContainText('Consultando a ANAC e lendo a CIV');
    // O segundo clique durante a consulta não manda outra (o botão fica com o foco, aria-disabled)
    await analisar(page).evaluate(b => b.click());
    soltarResposta();

    const resultado = secao(page).locator('.anac-resultado');
    await expect(resultado).toContainText('FULANA DE TAL');
    await expect(resultado).toContainText('36 anos · nascimento 15/07/1990 (ANAC)');
    await expect(analisar(page)).toHaveText('Analisar');
    await expect(analisar(page)).toBeFocused();
    // O cartão do curso do aluno (PPA) vem primeiro, com a experiência da CIV e o que falta
    const cartoes = resultado.locator('.anac-cartao');
    await expect(cartoes.first()).toHaveClass(/alvo/);
    await expect(cartoes.first()).toContainText('PPA Piloto privado');
    await expect(cartoes.first()).toContainText('Pendente');
    await expect(cartoes.first().getByRole('progressbar')).toHaveAttribute('aria-valuenow', '29');
    await expect(cartoes.first().locator('.anac-faltas li')).toHaveText(['Voo solo diurno: faltam 10:00', 'Instrução em voo noturno: faltam 3:00']);
    await expect(resultado.locator('.anac-painel').first()).toContainText('2ª classe');
    await expect(resultado).toContainText('Aprovado');
    await expect(page.locator('#sec-alu-anac')).toContainText(/consulta à ANAC · às \d{2}:\d{2}/);
    // Uma licença por vez: só o cartão dela. Outra licença troca o cartão sem consultar de novo
    await expect(cartoes).toHaveCount(1);
    const licenca = page.locator('#det-alu-anac-licenca');
    await expect(licenca.locator('option')).toHaveText(['Todas as licenças', 'PPA · Piloto privado', 'PCA · Piloto comercial']);
    await licenca.selectOption('PCA');
    await expect(cartoes).toHaveCount(1);
    await expect(cartoes.first()).toContainText('PCA Piloto comercial');
    await expect(licenca).toHaveValue('PCA');
    await licenca.selectOption('todas');
    await expect(cartoes).toHaveCount(2);
    await expect(cartoes.first()).toHaveClass(/alvo/);
    expect(servidor.chamadasDaAnac).toHaveLength(1);

    expect(servidor.chamadasDaAnac).toEqual([{ perfil: 'operador', consulta: '?curso=PPA', tipo: 'aluno', id: 1000, arquivo: CIV.name, tamanho: CIV.buffer.length }]);
    // Nada foi gravado: nem o cadastro, nem a escala, nem os dados pessoais
    expect(servidor.gravacoes.length).toBe(gravacoesAntes);
    expect(servidor.requisicoes.filter(r => r.funcao === 'salvar_dados_pessoais')).toEqual([]);
    expect(erros).toEqual([]);
    await context.close();
  });

  test('"Escolher arquivo" escolhe a CIV; outro formato é recusado; "Trocar" e o ✕; sem curso homologado, nenhum vai no endereço; outro aluno tem a sua', async ({ browser }) => {
    const servidor = novoServidor();
    const { context, page, erros } = await entrar(browser, CONTAS.administrador, servidor);
    await abrirAnalise(page);
    await escolher(page, { name: 'civ.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
    await expect(page.locator('#det-alu-anac-arquivo-erro')).toHaveText('Use a CIV exportada do SACI (o arquivo LANCAMENTO_CIV_ANAC…, .xls).');
    await expect(page.locator('#det-alu-anac-escolhido')).toHaveCount(0);

    // Um clique na área (fora do botão) também abre a janela
    const [janela] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#det-alu-anac-soltar .anac-soltar-titulo').click()]);
    await janela.setFiles({ ...CIV, name: 'outra.xls' });
    await expect(page.locator('#det-alu-anac-escolhido')).toContainText('outra.xls');
    await expect(page.locator('#det-alu-anac-arquivo-erro')).toHaveText('');
    await escolher(page, CIV, '#det-alu-anac-trocar');
    await expect(page.locator('#det-alu-anac-escolhido')).toContainText(CIV.name);
    await page.locator('#det-alu-anac-tirar').click();
    await expect(page.locator('#det-alu-anac-soltar')).toBeVisible();
    await expect(page.locator('#det-alu-anac-escolher')).toBeFocused();

    // Sem a CIV e sem curso homologado: só a situação na ANAC
    await page.locator('#det-alu-anac-curso').selectOption('');
    await analisar(page).click();
    await expect(secao(page).locator('.anac-resultado')).toContainText('Sem a CIV: só a situação na ANAC');
    expect(servidor.chamadasDaAnac.at(-1)).toMatchObject({ consulta: '', tipo: 'aluno', id: 1000, arquivo: null });

    // O outro aluno (sem curso) tem a análise dele, vazia; voltando, a do primeiro continua lá
    await abrirAluno(page, 1001);
    await expect(page.locator('#det-alu-anac-curso')).toHaveValue('');
    await expect(secao(page).locator('.anac-resultado')).toHaveCount(0);
    await abrirAluno(page, 1000);
    await expect(secao(page).locator('.anac-resultado')).toContainText('FULANA DE TAL');
    await expect(page.locator('#det-alu-anac-curso')).toHaveValue('');
    expect(erros).toEqual([]);
    await context.close();
  });

  test('a recusa da função aparece na seção: sem dados pessoais nem CIV (422) e o servidor sem os segredos (503)', async ({ browser }) => {
    const servidor = novoServidor();
    const { context, page } = await entrar(browser, CONTAS.operador, servidor, { statusEsperados: [422, 503] });
    // O aluno 1001 não tem dados pessoais: os três ficam em branco, com a nota
    await abrirAnalise(page, 1001);
    await expect(secao(page).locator('.anac-dados li.falta')).toHaveCount(3);
    await expect(secao(page).locator('.anac-nota')).toContainText('Preencha o que falta em Dados pessoais');
    await analisar(page).click();
    await expect(estadoDaAnalise(page)).toHaveText('Sem CPF, CANAC e nascimento em Dados pessoais, e sem a CIV: não há o que consultar.');
    await expect(estadoDaAnalise(page)).toHaveClass(/erro/);

    servidor.trocarRespostaDaAnac({ status: 503, corpo: { erro: 'A consulta à ANAC está mal configurada no servidor: a civ-api recusou o token (o segredo CIV_API_TOKEN).' } });
    await abrirAluno(page, 1000);
    await analisar(page).click();
    await expect(estadoDaAnalise(page)).toContainText('a civ-api recusou o token');
    await expect(secao(page).locator('.anac-resultado')).toHaveCount(0);
    await context.close();
  });

  test('a Secretaria consulta (os campos da seção ficam ligados para ela); o Gestor não vê a seção', async ({ browser }) => {
    const servidor = novoServidor();
    const secretaria = await entrar(browser, CONTAS.secretaria, servidor);
    await abrirAnalise(secretaria.page);
    await expect(secretaria.page.locator('#det-alu-anac-curso')).toBeEnabled();
    await expect(secretaria.page.locator('#det-alu-anac-escolher')).toBeEnabled();
    await soltar(secretaria.page, CIV);
    await analisar(secretaria.page).click();
    await expect(secao(secretaria.page).locator('.anac-resultado')).toContainText('FULANA DE TAL');
    expect(servidor.chamadasDaAnac.at(-1)).toMatchObject({ perfil: 'secretaria', arquivo: CIV.name });
    expect(secretaria.erros).toEqual([]);
    await secretaria.context.close();

    const gestor = await entrar(browser, CONTAS.gestor, servidor);
    await irPara(gestor.page, 'alu');
    await abrirAluno(gestor.page, 1000);
    await expect(gestor.page.locator('#det-alu .det-titulo')).toHaveText('Aluno 1000');
    await expect(gestor.page.locator('#sec-alu-anac')).toHaveCount(0);
    await gestor.context.close();
  });
});

test('ANAC e CIV: no modo local (sem servidor) a seção não aparece, e um arquivo solto no detalhe não sai da página', async ({ page }) => {
  await abrir(page, { estado: estado() });
  await irPara(page, 'alu');
  await abrirAluno(page, 1000);
  await expect(page.locator('#det-alu .det-titulo')).toHaveText('Aluno 1000');
  await expect(page.locator('#sec-alu-anac')).toHaveCount(0);
  const naoAceito = await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['x'], 'civ.xls'));
    const evento = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true });
    document.querySelector('#det-alu').dispatchEvent(evento);
    return evento.defaultPrevented;
  });
  expect(naoAceito).toBe(true);
});
