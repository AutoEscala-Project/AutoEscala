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

// O exemplo da seção 3 de docs/ANALISE-VALOR.md, só o custo (os números inventados): duas datas de novembro, já passadas e
// aprovadas. 02/11: um C152 de 1,5 h (Pousou), um simulador de 2 h, a turma de Ground de três alunos (um cancelado) e a ida
// e a noite do Noturno, 4 h (Pousou); 03/11: a volta do Noturno (1 h), um C152 cancelado pela meteorologia e um PA-34 sem
// valor digitado. 05/11 fica sem aprovação (fora da conta)
const APROVADA = { em: '2026-11-03T21:00:00.000Z', por: 'Operador de Teste' };
const linha = (stuId, o) => ({ fKey: `${stuId}_0_1`, classKey: `${stuId}_0_1`, stuId, mid: 0, s: `Aluno ${stuId}`, w: 2, a: 600, b: 660, status: 'Confirmado', ...o });
function diasDoExemplo() {
  const ground = [1003, 1004, 1005].map(id => linha(id, { classKey: 'GND_Ground C152_2_2', isGround: true, r: 'SALA-GROUND', eqType: 'Sala Ground', insId: 2, ins: 'Instrutor 02', mis: 'Ground C152', h: 1.5 }));
  const noturno = linha(1006, { r: 'PP-ABP', eqType: 'C172', insId: 1, ins: 'Instrutor 01', mis: 'Noturno', h: 4 });
  const dia = (out, extra = {}) => ({ esquema: 31, resultado: { out, al: [], tot: out.length, rej: 0 }, fStatus: {}, fObs: {}, aprovacao: APROVADA, ...extra });
  return {
    '2026-11-02': dia([linha(1001, { r: 'PR-VOB', eqType: 'C152', insId: 1, ins: 'Instrutor 01', mis: 'Voo Local', h: 1.5 }), linha(1002, { r: 'SIM-MONO-A', eqType: 'Sim. Mono', insId: 2, ins: 'Instrutor 02', mis: 'Simulador', h: 2 }), ...ground, noturno],
      { fStatus: { '1001_0_1': 'Pousou', '1004_0_1': 'Cancelado', '1006_0_1': 'Pousou' } }),
    '2026-11-03': dia([{ ...noturno, fKey: '1006_0_2', classKey: '1006_0_2', trecho: 'volta', livreAs: 610, h: 1, a: 450, b: 510, ss: '2/2' }, linha(1007, { r: 'PR-VOB', eqType: 'C152', insId: 1, ins: 'Instrutor 01', mis: 'Voo Local', h: 1 }),
      linha(1008, { r: 'PR-VOM', eqType: 'PA-34', insId: 2, ins: 'Instrutor 02', mis: 'Voo Local', h: 1 })],
    { fStatus: { '1007_0_1': 'Cancelado' }, fObs: { '1007_0_1': { motivo: 'Meteorologia' } } }),
    '2026-11-05': dia([linha(1009, { r: 'PR-VOB', eqType: 'C152', insId: 1, ins: 'Instrutor 01', mis: 'Voo Local', h: 1 })], { aprovacao: null })
  };
}
const valorDoExemplo = (tipo, alvo, centavos, atividade = null) => ({ tipo, alvo, atividade, centavos, vale_de: '2026-11-01' });
const VALORES_DO_EXEMPLO = [
  valorDoExemplo('recurso', 'PR-VOB', 30000), valorDoExemplo('recurso', 'PP-ABP', 42000), valorDoExemplo('recurso', 'SIM-MONO-A', 9000), valorDoExemplo('recurso', 'SALA-GROUND', 2000),
  valorDoExemplo('inva', '*', 8000, 'voo'), valorDoExemplo('inva', '*', 6000, 'simulador'), valorDoExemplo('inva', '*', 5000, 'ground')
];
async function servidorDoExemplo(context) {
  const { documentos, dias } = documentosAtuais(estado(), AMANHA);
  return instalarSupabaseFalso(context, { documentos, dias: { ...dias, ...diasDoExemplo() }, valores: VALORES_DO_EXEMPLO });
}

const analise = page => page.locator('#valores-analise');
const numeros = page => analise(page).locator('.st > div').evaluateAll(els => els.map(el => el.innerText.replace(/\s+/g, ' ').trim()));
const linhasDe = (page, tabela) => analise(page).locator(`table[data-valor-tabela="${tabela}"] tbody tr`).evaluateAll(trs => trs.map(tr => [...tr.children].map(c => c.innerText.replace(/\s+/g, ' ').trim())));

