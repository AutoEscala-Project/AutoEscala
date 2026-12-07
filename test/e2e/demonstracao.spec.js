// O roteiro da demonstração da gestão de aeronaves (scripts/roteiro-da-demonstracao.mjs, docs/DEMONSTRACAO.md), passo a
// passo, sem pausas: cada passo confere o que a gravação (scripts/gravar-demonstracao.mjs) vai mostrar. Na demonstração
// sem rede: nenhum pedido sai do endereço, nem o do PDF
import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures.js';
import { ROTEIRO } from '../../scripts/roteiro-da-demonstracao.mjs';

test.describe('O roteiro da demonstração', () => {
  test.use({ preferencias: false, viewport: { width: 1440, height: 900 } });

  test('os oito passos, na demonstração sem rede', async ({ page, context, baseURL }) => {
    const origem = new URL(baseURL).origin;
    // Um pedido fora do endereço é anotado e não sai
    const deFora = [];
    await context.route('**/*', route => {
      const url = route.request().url();
      if (new URL(url).origin !== origem) { deFora.push(url); return route.abort(); }
      return route.fallback();
    });
    const pdfs = [];
    const ajudas = {
      page, expect,
      clicar: locator => locator.click(),
      escolher: (select, valor) => select.selectOption(valor),
      pausa: async () => {},
      legenda: () => {},
      baixar: async (acao, nome) => {
        const [download] = await Promise.all([page.waitForEvent('download'), acao()]);
        expect(download.suggestedFilename()).toBe(nome);
        pdfs.push(await readFile(await download.path()));
      }
    };
    for (const { titulo, passo } of ROTEIRO) await test.step(titulo, () => passo(ajudas));

    expect(ROTEIRO).toHaveLength(8);
    // O PDF: um PDF de verdade, com o título e o que o relatório diz
    expect(pdfs).toHaveLength(1);
    // O texto do PDF, sem o escape dos parênteses das strings do PDF ("\(holding\)")
    const pdf = pdfs[0].toString('latin1').replace(/\\([()\\])/g, '$1');
    expect(pdf.startsWith('%PDF-')).toBe(true);
    for (const texto of ['Relatório do proprietário', 'Proprietário A (holding)', 'PS-YAA', 'PS-YAC', 'Oficina Alfa', 'Demonstração: dados fictícios']) {
      expect(pdf, texto).toContain(texto);
    }
    expect(pdf).not.toContain('ACPM');
    expect(deFora).toEqual([]);
  });
});
