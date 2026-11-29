// O driver da Escala e de Aprovar (donos: G1, que abre as restrições do voo, e H, que traz Aprovar e as exportações): abrir a
// tela, ler a escala desenhada e, em Aprovar, aprovar e reabrir, as pendências, baixar os arquivos e copiar o link
import { expect } from '@playwright/test';
import { irPara, confirmar, mostrarAvisos } from './casca.js';

// A escala é refeita a cada alteração: basta abrir a aba. A Escala abre em Por recurso; os testes da Lista (a tabela, o
// status, o ✕, o "+" de cada horário) pedem a Lista, o padrão daqui; { vista: null } deixa a vista como está
export async function abrirEscala(page, { vista = 'lista' } = {}) {
  await irPara(page, 'esc');
  await expect(page.locator('#out .st')).toBeVisible();
  if (vista) {
    const botao = page.locator(`#s-esc [data-tl="${vista}"]`);
    if (await botao.getAttribute('aria-pressed') !== 'true') await botao.click();
    await expect(botao).toHaveAttribute('aria-pressed', 'true');
  }
}

// Os alertas da escala ficam no trilho, com os outros avisos da data (as caixas do resumo saíram:
// linha-fix-escala-sem-caixas): os itens de um grupo ('erros', 'conflitos', 'avisos', 'inativos', 'habilitacoes'), com as
// ações deles ("Sugestões", "Refazer a escala"); o texto de cada um, o nome e o porquê ("Aluno 1000 Rejeitado: …"). Abrir:
// o trilho e os avisos à vista, para o clique
export const itensDaEscala = (page, grupo) => page.locator(`#avisos-da-data > li[data-grupo="${grupo}"]`);
export const textosDaEscala = (page, grupo) => itensDaEscala(page, grupo).locator('.aviso-corpo');
// O resumo de um grupo com dois itens ou mais, no alto dos avisos ("2 avisos: 1 aluno sem peso · 1 instrutor sem peso")
export const resumoDaEscala = (page, grupo) => page.locator(`#avisos-resumo > li[data-grupo="${grupo}"]`);
export async function abrirAvisosDaEscala(page, grupo) {
  await mostrarAvisos(page);
  return itensDaEscala(page, grupo);
}

// Leitura estruturada da escala renderizada (resumo, alertas, tabela oficial e mapa de ocupação). Os alertas ficam no
// trilho (os itens dos grupos da escala: o nome e o porquê), também com ele recolhido
export function lerEscala(page) {
  return page.locator('#out').evaluate(out => {
    const txt = el => (el ? el.innerText.replace(/\s+/g, ' ').trim() : '');
    const tabela = out.querySelector('table');
    return {
      resumo: [...out.querySelectorAll('.st > div')].map(txt),
      alertas: [...document.querySelectorAll('#avisos-da-data > li[data-grupo] .aviso-corpo')].map(el => el.textContent.replace(/\s+/g, ' ').trim()),
      linhas: tabela
        ? [...tabela.querySelectorAll('tbody tr')].map(tr => [...tr.cells].map(td => {
            const sel = td.querySelector('select');
            return sel ? `[${sel.value}]` : txt(td);
          }).join(' | '))
        : [],
      mapa: [...out.querySelectorAll('.tl-row')].map(row => ({
        rotulo: txt(row.querySelector('.tl-lbl')),
        barras: [...row.querySelectorAll('.tl-bar')].map(b => `${txt(b.querySelector('.tl-bar-t1'))} / ${txt(b.querySelector('.tl-bar-t2'))}`)
      }))
    };
  });
}

// Faz algo em Aprovar e volta à tela que estava aberta; { voltar: false } fica em Aprovar (para ver o foco e o que ela diz)
async function emAprovar(page, fazer, { voltar = true } = {}) {
  const antes = await page.locator('body').getAttribute('data-aberta');
  if (antes !== 'apr') await irPara(page, 'apr');
  const feito = await fazer();
  if (voltar && antes !== 'apr') await irPara(page, antes);
  return feito;
}

// Aprovar e reabrir a escala da data (botões armados: dois cliques)
export const botaoAprovar = page => page.locator('#btn-aprovar');
export const botaoReabrir = page => page.locator('#btn-reabrir');
export const aprovar = (page, opcoes) => emAprovar(page, () => confirmar(page, '#btn-aprovar'), opcoes);
export const reabrir = (page, opcoes) => emAprovar(page, () => confirmar(page, '#btn-reabrir'), opcoes);
export const botaoFixarNovos = page => page.locator('#btn-fixar-novos');
// O que Aprovar diz: o estado da aprovação e, ao lado do botão, as contagens das pendências; e as pendências, uma por item
export const estadoDaAprovacao = page => page.locator('#estado-da-aprovacao');
export const contagemDasPendencias = page => page.locator('#aprovacao-pendencias');
export const pendencias = (page, texto) => page.locator('#pendencias > li', texto === undefined ? {} : { hasText: texto });

// O botão que exporta a escala ('csv', 'pdf' ou 'xlsx'), para o clique que não espera o download (o modelo da planilha
// que não chega, o segundo clique)
const BOTOES_DE_EXPORTAR = { csv: '#exp', pdf: '#pdf', xlsx: '#xlsx' };
export const botaoExportar = (page, tipo) => page.locator(BOTOES_DE_EXPORTAR[tipo]);

