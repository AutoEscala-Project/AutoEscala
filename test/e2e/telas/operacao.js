// O driver da operação do dia (os testes de fumaça, test/e2e/fumaca/): o que o operador faz na Escala durante o dia e lê
// dela, sem passar pelos donos das telas (a aprovação, as exportações e o editor ficam em telas/escala.js): os voos da
// Lista lidos como dados (o horário, o aluno, o recurso, o INVA, o status, a chave do voo), o status de um voo (o
// diálogo do Cancelado e do Atrasado), os campos do editor do voo e do "+ Agendar voo"
import { expect } from '@playwright/test';
import { abrirEscala } from './escala.js';

// Os voos da Lista (a vista Lista da Escala aberta), um por aluno: a turma de Ground repete o horário, a missão, o recurso e
// o INVA da primeira linha dela. { fKey, a, b, inicio, fim, aluno, missao, recurso, tipo, instrutor, status, conflito,
// fixo, cancelado }. Os minutos a e b saem do texto da linha ("08:20–09:20"). A Escala abre na Lista antes, se preciso
export async function lerVoos(page) {
  if (!await page.locator('#out .tabela-escala').isVisible()) await abrirEscala(page);
  return page.locator('#out').evaluate(out => {
    const tabela = out.querySelector('.tabela-escala table');
    if (!tabela) return [];
    const minutos = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    const texto = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
    const voos = [];
    let grupo = null;
    for (const tr of tabela.querySelectorAll('tbody tr:not(.win)')) {
      const status = tr.querySelector('.c-status select');
      // A chave do voo: a do botão do INVA, ou a do "✕" (o aluno e a missão; a sessão é a 1)
      const ins = tr.querySelector('[data-act="trocar-instrutor"]'), tirar = tr.querySelector('[data-act="rm-fly"]');
      const base = {
        aluno: texto(tr.querySelector('.c-aluno b')),
        status: status ? status.value : texto(tr.querySelector('.c-status')),
        fKey: ins ? ins.dataset.fkey : tirar ? `${tirar.dataset.id}_${tirar.dataset.mid}_1` : null,
        cancelado: tr.classList.contains('st-Cancelado')
      };
      if (tr.classList.contains('membro') && grupo) {
        voos.push({ ...grupo, ...base });
        continue;
      }
      const hr = tr.querySelector('.c-hr');
      const [, de, ate] = texto(hr).match(/(\d\d:\d\d)–(\d\d:\d\d)/) || [];
      const recurso = tr.querySelector('.c-aviao');
      const tipo = texto(recurso && recurso.querySelector('small'));
      const instrutor = tr.querySelector('.c-instr');
      const sel = instrutor && instrutor.querySelector('select');
      grupo = {
        inicio: de, fim: ate, a: minutos(de), b: minutos(ate) || 1440,
        missao: texto(tr.querySelector('.c-missao')),
        recurso: texto(recurso).replace(tipo, '').trim(), tipo,
        instrutor: sel ? sel.options[sel.selectedIndex].textContent.trim() : texto(instrutor),
        conflito: Boolean(hr.querySelector('.tag.er')) || tr.classList.contains('em-conflito'),
        fixo: Boolean(hr.querySelector('.fixo'))
      };
      if (grupo.b < grupo.a) grupo.b += 1440;
      voos.push({ ...grupo, ...base });
    }
    return voos;
  });
}

// A linha de um voo na Lista (pelo nome do aluno) e o status dele
export const linhaDoVoo = (page, aluno) => page.locator('#out tbody tr:not(.win)', { hasText: aluno });
export const statusDoVoo = (page, aluno) => linhaDoVoo(page, aluno).locator('.st-sel');
export const detalheDoStatus = (page, aluno) => linhaDoVoo(page, aluno).locator('.st-detalhe');

