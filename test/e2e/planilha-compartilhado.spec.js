// O Excel no modo compartilhado (o Supabase falso, com o Storage de test/e2e/falso/armazenamento.js): a planilha vai para o
// bucket privado das planilhas temporárias e a aba nova a lê pelo link assinado de 1 h, que serve também em outro computador
// sem login. O registro da exportação (o H) é escrito quando a aba mostrou a planilha. O link vencido, o Storage fora do ar
// (a aba recebe o arquivo direto, sem link), o Gestor e a limpeza das planilhas antigas
import { readFile } from 'node:fs/promises';
import { test, expect, prepararContexto, vigiarErros, entrar, irPara, AMANHA, abrirPlanilhaNaAba, baixarPelaAba, tabelaDaPlanilha, botaoCopiarDaAba, erroDaAba,
  registroDaExportacao } from './fixtures.js';
import { instalarSupabaseFalso, documentosAtuais, CONTAS } from './supabase-falso.js';
import { comExemplo } from '../helpers/exemplo.js';
import { estadoSintetico } from '../helpers/estado.js';

const NOME_NO_BANCO = new RegExp(`^escala-acpm-${AMANHA}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.xlsx$`);
const textosDaTabela = aba => tabelaDaPlanilha(aba).locator('tr').evaluateAll(linhas => linhas.map(l => [...l.cells].map(c => c.textContent)));
const servidorComExemplo = context => instalarSupabaseFalso(context, documentosAtuais(comExemplo(estadoSintetico()), AMANHA));