// A aba da planilha (planilha.html): o Excel abre nela para conferir e baixar
export const tabelaDaPlanilha = aba => aba.locator('#rolagem table');
export const botaoBaixarDaAba = aba => aba.locator('#baixar');
export const botaoCopiarDaAba = aba => aba.locator('#copiar');
export const estadoDaAba = aba => aba.locator('#estado');
export const erroDaAba = aba => aba.locator('#erro');
// O clique no Excel abre a aba (a página nova do contexto) e espera a planilha aparecer nela
export async function abrirPlanilhaNaAba(page) {
  const [aba] = await Promise.all([page.context().waitForEvent('page'), botaoExportar(page, 'xlsx').click()]);
  await expect(tabelaDaPlanilha(aba)).toBeVisible();
  return aba;
}
// Baixa pela aba ("Baixar"): devolve o download
export async function baixarPelaAba(aba) {
  const [download] = await Promise.all([aba.waitForEvent('download'), botaoBaixarDaAba(aba).click()]);
  return download;
}
// Baixa um arquivo da escala: devolve [o download], como o Promise.all do clique. O Excel abre numa aba nova e é baixado
// por ela (depois a aba fecha): [o download]
export const exportar = (page, tipo, opcoes) => emAprovar(page, async () => {
  if (tipo !== 'xlsx') return Promise.all([page.waitForEvent('download'), botaoExportar(page, tipo).click()]);
  const aba = await abrirPlanilhaNaAba(page);
  const download = await baixarPelaAba(aba);
  await download.path();
  // O app soube que a aba mostrou a planilha (a exportação conta daí) antes de a aba fechar
  await expect(page.locator('#toast-box .toast', { hasText: 'Planilha aberta numa aba nova' })).toBeVisible();
  await aba.close();
  return [download];
}, opcoes);
// A situação das exportações da data e o registro de um arquivo, ao lado do botão dele
export const situacaoDasExportacoes = page => page.locator('#exportacoes-situacao');
export const registroDaExportacao = (page, tipo) => page.locator(`#exportacao-${tipo}`);
export const botaoDoLink = page => page.locator('#btn-share-link');

// O editor do voo (F1g): a barra do mapa ou o "Editar" da Lista o abre (na turma de Ground, pela chave da turma)
export const editorDoVoo = page => page.locator('#dlg-voo');
export const botaoEditar = (page, fKey) => page.locator(`#out [data-act="editar-voo"][data-fkey="${fKey}"]`);
export async function editarPelaLista(page, fKey) {
  await botaoEditar(page, fKey).click();
  await expect(editorDoVoo(page)).toBeVisible();
}
export const barraDoVoo = (page, chave) => page.locator(`#out .tl-bar[data-pop="${chave}"]`);
export async function editarPeloMapa(page, chave) {
  await barraDoVoo(page, chave).click();
  await expect(editorDoVoo(page)).toBeVisible();
}
export const salvarVoo = page => page.locator('#voo-salvar').click();

// A pergunta antes de refazer a escala não aprovada (F1g, R6): "Salvar e refazer" grava e roda o motor; "Cancelar" não
// muda nada
export const perguntaDoRefazer = page => page.locator('#dlg-refazer');
export async function refazer(page) {
  await expect(perguntaDoRefazer(page)).toBeVisible();
  await page.locator('#refazer-salvar').click();
  await expect(perguntaDoRefazer(page)).toBeHidden();
}
export async function naoRefazer(page) {
  await expect(perguntaDoRefazer(page)).toBeVisible();
  await page.locator('#refazer-cancelar').click();
  await expect(perguntaDoRefazer(page)).toBeHidden();
}

// "Agendar" no diálogo do agendamento: fora da escala aprovada, a confirmação diz que a escala inteira será refeita (F1g)
// e pede o segundo clique, "Agendar mesmo assim"; na aprovada, um clique basta (sem outros avisos)
export async function confirmarAgendamento(page) {
  const botao = page.locator('#agd-confirmar');
  await botao.click();
  if (await page.locator('#dlg-agendar').isVisible() && (await botao.textContent()) === 'Agendar mesmo assim') await botao.click();
  await expect(page.locator('#dlg-agendar')).toBeHidden();
}

// As entradas da Escala (H, #entradas): os dois botões que abrem painéis, o link dos pedidos e a lista das restrições
export const botaoDasRestricoesDaData = page => page.locator('#btn-restricoes-da-data');
export const painelDasRestricoesDaData = page => page.locator('#restricoes-da-data');
export const botaoDosCriterios = page => page.locator('#btn-criterios');
export const entradaDosPedidos = page => page.locator('#entrada-pedidos > *');
async function abrirEntrada(page, botao) {
  if (!await page.locator('#s-esc').isVisible()) await irPara(page, 'esc');
  if (await botao.getAttribute('aria-expanded') !== 'true') await botao.click();
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
}
export const abrirRestricoesDaData = page => abrirEntrada(page, botaoDasRestricoesDaData(page));
export const abrirCriterios = page => abrirEntrada(page, botaoDosCriterios(page));
export const restricaoDaData = (page, tipo, fKey) => page.locator(`#restricoes-da-data [data-restricao="${tipo}"][data-fkey="${fKey}"]`);
export const soltarVoo = (page, fKey) => restricaoDaData(page, 'agendado', fKey).locator('[data-act="soltar-voo"]');
export const instrutorAutomatico = (page, fKey) => restricaoDaData(page, 'escolhido', fKey).locator('[data-act="instrutor-automatico"]');
