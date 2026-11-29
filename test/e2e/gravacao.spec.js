// A gravação vem antes dos desenhos (js/actions.js, save): um desenho que falha (uma tela pela metade durante o redesenho,
// um elemento que saiu da página) vai para o console, e a alteração continua gravada e no histórico. Antes, a escala era
// redesenhada antes de gravar, e um desenho que falhava deixava a alteração só na tela
import { test, expect, abrirSintetico, irPara, alternarDisponivel, caixaDisponivel, abrirInstrutor, campoDoInstrutor, prepararContexto, vigiarErros, AMANHA } from './fixtures.js';

const diaGravado = page => page.evaluate(chave => localStorage.getItem(chave) || '', `acpm4_dia_${AMANHA}`);
const historicoGravado = page => page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_historico') || '[]').map(e => e.descricao));

// Uma página sem a vigilância de erros do test padrão: o erro do desenho que falha é esperado, e o teste confere qual foi
async function novaPagina(browser) {
  const contexto = await browser.newContext();
  await prepararContexto(contexto);
  const page = await contexto.newPage();
  return { contexto, page, erros: vigiarErros(page) };
}

test.describe('A gravação antes dos desenhos', () => {
  test('um desenho da escala que falha não impede a gravação nem o histórico: o erro vai para o console', async ({ browser }) => {
    const { contexto, page, erros } = await novaPagina(browser);
    await abrirSintetico(page);
    await irPara(page, 'rec');
    // A Escala é desenhada a cada escala refeita: sem o lugar dos critérios da compactação, o desenho dela falha
    await page.evaluate(() => document.getElementById('criterios').remove());
    await alternarDisponivel(page, 'PR-BTB', false);
    await expect.poll(() => diaGravado(page)).toContain('"PR-BTB":false');
    await expect.poll(() => historicoGravado(page)).toEqual(['PR-BTB: Manutenção']);
    // Os desenhos seguintes foram feitos: o histórico da tela mostra a entrada
    await expect(page.locator('#log-cnt')).toHaveText('1');
    expect(erros.length, erros.join('\n')).toBeGreaterThan(0);
    expect(erros.every(e => e.startsWith('console:')), erros.join('\n')).toBe(true);
    await contexto.close();
  });

  test('sem a marca "Atualizada às", a alteração é gravada e entra no histórico, sem erro', async ({ browser }) => {
    const { contexto, page, erros } = await novaPagina(browser);
    await abrirSintetico(page);
    await irPara(page, 'rec');
    await page.evaluate(() => document.getElementById('escala-atualizada').remove());
    await alternarDisponivel(page, 'PR-BTB', false);
    await expect.poll(() => diaGravado(page)).toContain('"PR-BTB":false');
    await expect.poll(() => historicoGravado(page)).toEqual(['PR-BTB: Manutenção']);
    await expect(page.locator('#log-cnt')).toHaveText('1');
    expect(erros).toEqual([]);
    await contexto.close();
  });
});

// B2 (fumaça, C15): no modo local, duas abas deste navegador abertas na mesma data. A aba que grava sem ter lido a mudança da
// outra tem a gravação recusada, como no modo compartilhado (o 409 do servidor): a tela fica só para consulta, com o aviso,
// e nada é gravado por cima da outra aba; recarregada, ela mostra a mudança da outra e volta a gravar
test.describe('Duas abas deste navegador na mesma data (modo local)', () => {
  const avAgora = async page => JSON.parse(await diaGravado(page)).av;

  test('a segunda aba a gravar fica só para consulta, sem apagar a mudança da primeira; recarregada, segue', async ({ page, context }) => {
    await abrirSintetico(page);
    const outra = await context.newPage();
    const errosDaOutra = vigiarErros(outra);
    await outra.goto('./');
    await expect(outra.locator('body[data-pronto]')).toBeAttached();

    // A primeira aba grava: o PR-BTB em manutenção
    await irPara(page, 'rec');
    await alternarDisponivel(page, 'PR-BTB', false);
    await expect.poll(async () => (await avAgora(page))['PR-BTB']).toBe(false);

    // A outra aba, sem ter lido isso, muda o PR-IGU: a gravação é recusada, e a tela trava com o aviso
    await irPara(outra, 'rec');
    await alternarDisponivel(outra, 'PR-IGU', false);
    // O aviso diz que foi outra aba deste navegador (no modo local não há outras pessoas)
    await expect(outra.locator('#aviso-sync-texto')).toHaveText('Outra aba deste navegador alterou a escala enquanto você editava. A tela ficou só para consulta: recarregue para ver a versão atual e continuar (a sua última alteração não foi salva), e edite numa aba só.');
    expect(await avAgora(page)).toMatchObject({ 'PR-BTB': false });
    expect((await avAgora(page))['PR-IGU']).not.toBe(false);
    await expect(outra.locator('body')).toHaveAttribute('data-role', 'gestor');
    expect(await historicoGravado(page)).toEqual(['PR-BTB: Manutenção']);

    // Recarregada, a outra aba mostra o PR-BTB em manutenção e volta a gravar
    await outra.reload();
    await expect(outra.locator('body[data-pronto]')).toBeAttached();
    await irPara(outra, 'rec');
    await expect(caixaDisponivel(outra, 'PR-BTB')).not.toBeChecked();
    await alternarDisponivel(outra, 'PR-IGU', false);
    await expect.poll(async () => avAgora(page)).toMatchObject({ 'PR-BTB': false, 'PR-IGU': false });
    await expect.poll(() => historicoGravado(page)).toEqual(['PR-BTB: Manutenção', 'PR-IGU: Manutenção']);
    expect(errosDaOutra).toEqual([]);
    await outra.close();
  });

  // O cadastro, como no modo compartilhado: a aba que não leu a mudança da outra lê a data de novo, e o aviso diz o que não
  // foi gravado e que foi outra aba deste navegador
  test('o cadastro mudado na outra aba: a segunda lê a data de novo, e o aviso diz que foi outra aba', async ({ page, context }) => {
    await abrirSintetico(page);
    const outra = await context.newPage();
    const errosDaOutra = vigiarErros(outra);
    await outra.goto('./');
    await expect(outra.locator('body[data-pronto]')).toBeAttached();
    const cadastro = () => page.evaluate(() => JSON.parse(localStorage.getItem('acpm4_cadastro')));
    const [primeiro, segundo] = (await cadastro()).ins;

    await abrirInstrutor(page, primeiro.id);
    await campoDoInstrutor(page, 'kg').fill('81');
    await campoDoInstrutor(page, 'kg').press('Tab');
    await expect.poll(async () => (await cadastro()).ins.find(i => i.id === primeiro.id).kg).toBe(81);

    await abrirInstrutor(outra, segundo.id);
    await campoDoInstrutor(outra, 'kg').fill('77');
    await campoDoInstrutor(outra, 'kg').press('Tab');
    await expect(outra.locator('#aviso-sync-texto')).toHaveText(
      `Outra aba deste navegador alterou o cadastro enquanto você editava: a tela mostra a versão atual, e esta alteração não foi gravada: Peso ${segundo.nm}: 77 kg. Refaça o que ainda for preciso.`);
    const depois = await cadastro();
    expect(depois.ins.find(i => i.id === primeiro.id).kg).toBe(81);
    expect(depois.ins.find(i => i.id === segundo.id).kg).toBe(segundo.kg);
    expect(errosDaOutra).toEqual([]);
    await outra.close();
  });
});