// O diálogo do status (Cancelado pede o motivo; Atrasado, a nova decolagem)
export const dialogoDoStatus = page => page.locator('#dlg-status');
// Muda o status de um voo na Lista: { motivo: 'Meteorologia' } no Cancelado, { decolagem: '10:40' } no Atrasado. Volta
// com o diálogo fechado (a pergunta antes de refazer, fora da escala aprovada, fica para quem chamou)
export async function mudarStatus(page, aluno, status, { motivo = null, decolagem = null } = {}) {
  await statusDoVoo(page, aluno).selectOption(status);
  if (status === 'Cancelado' || status === 'Atrasado') {
    const dialogo = dialogoDoStatus(page);
    await expect(dialogo).toBeVisible();
    if (motivo) await dialogo.getByLabel(motivo, { exact: true }).check();
    if (decolagem) await dialogo.getByLabel('Nova decolagem').fill(decolagem);
    await dialogo.getByRole('button', { name: 'Confirmar' }).click();
    await expect(dialogo).toBeHidden();
  }
}

// O editor do voo aberto (telas/escala.js o abre): os campos que mudam o voo ('horario', 'recurso', 'instrutor', 'missao',
// 'aluno', 'duracao') e os avisos
export const campoDoEditor = (page, campo) => page.locator(`#voo-${campo}`);
export const avisosDoEditor = page => page.locator('#voo-avisos');
export const contextoDoEditor = page => page.locator('#voo-contexto');

// "+ Agendar voo" (o botão da Escala) e o diálogo: os campos ('aluno', 'missao', 'recurso', 'instrutor', 'horario',
// 'horas') e a prévia do que muda. abrirAgendamento: o diálogo com o aluno escolhido e a prévia conferida
export const dialogoDoAgendamento = page => page.locator('#dlg-agendar');
export const campoDoAgendamento = (page, campo) => page.locator(`#agd-${campo}`);
export const previaDoAgendamento = page => page.locator('#agd-previa');
export async function abrirAgendamento(page, stuId) {
  await page.locator('#btn-agendar').click();
  await expect(dialogoDoAgendamento(page)).toBeVisible();
  await campoDoAgendamento(page, 'aluno').selectOption(String(stuId));
}

// Os avisos do alto da página (os toasts)
export const avisosDoApp = page => page.locator('#toast-box');
// O contador das entradas do Histórico no topo
export const contagemDoHistorico = page => page.locator('#log-cnt');

// As tarefas do cartão de uma etapa na linha ('registrados', 'aguardando', 'aprovados', 'fora-da-escala'): o estado delas
// ('nenhum', 'atencao', 'feito') e o número
export const tarefaDaLinha = (page, tarefa) => page.locator(`#linha .tarefa[data-tarefa="${tarefa}"]`);

// As Sugestões do voo (o cancelado, o do conflito): o botão na linha da Lista, a gaveta e "Dar a vaga" ao 1º da lista de
// espera do horário (N14)
export const gavetaDasSugestoes = page => page.locator('#painel-reparo');
export const vagaDaListaDeEspera = page => gavetaDasSugestoes(page).locator('.opcoes-reparo li.espera');
export async function abrirSugestoes(page, aluno) {
  await linhaDoVoo(page, aluno).getByRole('button', { name: 'Sugestões' }).click();
  await expect(gavetaDasSugestoes(page)).toBeVisible();
}
export async function darAVaga(page) {
  await vagaDaListaDeEspera(page).getByRole('button', { name: 'Dar a vaga' }).click();
  await expect(gavetaDasSugestoes(page)).toBeHidden();
}

// "Salvar" no editor do voo aberto: com avisos, o primeiro clique arma "Salvar mesmo assim", e o segundo salva. Devolve os
// avisos que o editor mostrou (vazio: salvo de primeira). Fora da escala aprovada, a pergunta antes de refazer fica para
// quem chamou (telas/escala.js, refazer)
export async function salvarNoEditor(page) {
  const salvar = page.locator('#voo-salvar');
  await salvar.click();
  const avisos = await avisosDoEditor(page).locator('li').allTextContents();
  if (await page.locator('#dlg-voo').isVisible() && (await salvar.textContent()) === 'Salvar mesmo assim') await salvar.click();
  return avisos;
}

// O aviso do conflito na gravação (outra pessoa gravou a mesma data antes): a tela fica só para consulta até recarregar
export const avisoDoConflito = page => page.locator('#aviso-sync');
export const textoDoConflito = page => page.locator('#aviso-sync-texto');

// Fecha a gaveta do Histórico (o botão dela)
export async function fecharHistorico(page) {
  await page.locator('#btn-fechar-historico').click();
  await expect(page.locator('#historico')).toBeHidden();
}