comValores.describe('A Análise com o custo (ligada)', () => {
  comValores('o Administrador: o exemplo da seção 3, por recurso, categoria e INVA, a cobertura e o que fica fora', async ({ page, context }) => {
    await servidorDoExemplo(context);
    await entrar(page, CONTAS.administrador);
    await irPara(page, 'analise');
    await expect(analise(page).locator('#valor-mes')).toHaveText('novembro de 2026');
    await expect(page.locator('#valor-mes-seguinte')).toBeDisabled();
    expect(await numeros(page)).toEqual([
      'R$ 3.475 Custo das horas escaladas recursos R$ 2.760 + INVAs R$ 715',
      'R$ 347,50/h Custo total por hora recurso e INVA',
      '10,0 h Horas com valor 33,3% das unidades marcadas Pousou ou Concluída',
      '90,9% Cobertura 1,0 h de 11,0 h sem valor, fora dos totais'
    ]);
    expect(await linhasDe(page, 'recurso')).toEqual([
      ['PP-ABP C172', '5,0 h', 'R$ 2.100', 'R$ 400', 'R$ 2.500', 'R$ 500'],
      ['PR-VOB C152', '1,5 h', 'R$ 450', 'R$ 120', 'R$ 570', 'R$ 380'],
      ['SIM-MONO-A Sim. Mono', '2,0 h', 'R$ 180', 'R$ 120', 'R$ 300', 'R$ 150'],
      ['Sala Ground', '1,5 h', 'R$ 30', 'R$ 75', 'R$ 105', 'R$ 70'],
      ['PR-VOM PA-34', '1,0 h', 'sem valor', 'sem valor', 'sem valor', 'sem valor'],
      ['Total com valor', '10,0 h', 'R$ 2.760', 'R$ 715', 'R$ 3.475', 'R$ 347,50']
    ]);
    expect((await linhasDe(page, 'categoria')).map(l => l.slice(0, 2))).toEqual([['C172', '5,0 h'], ['C152', '1,5 h'], ['Simulador', '2,0 h'], ['Sala Ground', '1,5 h'], ['PA-34', '1,0 h'], ['Total com valor', '10,0 h']]);
    expect(await linhasDe(page, 'inva')).toEqual([
      ['Instrutor 01', '6,5 h', 'R$ 2.550', 'R$ 520', 'R$ 3.070', 'R$ 472,31'],
      ['Instrutor 02', '3,5 h + 1,0 h sem valor', 'R$ 210', 'R$ 195', 'R$ 405', 'R$ 115,71'],
      ['Total com valor', '10,0 h', 'R$ 2.760', 'R$ 715', 'R$ 3.475', 'R$ 347,50']
    ]);
    const fora = analise(page).locator('#valor-fora');
    await expect(fora).toContainText('1 unidade sem valor (1,0 h): PR-VOM');
    await expect(fora).toContainText('1 data não aprovada (1 unidade, 1,0 h): 05/11');
    await expect(fora).toContainText('Cancelados por motivo: Meteorologia 1');
    // E o painel do Administrador, embaixo
    await expect(painel(page)).toBeVisible();
  });

  comValores('o Gestor vê o mesmo custo, sem o painel e sem gravar', async ({ page, context }) => {
    const servidor = await servidorDoExemplo(context);
    await entrar(page, CONTAS.gestor);
    await irPara(page, 'analise');
    await expect(analise(page).locator('.st > div').first()).toContainText('R$ 3.475');
    await expect(analise(page).locator('table[data-valor-tabela="inva"] tbody tr')).toHaveCount(3);
    await expect(painel(page)).toBeHidden();
    expect(chamadas(servidor, 'salvar_valores')).toEqual([]);
  });

  comValores('o mês anterior pelo teclado: o foco fica no botão, e o mês sem horas não mostra zero', async ({ page, context }) => {
    await servidorDoExemplo(context);
    await entrar(page, CONTAS.administrador);
    await irPara(page, 'analise');
    await expect(analise(page).locator('.st > div').first()).toContainText('R$ 3.475');
    await page.locator('#valor-mes-anterior').focus();
    await page.keyboard.press('Enter');
    await expect(analise(page).locator('#valor-mes')).toHaveText('outubro de 2026');
    await expect(page.locator('#valor-mes-anterior')).toBeFocused();
    await expect(status(page)).toHaveText('Custo de outubro de 2026.');
    expect(await numeros(page)).toEqual([
      '— Custo das horas escaladas nenhuma hora com valor no mês',
      '— Custo total por hora recurso e INVA',
      '0,0 h Horas com valor nenhuma unidade no mês',
      '— Cobertura nenhuma hora escalada no mês'
    ]);
    await page.locator('#valor-mes-seguinte').press('Enter');
    await expect(analise(page).locator('#valor-mes')).toHaveText('novembro de 2026');
    await expect(page.locator('#valor-mes-seguinte')).toBeDisabled();
  });

  comValores('o leitor de tela: as tabelas com título e cabeçalhos; o celular (390 px) sem rolar para o lado', async ({ page, context }) => {
    await servidorDoExemplo(context);
    await page.setViewportSize({ width: 390, height: 844 });
    await entrar(page, CONTAS.administrador);
    await irPara(page, 'analise');
    await expect(analise(page).locator('.st > div').first()).toContainText('R$ 3.475');
    for (const tabela of ['recurso', 'categoria', 'inva']) {
      const t = analise(page).locator(`table[data-valor-tabela="${tabela}"]`);
      await expect(t).toHaveAccessibleName(tabela === 'recurso' ? 'Por recurso' : tabela === 'categoria' ? 'Por categoria' : 'Por INVA');
      await expect(t.locator('thead th[scope="col"]')).toHaveCount(6);
      await expect(t.locator('tbody th[scope="row"]').first()).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // No celular a linha vira um cartão: o cabeçalho sai da tela (o leitor de tela continua com ele), e cada valor vem com o
    // nome da coluna
    await expect(analise(page).locator('table[data-valor-tabela="recurso"] thead')).toHaveCSS('position', 'absolute');
    const celula = analise(page).locator('table[data-valor-tabela="recurso"] tbody tr').first().locator('td').first();
    expect(await celula.evaluate(td => getComputedStyle(td, '::before').content)).toBe('"Horas"');
    await expect(painel(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
