// O driver dos pedidos (dono: D2): a tela Pedidos, a lista dos pedidos da data aberta por estado (o componente de lista e
// detalhe, ul#age), o detalhe de um pedido (#det-age) e o formulário do pedido novo, onde a secretaria e o operador
// registram e editam (no modo local e no compartilhado). Não há aprovação (Pedro, 30/11): todo pedido vai para a escala

import { MIS } from '../../../js/config.js';

// Um campo do formulário ('data', 'aluno', 'missao', 'missao-motivo', 'recurso', 'recurso-motivo', 'horario',
// 'horario-motivo', 'horario2', 'horario2-motivo', 'horas', 'por', 'obs', 'excecao', 'esperar', 'cancelar-edicao', 'erro':
// #ag-aluno…)
export const campoDaAgenda = (page, campo) => page.locator(`#ag-${campo}`);
// O botão principal do formulário: "Registrar pedido" ("Salvar alterações", na edição)
export const enviarDaAgenda = page => page.locator('#form-agenda [type="submit"]');
// A missão do curso no campo "Fase / missão", pelo código ("NAV-150NM")
export const missaoDoCursoNaAgenda = (page, codigo) => campoDaAgenda(page, 'missao').locator(`option[data-codigo="${codigo}"]`);
export async function escolherMissaoDoCurso(page, codigo) {
  await campoDaAgenda(page, 'missao').selectOption(await missaoDoCursoNaAgenda(page, codigo).getAttribute('value'));
}

// Os botões do formulário: 'registrar' (o envio: "Registrar pedido", ou "Salvar alterações" na edição), 'excecao'
// ("Exceção da Coordenação"), 'esperar' ("Sem confirmar o 7º", o 7º voo local armado) e 'cancelar-edicao' ("Cancelar
// edição")
const BOTOES_DO_FORMULARIO = { registrar: '#form-agenda [type="submit"]', excecao: '#ag-excecao', esperar: '#ag-esperar', 'cancelar-edicao': '#ag-cancelar-edicao' };
export const botaoDoFormulario = (page, botao) => page.locator(BOTOES_DO_FORMULARIO[botao]);

// Registra um pedido: o aluno, depois a missão (codigo: a missão do curso do aluno; senão, o tipo de missão), que decide os
// recursos (recurso null: o da missão do curso, ou o padrão do tipo), o recurso decide os horários, e o pedido é sempre num
// horário específico (horario2: a 2ª preferência, outro horário específico), com a duração (horas null: a da missão).
// botao: o que registra (BOTOES_DO_FORMULARIO; o envio, por padrão)
export async function registrarPedido(page, { aluno = 'Aluno 1000', missao = 'Voo Local', codigo = null, recurso = null, horario = '06:30', horario2 = null, horas = null, por = 'Maria', obs = '', botao = 'registrar' } = {}) {
  await campoDaAgenda(page, 'aluno').selectOption({ label: aluno });
  if (codigo) await escolherMissaoDoCurso(page, codigo);
  else await campoDaAgenda(page, 'missao').selectOption(missao);
  if (!codigo || recurso) await campoDaAgenda(page, 'recurso').selectOption(recurso || MIS[missao].defEq);
  await campoDaAgenda(page, 'horario').selectOption(horario);
  if (horario2) await campoDaAgenda(page, 'horario2').selectOption(horario2);
  if (horas !== null) await campoDaAgenda(page, 'horas').fill(String(horas));
  await campoDaAgenda(page, 'por').fill(por);
  await campoDaAgenda(page, 'obs').fill(obs);
  await botaoDoFormulario(page, botao).click();
}

// A lista: as linhas dos pedidos (na ordem dos grupos: pedidos, cancelados), a de um pedido (pelo id, ou pelo texto dela),
// o cabeçalho de um grupo ('pedidos', 'cancelados') e a busca
export const linhasDosPedidos = page => page.locator('#age > li.lista-linha');
export const linhaDaLista = (page, pedido) => (typeof pedido === 'number'
  ? page.locator(`#age > li.lista-linha:has(#lin-age-${pedido})`)
  : linhasDosPedidos(page).filter({ hasText: pedido }));
export const grupoDosPedidos = (page, grupo) => page.locator(`#grp-age-${grupo}`);
export const buscaDosPedidos = page => page.locator('[data-flt="age"]');
// Escolhe um pedido na lista: o detalhe dele aparece
export async function escolherPedido(page, pedido) {
  await linhaDaLista(page, pedido).locator('.lista-botao').click();
}
// O detalhe do pedido escolhido, uma linha dele ("Recurso", "1ª preferência", "Editado por"…) e as ações: 'editar'
// ("Editar pedido"), 'cancelar', 'repetir' ("Registrar de novo…")
export const detalheDoPedido = page => page.locator('#det-age .det');
export const campoDoDetalhe = (page, rotulo) => page.locator('#det-age .det-campo').filter({ has: page.locator('.det-rotulo', { hasText: new RegExp(`^${rotulo}$`) }) }).locator('.det-valor');
export const acaoDoPedido = (page, acao) => page.locator(`#det-age-${acao}`);
// Os botões da barra e dos avisos: 'novo' ("+ Novo pedido"), 'importar', 'atualizar-data'
export const botaoDosPedidos = (page, botao) => page.locator(`#agenda-${botao}`);
// Os avisos da lista (a escala que mudou em outro computador, a leitura que falhou) e a linha de estado do formulário
export const avisoDosPedidos = page => page.locator('#agenda-aviso');
export const estadoDoFormulario = page => page.locator('#agenda-status');
// O título do formulário ("Novo pedido para qua 11/11", "Editar o pedido de Aluno 1000 (qua 11/11)")
export const tituloDoFormulario = page => page.locator('#agenda-titulo');
// A tarefa de um cartão da linha do dia ('registrados', 'fora-da-escala' no de Pedidos)
export const tarefaDaLinha = (page, id) => page.locator(`#linha .tarefa[data-tarefa="${id}"]`);

// Edita um pedido (pelo id, ou pelo texto da linha) pelo caminho do app: escolhe-o na lista, "Editar pedido" no detalhe
// leva-o ao formulário (a data e o aluno fixos), muda o que veio (missao, recurso, horario, horario2, horas, obs; por:
// quem edita, o campo "Registrado por") e salva com "Salvar alterações" (salvar: false, só preenche)
export async function editarPedido(page, pedido, { missao = null, recurso = null, horario = null, horario2 = null, horas = null, obs = null, por = null, salvar = true } = {}) {
  await escolherPedido(page, pedido);
  await acaoDoPedido(page, 'editar').click();
  if (missao) await campoDaAgenda(page, 'missao').selectOption(missao);
  if (recurso) await campoDaAgenda(page, 'recurso').selectOption(recurso);
  if (horario) await campoDaAgenda(page, 'horario').selectOption(horario);
  if (horario2) await campoDaAgenda(page, 'horario2').selectOption(horario2);
  if (horas !== null) await campoDaAgenda(page, 'horas').fill(String(horas));
  if (obs !== null) await campoDaAgenda(page, 'obs').fill(obs);
  if (por !== null) await campoDaAgenda(page, 'por').fill(por);
  if (salvar) await enviarDaAgenda(page).click();
}
