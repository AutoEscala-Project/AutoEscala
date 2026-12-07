// O roteiro da demonstração da gestão de aeronaves (docs/DEMONSTRACAO.md): os oito passos, cada um com a legenda e o
// que faz e confere na tela. Os mesmos passos servem ao teste (test/e2e/demonstracao.spec.js, sem pausa) e à gravação
// (scripts/gravar-demonstracao.mjs, no ritmo de uma pessoa, com o cursor e as legendas). Na demonstração sem rede, com
// o dia fixo: os cenários do gerador (js/gestao/gerador/cenarios.js) caem sempre nos mesmos dias.
//
// Cada passo recebe { page, expect, clicar, escolher, pausa, legenda }: clicar e escolher movem o cursor na gravação;
// pausa(ms) espera só na gravação; legenda(texto) troca a legenda só na gravação.

export const ENDERECO_DA_DEMONSTRACAO = '/gestao?local=1&hoje=2026-12-16';

const barra = (page, matricula, dia) => page.locator('.voos-grade tbody tr', { has: page.locator('.voos-matricula', { hasText: matricula }) })
  .locator('td').nth(dia).locator('.voo-barra');
const aba = (page, tela) => page.locator(`#navegacao a[data-tela="${tela}"]`);

export const ROTEIRO = Object.freeze([
  {
    titulo: '1. Voos: hoje e a semana',
    async passo({ page, expect, pausa, legenda }) {
      legenda('Voos: o que sai hoje e a semana da frota. Quatro viagens estão sem tripulação.');
      await page.goto(`${ENDERECO_DA_DEMONSTRACAO}#/voo`);
      await expect(page.locator('.voos-grade')).toBeVisible();
      await expect(page.locator('.voo-barra.aberta')).toHaveCount(4);
      await expect(barra(page, 'PS-YAA', 1)).toContainText('Sem tripulação');
      await expect(page.locator('#faixa-demonstracao')).toContainText('Demonstração · dados fictícios');
      await pausa(5000);
    }
  },
  {
    titulo: '2. "Escalar tripulação", e quem ficou de fora e por quê',
    async passo({ page, expect, clicar, pausa, legenda }) {
      legenda('"Escalar tripulação": a escala segue a Lei do Aeronauta (Lei 13.475/2017).');
      await clicar(page.locator('#btn-escalar'));
      await expect(page.locator('#voos-status')).toContainText('3 viagens preenchidas; 1 sem tripulação possível.');
      await expect(page.locator('#voos-status li')).toContainText('A jornada da viagem é de 15h05');
      await expect(page.locator('.voo-barra.aberta')).toHaveCount(1);
      await pausa(4500);
      legenda('Na viagem de quinta, quem ficou de fora: o repouso curto e o CMA que vence hoje.');
      await clicar(barra(page, 'PS-YAA', 1));
      await expect(page.locator('#voo-titulo')).toHaveText('PS-YAA · Phenom 100EV · qui 17/12');
      const candidatos = page.locator('.voo-candidatos li');
      await expect(candidatos.filter({ hasText: 'Rafael Monteiro' })).toContainText('a lei pede 12 h (art. 48)');
      await expect(candidatos.filter({ hasText: 'Patrícia Lemos' })).toContainText('CMA vence em 16/12/2026');
      await candidatos.filter({ hasText: 'Rafael Monteiro' }).scrollIntoViewIfNeeded();
      await pausa(5500);
      legenda('No sábado, Marcos perderia o último fim de semana de folga possível do mês (art. 52).');
      await page.locator('.voos-grade').scrollIntoViewIfNeeded();
      await clicar(barra(page, 'PS-YAD', 3));
      await expect(page.locator('#voo-titulo')).toContainText('PS-YAD');
      const marcos = page.locator('.voo-candidatos li').filter({ hasText: 'Marcos Teixeira' });
      await expect(marcos).toContainText('Perderia o último sábado e domingo de folga possível do mês (art. 52).');
      await marcos.scrollIntoViewIfNeeded();
      await pausa(5000);
    }
  },
  {
    titulo: '3. A aeronave que não pode voar',
    async passo({ page, expect, clicar, pausa, legenda }) {
      legenda('O PS-YAC está na Oficina Alfa: os dias dele aparecem fora de operação.');
      await page.locator('.voos-grade').scrollIntoViewIfNeeded();
      const yac = page.locator('.voos-grade tbody tr', { has: page.locator('.voos-matricula', { hasText: 'PS-YAC' }) });
      await expect(yac.locator('td.fora-de-operacao')).toHaveCount(2);
      await expect(yac.locator('td').nth(0)).toContainText('Em manutenção · Oficina Alfa');
      await pausa(4500);
      legenda('O CVA do PS-YAG vence antes de uma viagem já marcada: o sistema bloqueia e diz por quê.');
      await clicar(page.locator('.voos-alertas').getByRole('link', { name: 'Viagem do PS-YAG em 29/12 bloqueada' }));
      await expect(page.locator('.voo-bloqueada')).toContainText('CVA vence em 28/12/2026, antes de 29/12/2026.');
      await page.locator('.voo-bloqueada').scrollIntoViewIfNeeded();
      await pausa(5000);
    }
  },
  {
    titulo: '4. Documentos: o que vence em 60 dias, e a fonte',
    async passo({ page, expect, clicar, escolher, pausa, legenda }) {
      legenda('Documentos: as validades da frota e dos pilotos, cada uma com a fonte.');
      await clicar(aba(page, 'doc'));
      await expect(page.locator('.doc-matriz')).toHaveCount(2);
      await pausa(2500);
      await escolher(page.locator('#doc-situacao'), 'ate-60');
      const cva = page.locator('.doc-matriz tbody tr', { has: page.getByRole('link', { name: 'PS-YAG', exact: true }) }).locator('td[data-rotulo="CVA"]');
      await expect(cva).toContainText('28/12/2026');
      await expect(cva).toContainText('RAB · simulada');
      await pausa(4000);
      legenda('O CVA vem do RAB da ANAC (aqui, uma resposta simulada), e a tela diz isso.');
      await clicar(cva.locator('a'));
      await expect(page.locator('#det-aer')).toContainText('RAB/ANAC (rab-api) · resposta simulada');
      await page.locator('#det-aer .aer-campos').first().scrollIntoViewIfNeeded();
      await pausa(5500);
    }
  },
  {
    titulo: '5. Pilotos: o limite menor e a folga do fim de semana',
    async passo({ page, expect, clicar, pausa, legenda }) {
      legenda('Pilotos: Juliana voou jato e turbo-hélice no mês, e vale o limite menor de horas (art. 33).');
      await clicar(aba(page, 'pil'));
      await clicar(page.locator('#pil .lista-linha').filter({ hasText: 'Juliana Prado' }).locator('.lista-botao'));
      const detalhe = page.locator('#det-pil');
      await expect(detalhe).toContainText('voou jato e turbo-hélice: vale o limite menor, art. 33, § 1º');
      await pausa(5500);
      legenda('Marcos: o painel da Lei mostra as folgas do mês e o fim de semana livre que resta.');
      await clicar(page.locator('#pil .lista-linha').filter({ hasText: 'Marcos Teixeira' }).locator('.lista-botao'));
      await expect(detalhe).toContainText('Marcos Teixeira');
      await expect(detalhe).toContainText('Folgas no mês');
      await pausa(5000);
    }
  },
  {
    titulo: '6. Financeiro (Protótipo): o mês passado',
    async passo({ page, expect, clicar, pausa, legenda }) {
      legenda('Financeiro (protótipo): o mês passado. Uma conta vencida, e o PS-YAA acima do orçado.');
      await clicar(aba(page, 'fin'));
      await expect(page.locator('#fin-mes')).toHaveValue('2026-11-01');
      await expect(page.locator('.fin-vencidas')).toContainText('PS-YAE · Hangar de 11/2026');
      await pausa(4500);
      const linha = m => page.locator('.fin-frota tbody tr', { has: page.locator('.fin-aeronave', { hasText: m }) });
      await clicar(linha('PS-YAA').locator('.fin-aeronave'));
      await expect(page.locator('.fin-categorias tr.acima').first()).toContainText('Combustível');
      legenda('O PS-YAA fez viagens extras: o combustível passou do orçado, e o custo por hora aparece.');
      await page.locator('.fin-categorias').scrollIntoViewIfNeeded();
      await pausa(5500);
      legenda('O King Air dos cotistas: a divisão 60/40, centavo a centavo.');
      await page.locator('.fin-frota').scrollIntoViewIfNeeded();
      await clicar(linha('PS-YAF').locator('.fin-aeronave'));
      await expect(page.locator('.fin-divisao li').first()).toContainText('Cotista C1 (60%)');
      await page.locator('.fin-divisao').scrollIntoViewIfNeeded();
      await pausa(5000);
    }
  },
  {
    titulo: '7. Fornecedores (Protótipo): a cotação',
    async passo({ page, expect, clicar, pausa, legenda }) {
      legenda('Fornecedores (protótipo): a Oficina Alfa, a ordem de serviço aberta do PS-YAC...');
      await clicar(aba(page, 'for'));
      await clicar(page.locator('#for .lista-linha').filter({ hasText: 'Oficina Alfa' }).locator('.lista-botao'));
      const detalhe = page.locator('#det-for');
      await expect(detalhe.locator('.for-ordens li').first()).toContainText('Aberta PS-YAC');
      await pausa(4500);
      legenda('...e a cotação: a proposta mais barata é de quem não tem RBAC 145.');
      const propostas = detalhe.locator('.for-propostas tbody tr');
      await expect(propostas).toHaveCount(3);
      await expect(propostas.nth(0).locator('td[data-rotulo="RBAC 145"]')).toHaveText('Não');
      await detalhe.locator('.for-propostas').scrollIntoViewIfNeeded();
      await pausa(6000);
    }
  },
  {
    titulo: '8. Análise: o relatório do proprietário e o PDF',
    async passo({ page, expect, clicar, escolher, pausa, legenda, baixar }) {
      legenda('Análise: o relatório do mês para o proprietário.');
      await clicar(aba(page, 'ana'));
      await escolher(page.locator('#ana-proprietario'), { label: 'Proprietário A (holding)' });
      await expect(page.locator('#ana-mes')).toHaveValue('2026-11-01');
      await expect(page.locator('#ana-titulo')).toHaveText('Proprietário A (holding) · novembro de 2026');
      await expect(page.locator('.ana-aeronaves tbody tr')).toHaveCount(5);
      await pausa(4500);
      legenda('Voos e rotas, custos contra o orçado, documentos que vencem e ordens de serviço.');
      await page.locator('#ana-relatorio h4').nth(2).scrollIntoViewIfNeeded();
      await pausa(4500);
      legenda('"Exportar PDF": o relatório sai pronto para mandar ao proprietário.');
      await page.locator('#btn-exportar-pdf').scrollIntoViewIfNeeded();
      await baixar(() => clicar(page.locator('#btn-exportar-pdf')), 'relatorio-proprietario-a-holding-2026-11.pdf');
      await pausa(4000);
    }
  }
]);
