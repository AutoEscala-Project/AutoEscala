// O dinheiro da Análise (o issue #116, com a funcionalidade 'valores', js/funcionalidades.js): desligada (a produção e o
// padrão dos testes), a Análise é a de antes e nada chama o servidor; ligada (a prévia), o painel "Valores por hora" do
// Administrador (digitar, corrigir, encerrar, um valor próprio de INVA, os anteriores) e, para o Administrador e o Gestor, o
// custo por recurso, categoria e INVA. O Operador e a Secretaria nunca: nem o bloco, nem a chamada. Todos os valores são
// inventados.
import { test, expect, abrir, irPara, entrar, prepararContexto, AMANHA } from './fixtures.js';
import { instalarSupabaseFalso, documentosAtuais, CONTAS } from './supabase-falso.js';
import { cenario, instrutor } from '../helpers/montar.js';

const estado = () => cenario({ ins: [instrutor(1, 9), instrutor(2, 9)] });
const comValores = test.extend({ funcionalidades: ['valores', { option: true }] });

const painel = page => page.locator('#valores-painel');
const linhaDoValor = (page, chave) => painel(page).locator(`tr[data-valor="${chave}"]`);
const reaisDe = (page, chave) => linhaDoValor(page, chave).locator('[data-campo="reais"]');
const valeDe = (page, chave) => linhaDoValor(page, chave).locator('[data-campo="valeDe"]');
const hojeDe = (page, chave) => linhaDoValor(page, chave).locator('td[data-r="Hoje"]');
const status = page => page.locator('#valores-status');
const chamadas = (servidor, funcao) => servidor.requisicoes.filter(r => r.funcao === funcao);
const guardados = page => page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_valores') || '[]'));