test.describe('O Excel numa aba nova, pelo link assinado (modo compartilhado)', () => {
  test('o operador: a planilha vai para o bucket, a aba a abre pelo link, "Baixar" dá o mesmo arquivo e a exportação fica registrada', async ({ page, context }) => {
    const servidor = await servidorComExemplo(context);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    const aba = await abrirPlanilhaNaAba(page);
    expect([...servidor.planilhas.keys()]).toEqual([expect.stringMatching(NOME_NO_BANCO)]);
    const [nome] = servidor.planilhas.keys();
    expect(servidor.planilhas.get(nome).dono).toBe('operador');
    // O endereço da aba é o do link (recarregar e copiar abrem a mesma planilha)
    const endereco = new URLSearchParams(new URL(aba.url()).hash.slice(1));
    expect(endereco.get('arquivo')).toMatch(new RegExp(`^https://acpm-teste\\.supabase\\.invalid/storage/v1/object/sign/exportacoes/${nome.replace(/\./g, '\\.')}\\?token=.+&download=escala-acpm-${AMANHA}\\.xlsx$`));
    expect(endereco.get('nome')).toBe(`escala-acpm-${AMANHA}.xlsx`);
    await expect(aba.locator('#validade')).toHaveText(/^O link vale até \d{2}:\d{2} \(1 hora\)\. Depois disso, exporte de novo no AutoEscala\.$/);
    await expect(botaoCopiarDaAba(aba)).toBeVisible();
    await expect(page.locator('#toast-box .toast.ok').filter({ hasText: 'Planilha aberta numa aba nova.' })).toBeVisible();
    await expect.poll(() => Object.keys(servidor.dias.get(AMANHA).conteudo.exportacoes || {})).toEqual(['xlsx']);
    await expect(registroDaExportacao(page, 'xlsx')).toHaveText(/^Exportado em /);
    const baixada = await baixarPelaAba(aba);
    expect(baixada.suggestedFilename()).toBe(`escala-acpm-${AMANHA}.xlsx`);
    expect(Buffer.compare(await readFile(await baixada.path()), servidor.planilhas.get(nome).bytes)).toBe(0);
    // Recarregar a aba: a mesma planilha, pelo link
    const antes = await textosDaTabela(aba);
    await aba.reload();
    await expect(tabelaDaPlanilha(aba)).toBeVisible();
    expect(await textosDaTabela(aba)).toEqual(antes);
  });

  test('"Copiar link": em outro navegador, sem login, a mesma planilha; depois de 1 h, o link venceu', async ({ page, context, browser }) => {
    const servidor = await servidorComExemplo(context);
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    const aba = await abrirPlanilhaNaAba(page);
    await botaoCopiarDaAba(aba).click();
    await expect(aba.locator('#estado')).toHaveText('Link copiado: quem abrir vê esta planilha até o link vencer, sem entrar no AutoEscala.');
    const link = await aba.evaluate(() => navigator.clipboard.readText());
    expect(link).toBe(aba.url());
    const daqui = await textosDaTabela(aba);
    // O computador do CAVOK: outro navegador, sem conta
    const outro = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await prepararContexto(outro);
    await servidor.instalar(outro);
    const cavok = await outro.newPage();
    await cavok.goto(link);
    await expect(tabelaDaPlanilha(cavok)).toBeVisible();
    expect(await textosDaTabela(cavok)).toEqual(daqui);
    // 61 minutos depois (o relógio do servidor), o link não vale mais
    servidor.avancarRelogio(61);
    await cavok.reload();
    await expect(erroDaAba(cavok)).toHaveText('O link expirou ou não vale mais. Exporte de novo no AutoEscala (Aprovar › Excel).');
    await expect(tabelaDaPlanilha(cavok)).toHaveCount(0);
    await aba.reload();
    await expect(erroDaAba(aba)).toHaveText('O link expirou ou não vale mais. Exporte de novo no AutoEscala (Aprovar › Excel).');
    await outro.close();
  });

  test('o Storage fora do ar: a aba recebe o arquivo direto (sem link), "Baixar" funciona e a exportação fica registrada', async ({ browser }) => {
    const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await prepararContexto(contexto);
    const servidor = await servidorComExemplo(contexto);
    const page = await contexto.newPage();
    const erros = vigiarErros(page, { statusEsperados: [503] });
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    servidor.falhar('/storage/v1/object/', 1);
    const aba = await abrirPlanilhaNaAba(page);
    await expect(aba.locator('#validade')).toHaveText('Sem link: esta planilha está só nesta aba (o arquivo não foi enviado ao servidor). Baixar funciona normalmente.');
    await expect(botaoCopiarDaAba(aba)).toBeHidden();
    expect(servidor.planilhas.size).toBe(0);
    const baixada = await baixarPelaAba(aba);
    expect(baixada.suggestedFilename()).toBe(`escala-acpm-${AMANHA}.xlsx`);
    expect((await readFile(await baixada.path())).subarray(0, 2).toString()).toBe('PK');
    await expect.poll(() => Object.keys(servidor.dias.get(AMANHA).conteudo.exportacoes || {})).toEqual(['xlsx']);
    expect(erros).toEqual([]);
    await contexto.close();
  });

  test('o gestor: a planilha vai para o bucket e abre pelo link, sem registrar a exportação e sem limpar nada', async ({ page, context }) => {
    const servidor = await servidorComExemplo(context);
    servidor.semearPlanilha(`escala-acpm-2026-11-01-00000000-0000-4000-8000-000000000001.xlsx`, { horasAtras: 5 });
    await entrar(page, CONTAS.gestor, { url: `./?supabase=teste&data=${AMANHA}` });
    await irPara(page, 'apr');
    const aba = await abrirPlanilhaNaAba(page);
    await expect(botaoCopiarDaAba(aba)).toBeVisible();
    const enviadas = [...servidor.planilhas].filter(([nome]) => NOME_NO_BANCO.test(nome));
    expect(enviadas.map(([, p]) => p.dono)).toEqual(['gestor']);
    expect(servidor.planilhas.size, 'a antiga continua: o gestor não limpa').toBe(2);
    expect(servidor.chamadasAoArmazenamento.map(c => c.rota)).toEqual(['envio', 'assinatura', 'leitura']);
    await expect(registroDaExportacao(page, 'xlsx')).toHaveText('Ainda não exportado.');
    expect(servidor.gravacoes).toEqual([]);
  });

  test('a limpeza: a exportação do operador apaga as planilhas de mais de 2 h, e as recentes ficam', async ({ page, context }) => {
    const servidor = await servidorComExemplo(context);
    const antiga = 'escala-acpm-2026-11-09-00000000-0000-4000-8000-000000000003.xlsx';
    const recente = 'escala-acpm-2026-11-10-00000000-0000-4000-8000-000000000004.xlsx';
    servidor.semearPlanilha(antiga, { horasAtras: 3 });
    servidor.semearPlanilha(recente, { horasAtras: 0.5 });
    await entrar(page, CONTAS.operador);
    await irPara(page, 'apr');
    await abrirPlanilhaNaAba(page);
    await expect.poll(() => servidor.planilhas.has(antiga)).toBe(false);
    expect(servidor.planilhas.has(recente)).toBe(true);
    expect([...servidor.planilhas.keys()].filter(n => NOME_NO_BANCO.test(n))).toHaveLength(1);
    expect(servidor.chamadasAoArmazenamento.filter(c => c.rota === 'remocao').map(c => [c.perfil, c.status])).toEqual([['operador', 200]]);
  });
});
