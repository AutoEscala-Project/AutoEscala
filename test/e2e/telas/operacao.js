// O driver da operação do dia (os testes de fumaça, test/e2e/fumaca/): o que o operador faz na Escala durante o dia e lê
// dela, sem passar pelos donos das telas (a aprovação, as exportações e o editor ficam em telas/escala.js): os voos da
// Lista lidos como dados (o horário, o aluno, o recurso, o INVA, o status, a chave do voo), o status de um voo (o
// diálogo do Cancelado e do Atrasado), os campos do editor do voo e do "+ Agendar voo"
import { expect } from '@playwright/test';
import { abrirEscala } from './escala.js';
import { irPara, mostrarAvisos, abrirHistorico, entradasDoHistorico } from './casca.js';
import { linhasDoProcessamento } from './processamento.js';
import { campoDaAgenda, botaoDoFormulario, escolherPedido, acaoDoPedido } from './pedidos.js';

// Os voos da Lista (a vista Lista da Escala aberta), um por aluno: a turma de Ground repete o horário, a missão, o recurso e
// o INVA da primeira linha dela. { fKey, a, b, inicio, fim, aluno, missao, recurso, tipo, instrutor, status, detalhe,
// ea, eb, conflito, fixo, cancelado }. Os minutos a e b saem do texto da linha ("08:20–09:20"), o horário da escala; ea e eb,
// o intervalo efetivo: o do atraso (o detalhe "nova decolagem 10:40" do Atrasado, que fica no Em Voo e no Pousou), com a
// mesma duração; sem ele, a e b. A Escala abre na Lista antes, se preciso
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
      // A chave do voo: a do botão do INVA, a do "✕" (o aluno e a missão; a sessão é a 1) ou a do status (o voo que já
      // decolou não tem os dois: B1)
      const ins = tr.querySelector('[data-act="trocar-instrutor"]'), tirar = tr.querySelector('[data-act="rm-fly"]');
      const base = {
        aluno: texto(tr.querySelector('.c-aluno b')),
        status: status ? status.value : texto(tr.querySelector('.c-status')),
        fKey: ins ? ins.dataset.fkey : tirar ? `${tirar.dataset.id}_${tirar.dataset.mid}_1` : status ? status.dataset.fkey : null,
        cancelado: tr.classList.contains('st-Cancelado'),
        detalhe: texto(tr.querySelector('.st-detalhe'))
      };
      const efetivo = v => {
        const [, nova] = ['Atrasado', 'Em Voo', 'Pousou'].includes(v.status) && v.detalhe.match(/nova decolagem (\d\d:\d\d)/) || [];
        return nova ? { ea: minutos(nova), eb: minutos(nova) + (v.b - v.a) } : { ea: v.a, eb: v.b };
      };
      if (tr.classList.contains('membro') && grupo) {
        const v = { ...grupo, ...base };
        voos.push({ ...v, ...efetivo(v) });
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
      const v = { ...grupo, ...base };
      voos.push({ ...v, ...efetivo(v) });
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

// O aviso do alto da página: o conflito na gravação (outra pessoa gravou a mesma data antes: a tela fica só para consulta
// até recarregar), a gravação recusada ou esperando a conexão, a volta do Noturno da data seguinte que ficou de antes
export const avisoDoConflito = page => page.locator('#aviso-sync');
export const textoDoConflito = page => page.locator('#aviso-sync-texto');
// A faixa da gravação recusada pelo servidor (C13): a tela volta ao que está gravado
export const ALGO_DEU_ERRADO = 'Algo deu errado no servidor: a alteração não foi salva. Tente de novo mais tarde.';

// "↶ Reverter" da entrada do Histórico com o texto (a mais recente com ele): abre o Histórico e o fecha depois
export async function reverterNoHistorico(page, texto) {
  if (!await page.locator('#historico').isVisible()) await abrirHistorico(page);
  await entradasDoHistorico(page, texto).first().locator('[data-act="rev-log"]').click();
  await fecharHistorico(page);
}

// Fecha a gaveta do Histórico (o botão dela)
export async function fecharHistorico(page) {
  await page.locator('#btn-fechar-historico').click();
  await expect(page.locator('#historico')).toBeHidden();
}

// ———————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// As outras leituras da operação: o mapa da Escala, o Processamento e os avisos da data no trilho, como dados

// O mapa da Escala numa vista ('eq', Por recurso, ou 'ins', Por instrutor): uma linha por recurso (chave: a matrícula; a
// Sala Ground, SALA-GROUND) ou por INVA (chave: o id), com o rótulo, se está em manutenção, e as barras dos voos: { chave
// (a do voo: o fKey, ou a da turma), a, b, inicio, fim, t1, t2 (as duas linhas da barra), status (a classe: Pendente,
// Cancelado, Atrasado, EmVoo, Pousou…) }. A Escala fica na vista pedida (quem chama volta à Lista, se precisar)
export async function lerMapa(page, vista) {
  await abrirEscala(page, { vista });
  return page.locator('#out').evaluate(out => {
    const minutos = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    const texto = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
    return [...out.querySelectorAll('.tl-row')].map(row => ({
      chave: row.dataset.r ?? row.dataset.ins ?? null,
      rotulo: texto(row.querySelector('.tl-lbl span')),
      manutencao: row.classList.contains('tl-manutencao'),
      barras: [...row.querySelectorAll('.tl-bar')].map(barra => {
        const t1 = texto(barra.querySelector('.tl-bar-t1')), t2 = texto(barra.querySelector('.tl-bar-t2'));
        const [, de, ate] = t1.match(/(\d\d:\d\d)–(\d\d:\d\d)/) || [];
        const a = de ? minutos(de) : null;
        let b = ate ? minutos(ate) : null;
        if (b !== null && b < a) b += 1440;
        return { chave: barra.dataset.pop, a, b, inicio: de, fim: ate, t1, t2, status: ((barra.className.match(/\btl-st-(\S+)/) || [])[1]) || '' };
      })
    }));
  });
}

// O Processamento como dados (a tela abre antes): uma linha por pedido da data e por voo sem pedido, { chave (o fKey do
// voo, ou "p:<id>" do pedido sem voo), nome, situacao (a terceira linha: "Na escala 08:20–09:20 · PP-LJV · Instrutor 01",
// "Em espera às 08:20 · 1º", "Não coube na escala: …", "Aguardando aprovação", "Cancelado por …"), apagado }
export async function lerProcessamento(page) {
  await irPara(page, 'proc');
  await expect(linhasDoProcessamento(page).first()).toBeAttached();
  return linhasDoProcessamento(page).evaluateAll(lis => lis.map(li => ({
    chave: li.dataset.proc,
    nome: (li.querySelector('.lista-titulo') || {}).textContent || '',
    situacao: ((li.querySelector('.lista-l3') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    apagado: li.classList.contains('apagado')
  })));
}

// Os avisos da data no trilho como dados (também com o trilho recolhido): { grupo (os da escala: 'erros', 'conflitos',
// 'avisos'…; os outros, ''), gravidade, texto (o nome e o porquê), reparo (o fKey do "Sugestões" do item, ou null) }
export const lerAvisos = page => page.locator('#avisos-da-data > li').evaluateAll(lis => lis.map(li => ({
  grupo: li.dataset.grupo || '',
  gravidade: li.dataset.gravidade || '',
  texto: ((li.querySelector('.aviso-corpo') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
  reparo: (li.querySelector('[data-reparo]') || { dataset: {} }).dataset.reparo || null
})));

// As Sugestões do conflito de um voo (pelo fKey), pelo "Sugestões" do item dele nos avisos da data; as opções da gaveta
// (o texto de cada uma); aplicar a que tem o texto dado (a que pede a confirmação: o primeiro clique arma, o segundo aplica)
export async function abrirSugestoesDoConflito(page, fKey) {
  await mostrarAvisos(page);
  await page.locator(`#avisos-da-data [data-reparo="${fKey}"]`).click();
  await expect(gavetaDasSugestoes(page)).toBeVisible();
}
export const opcoesDasSugestoes = page => gavetaDasSugestoes(page).locator('.opcoes-reparo li');
export async function aplicarSugestao(page, texto) {
  const opcao = opcoesDasSugestoes(page).filter({ hasText: texto }).first();
  const botao = opcao.getByRole('button', { name: /^(Aplicar|Aplicar mesmo assim|Confirmei com o aluno)$/ });
  await botao.click();
  if (await gavetaDasSugestoes(page).isVisible() && await botao.isVisible()) await botao.click();
  await expect(gavetaDasSugestoes(page)).toBeHidden();
}
// "Cancelar o voo" nas Sugestões: o diálogo do status, já com o motivo do conflito marcado; motivo: outro, para marcar
export async function cancelarPelasSugestoes(page, { motivo = null } = {}) {
  await opcoesDasSugestoes(page).last().getByRole('button', { name: 'Cancelar o voo' }).click();
  await expect(gavetaDasSugestoes(page)).toBeHidden();
  const dialogo = dialogoDoStatus(page);
  await expect(dialogo).toBeVisible();
  if (motivo) await dialogo.getByLabel(motivo, { exact: true }).check();
  const marcado = await dialogo.locator('input[name="motivo"]:checked').evaluate(r => r.value);
  await dialogo.getByRole('button', { name: 'Confirmar' }).click();
  await expect(dialogo).toBeHidden();
  return marcado;
}

// O prazo da data escolhida no formulário dos pedidos ("Pedidos para … até … às 13:00", "Prazo encerrado para …") e as
// datas que o campo "Data do pedido" oferece (as ISO)
export const prazoDaAgenda = page => page.locator('#agenda-prazo');
export const datasDoFormulario = page => campoDaAgenda(page, 'data').locator('option').evaluateAll(os => os.map(o => o.value));

// "Registrar de novo…" do pedido escolhido em outra data: o formulário vem preenchido com o pedido; a data muda, o "Por"
// é o dado, e botao registra ('aprovar': "Registrar e aprovar"; 'sem-aprovar'; 'excecao')
export async function registrarDeNovo(page, pedidoId, data, { por = 'Coordenação', botao = 'aprovar' } = {}) {
  await escolherPedido(page, pedidoId);
  await acaoDoPedido(page, 'repetir').click();
  await expect(campoDaAgenda(page, 'aluno')).toBeFocused();
  const horario = await campoDaAgenda(page, 'horario').inputValue();
  await campoDaAgenda(page, 'data').selectOption(data);
  if (await campoDaAgenda(page, 'horario').inputValue() !== horario) await campoDaAgenda(page, 'horario').selectOption(horario);
  await campoDaAgenda(page, 'por').fill(por);
  await botaoDoFormulario(page, botao).click();
}

// Os controles de edição à vista na página (quem só consulta não tem nenhum): os .edit-only que aparecem e os status dos
// voos que se podem mudar; { visiveis: os textos ou rótulos deles, status: quantos }
export async function controlesDeEdicao(page) {
  const visiveis = await page.locator('.edit-only:visible').evaluateAll(els => els.map(el => (el.getAttribute('aria-label') || el.textContent || el.id || el.className).replace(/\s+/g, ' ').trim()));
  const status = await page.locator('#out .st-sel:enabled').count();
  return { visiveis, status };
}