// Os filhos da tela, como a Análise de antes: o título, a barra e o conteúdo
const filhosDaAnalise = page => page.locator('#s-analise > *').evaluateAll(els => els.map(el => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.classList.contains('bar') ? '.bar' : ''}`));

async function compartilhado(context, opcoes = {}) {
  const { documentos, dias } = documentosAtuais(estado(), AMANHA);
  return instalarSupabaseFalso(context, { documentos, dias, ...opcoes });
}

test.describe('Desligada (a produção e o padrão)', () => {
  test('a Análise é a de antes: sem o bloco do dinheiro, e o Administrador não chama le_valores', async ({ page, context }) => {
    const servidor = await compartilhado(context);
    await entrar(page, CONTAS.administrador);
    await irPara(page, 'analise');
    await expect(page.locator('#bi-content .st')).toBeVisible();
    await expect(page.locator('#valores')).toHaveCount(0);
    expect(await filhosDaAnalise(page)).toEqual(['h2', 'div.bar', 'div#bi-content']);
    expect(chamadas(servidor, 'le_valores')).toEqual([]);
    expect(chamadas(servidor, 'salvar_valores')).toEqual([]);
  });

  test('no modo local também', async ({ page }) => {
    await abrir(page, { estado: estado() });
    await irPara(page, 'analise');
    await expect(page.locator('#valores')).toHaveCount(0);
    expect(await filhosDaAnalise(page)).toEqual(['h2', 'div.bar', 'div#bi-content']);
  });
});

comValores.describe('O painel "Valores por hora" (ligada)', () => {
  comValores('digitar, corrigir com a mesma data e encerrar; os anteriores guardam tudo', async ({ page }) => {
    await abrir(page, { estado: estado() });
    await irPara(page, 'analise');
    await expect(painel(page)).toBeVisible();
    await expect(painel(page).locator('h3')).toHaveText(/^Valores por hora/);
    // Tudo começa faltando: nada é semeado
    await expect(hojeDe(page, 'recurso|PP-LJV|')).toHaveText('falta');
    await expect(hojeDe(page, 'inva|*|voo')).toHaveText('falta');
    await expect(valeDe(page, 'recurso|PP-LJV|')).toHaveValue('2026-11-10');

    await reaisDe(page, 'recurso|PP-LJV|').fill('300,00');
    await valeDe(page, 'recurso|PP-LJV|').fill('2026-11-01');
    await reaisDe(page, 'inva|*|voo').fill('80');
    await valeDe(page, 'inva|*|voo').fill('2026-11-01');
    await page.locator('#valores-salvar').click();
    await expect(status(page)).toHaveText('2 valores salvos.');
    await expect(hojeDe(page, 'recurso|PP-LJV|')).toHaveText('R$ 300 desde 01/11/2026');
    await expect(hojeDe(page, 'inva|*|voo')).toHaveText('R$ 80 desde 01/11/2026');
    await expect(reaisDe(page, 'recurso|PP-LJV|')).toHaveValue('');

    // Corrigir: o valor certo com a mesma data (vale o mais novo)
    await reaisDe(page, 'recurso|PP-LJV|').fill('310,50');
    await valeDe(page, 'recurso|PP-LJV|').fill('2026-11-01');
    await reaisDe(page, 'recurso|PP-LJV|').press('Enter');
    await expect(hojeDe(page, 'recurso|PP-LJV|')).toHaveText('R$ 310,50 desde 01/11/2026');

    // Encerrar: daquela data em diante, sem valor (o campo de reais trava)
    const encerrar = linhaDoValor(page, 'recurso|PP-LJV|').locator('[data-campo="encerrar"]');
    await encerrar.check();
    await expect(reaisDe(page, 'recurso|PP-LJV|')).toBeDisabled();
    await page.locator('#valores-salvar').click();
    await expect(hojeDe(page, 'recurso|PP-LJV|')).toHaveText('encerrado em 10/11/2026');

    expect((await guardados(page)).map(v => [v.tipo, v.alvo, v.atividade, v.centavos, v.vale_de])).toEqual([
      ['recurso', 'PP-LJV', null, 30000, '2026-11-01'], ['inva', '*', 'voo', 8000, '2026-11-01'],
      ['recurso', 'PP-LJV', null, 31050, '2026-11-01'], ['recurso', 'PP-LJV', null, null, '2026-11-10']
    ]);
    // Os anteriores: do mais novo ao mais antigo
    await page.locator('#valores-ver-anteriores').click();
    await expect(page.locator('#valores-ver-anteriores')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#valores-ver-anteriores')).toBeFocused();
    await expect(page.locator('#valores-anteriores tbody tr')).toHaveCount(4);
    await expect(page.locator('#valores-anteriores tbody tr').first()).toContainText('encerra');
    // O Histórico não leva valores
    expect(await page.evaluate(() => localStorage.getItem('acpm4_historico') || '')).not.toMatch(/R\$|310|300,00/);
  });

  comValores('o valor que não é um valor: a linha marcada, a mensagem e o foco; nada é gravado', async ({ page }) => {
    await abrir(page, { estado: estado() });
    await irPara(page, 'analise');
    await reaisDe(page, 'recurso|PR-VOB|').fill('trezentos');
    await page.locator('#valores-salvar').click();
    await expect(status(page)).toHaveText('PR-VOB: digite o valor em reais, com a vírgula (por exemplo, 300,00), até 100.000,00.');
    await expect(reaisDe(page, 'recurso|PR-VOB|')).toHaveAttribute('aria-invalid', 'true');
    await expect(reaisDe(page, 'recurso|PR-VOB|')).toBeFocused();
    expect(await guardados(page)).toEqual([]);
    // Nada digitado: nada a salvar
    await reaisDe(page, 'recurso|PR-VOB|').fill('');
    await page.locator('#valores-salvar').click();
    await expect(status(page)).toHaveText('Nada a salvar: digite um valor ou marque Encerrar.');
  });

  comValores('um valor próprio de um INVA, pelo id: a linha aparece com o foco, e vale só na atividade dela', async ({ page }) => {
    await abrir(page, { estado: estado() });
    await irPara(page, 'analise');
    await page.locator('#valores-inva').selectOption('2');
    await page.locator('#valores-atividade').selectOption('ground');
    await page.locator('#valores-acrescentar').click();
    await expect(reaisDe(page, 'inva|2|ground')).toBeFocused();
    await expect(linhaDoValor(page, 'inva|2|ground')).toContainText('Instrutor 02');
    await expect(hojeDe(page, 'inva|2|ground')).toHaveText('vale o padrão');
    await page.keyboard.type('55');
    await page.keyboard.press('Enter');
    await expect(hojeDe(page, 'inva|2|ground')).toHaveText('R$ 55 desde 10/11/2026');
    expect((await guardados(page)).map(v => [v.tipo, v.alvo, v.atividade, v.centavos])).toEqual([['inva', '2', 'ground', 5500]]);
  });

  comValores('no servidor: o Administrador grava (com o nome dele); o Gestor não tem o painel', async ({ page, context, browser }) => {
    const servidor = await compartilhado(context);
    await entrar(page, CONTAS.administrador);
    await irPara(page, 'analise');
    await reaisDe(page, 'recurso|SALA-GROUND|').fill('20');
    await page.locator('#valores-salvar').click();
    await expect(hojeDe(page, 'recurso|SALA-GROUND|')).toHaveText('R$ 20 desde 10/11/2026');
    expect(servidor.valoresPorHora.map(v => [v.tipo, v.alvo, v.centavos, v.vale_de, v.registrado_por])).toEqual([['recurso', 'SALA-GROUND', 2000, '2026-11-10', 'Admin de Teste']]);
    expect(chamadas(servidor, 'salvar_valores').map(c => [c.perfil, c.status])).toEqual([['administrador', 200]]);

    const gestor = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    try {
      await prepararContexto(gestor);
      await servidor.instalar(gestor);
      const outra = await gestor.newPage();
      await entrar(outra, CONTAS.gestor);
      await irPara(outra, 'analise');
      await expect.poll(() => chamadas(servidor, 'le_valores').filter(c => c.perfil === 'gestor').length).toBe(1);
      await expect(outra.locator('#valores-painel')).toBeHidden();
      expect(chamadas(servidor, 'salvar_valores').filter(c => c.perfil === 'gestor')).toEqual([]);
    } finally {
      await gestor.close();
    }
  });

  for (const perfil of ['operador', 'secretaria']) {
    comValores(`${perfil === 'operador' ? 'o Operador' : 'a Secretaria'}: nem o bloco, nem a chamada`, async ({ page, context }) => {
      const servidor = await compartilhado(context);
      await entrar(page, CONTAS[perfil]);
      if (perfil === 'operador') {
        await irPara(page, 'analise');
        await expect(page.locator('#bi-content .st')).toBeVisible();
      }
      await expect(page.locator('#valores')).toBeHidden();
      await expect(page.locator('#valores-painel')).toBeEmpty();
      expect(chamadas(servidor, 'le_valores')).toEqual([]);
    });
  }
});
