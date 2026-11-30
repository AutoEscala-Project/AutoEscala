// Pedidos: a lista e o detalhe (o componente de lista e detalhe, com os modelos de js/views/agenda.js), registrar (cada
// pedido para a data dele, "Data do pedido"; "Registrar pedido", a Exceção da Coordenação e, no 7º voo local, "Registrar
// mesmo assim" e "Sem confirmar o 7º"), editar ("Editar pedido": o mesmo formulário, "Salvar alterações"), cancelar e
// "Registrar de novo…". Não há aprovação (Pedro, 30/11): todo pedido vai para a escala. Depois de cada ação, a conciliação
// dos pedidos dela com a escala da data aberta (G2, depoisDeMudarPedidos: o novo entra, o editado muda, o cancelado sai),
// na hora, só com as cinco condições (motivoSemEntrada); senão, "Atualizar a escala", no Processamento, a faz. A vigia dos pedidos (D3,
// js/solicitacoes-da-data.js) fica ligada desde a abertura, com o aviso das novidades
import { vagaDeVooLocal, HORARIOS_FIXOS, pedidoVoaNoDia, resultadoIncerto, mesmoPedido, chaveDoEnvio, recusaDaChave } from '../agenda.js';
import { DURACAO_MAXIMA_H, LIMITE_DE_VOOS_LOCAIS } from '../config.js';
import { carregarData } from '../actions.js';
import { $, showToast, anunciar } from '../dom.js';
import { duracaoDigitada, ERRO_DA_DURACAO } from '../rules.js';
import { novoId } from '../programa.js';
import { S, DATA, isGestor } from '../state.js';
import { ApiClient } from '../storage.js';
import { confirmado } from './confirmacao.js';
import { aoAcionar } from './registro.js';
import { depoisDeMudarPedidos } from '../conciliacao.js';
import { situacaoEmPedidos } from '../views/processamento.js';
import {
  abrirAgenda, rAgenda, podeEditarAgenda, lembrarRegistradoPor, lembradoRegistradoPor, descreverPedido, missaoDoPedido, pedidoDaLista, dataCurta, dataDoFormulario,
  escolherDataDoPedido, pedidosDoFormulario, lerPedidosDaAgenda, marcarInvalidos, focarNoPrimeiroInvalido, apagarErroDaAgenda, desarmarConfirmacaoDaAgenda,
  nomearRegistrar, botaoArmado, missaoEscolhida, rHorariosDoPedido, atualizarRecursoEHorario, esvaziarPedidoRegistrado, escolherNaAgenda, escolherMissaoNaAgenda, emLista,
  modeloDosPedidos, detalheDoPedido, marcarRecente, mudouADataDaLista, preencherComOPedido, avisarDasNovidades, porQueOVooDoPedidoFica, comoOVooFica,
  pedidoJaDecolou, pedidoEmEdicao, comecarEdicao, terminarEdicao
} from '../views/agenda.js';
import { MOTIVO_DO_PEDIDO_QUE_DECOLOU } from '../processamento.js';
import { lerSolicitacoesDaData, vigiarSolicitacoesDaData } from '../solicitacoes-da-data.js';
import { lerContagemDosDias } from '../views/trilho.js';
import { registrarDesenho } from '../redesenho.js';
import { criarMestreDetalhe } from '../views/mestre-detalhe.js';
import { registrarTela } from '../views/telas.js';

// A lista e o detalhe. Com nada escolhido, o detalhe mostra o formulário do pedido novo (o bloco fixo #agenda-novo-pedido);
// para quem só consulta, o vazio do componente que fica nele (index.html, o mesmo de js/detalhe.js)
const tela = criarMestreDetalhe({
  id: 'age',
  rotulo: 'Pedidos',
  nomes: ['pedido', 'pedidos'],
  semItens: 'Nenhum pedido para esta data.',
  vazio: { elemento: 'agenda-novo-pedido' },
  modelo: modeloDosPedidos,
  detalhe: detalheDoPedido,
  edita: () => !isGestor()
});

// O desenho de Pedidos (js/redesenho.js), pelo papel: a barra, os avisos, o formulário e a lista. Ele não faz nada até
// Pedidos ser aberta. Outra data aberta: o pedido escolhido era da de antes. O foco que estava no detalhe e se perdeu (o
// botão que saiu: o pedido que a vigia trouxe cancelado em outro computador) fica no detalhe, como depois de
// uma ação daqui
function desenharPedidos(momento) {
  const a = document.activeElement;
  const noDetalhe = a instanceof Element && Boolean(a.closest('#det-age'));
  rAgenda();
  if (mudouADataDaLista() && tela.selecionado() !== null) tela.escolher(null, { origem: 'endereco' });
  tela.desenhar(momento);
  if (noDetalhe) focarDepoisDaAcao('detalhe');
}
registrarDesenho('pedidos', desenharPedidos, { em: ['dados', 'releitura', 'perfil', 'pedidos'], ordem: 95, comMomento: true });
// Cada alteração refaz a escala: os horários do cadastro podem ter mudado com Pedidos aberta; onde cada pedido está na
// escala também
registrarDesenho('horarios-do-pedido', () => { rHorariosDoPedido(); rAgenda(); tela.desenhar(); }, { em: ['escala'], ordem: 96 });
// Aberta, Pedidos lê de novo os pedidos da data aberta, os da data do pedido e os de cada dia do calendário. O endereço
// (#/age/<id>) escolhe o pedido
registrarTela('age', {
  aoMostrar: (item, opcoes) => {
    abrirAgenda();
    lerSolicitacoesDaData();
    lerContagemDosDias();
    rAgenda();
    const feito = tela.aoMostrar(item, opcoes);
    // A lista de volta, com nada escolhido: o pedido registrado com ela escondida (o celular) fica à vista, com o foco
    const linha = feito.item === null || feito.item === undefined ? aVistaNaVoltaDaLista() : null;
    return linha ? { ...feito, lugar: linha, focou: true } : feito;
  }
});
// A vigia: a cada minuto com a página à vista, na volta à página e da conexão, e quando outra aba deste navegador muda a
// agenda, os pedidos da data aberta são lidos de novo (só depois da primeira leitura deles: a abertura do app, o login)
vigiarSolicitacoesDaData(avisarDasNovidades);

// ——— A escala depois das ações ———

// O motivo, para o aviso, de a escala não ter mudado na hora (G2: "Atualizar a escala", no Processamento, faz a conciliação)
const MOTIVOS = {
  'outra-data': 'Outra data foi aberta enquanto isso: na data dele, “Atualizar a escala”, no Processamento, atualiza a escala.',
  'nao-lida': 'A escala desta data ainda não abriu: “Atualizar a escala”, no Processamento, atualiza a escala.',
  'nao-gravada': 'A escala desta data ainda não foi gravada: “Atualizar a escala”, no Processamento, a começa.',
  dados: 'Os resultados ou os programas dos cursos não foram lidos: “Atualizar a escala”, no Processamento, atualiza a escala depois de lidos.',
  mudou: 'A escala desta data mudou em outro computador: “Atualizar” e depois “Atualizar a escala”, no Processamento.',
  conexao: 'Não foi possível conferir a escala desta data: “Atualizar a escala”, no Processamento, atualiza a escala.',
  perfil: 'Um Operador atualiza a escala (no Processamento).'
};

const voaNoDia = id => pedidoVoaNoDia(S, id);
// Onde o pedido ficou, para o aviso ("na escala 10:10", "em espera às 08:20 · 1º"): a situação de Pedidos, em minúscula
const ondeFicou = id => situacaoEmPedidos(id).replace(/^./, c => c.toLowerCase());
// A escala depois de registrar ou editar (ids, na data aberta): a conciliação deles (depoisDeMudarPedidos). Responde { entrou, notas }
// (entrou: algum deles voa no dia) ou { motivo }
async function aEscalaDepois(ids, data) {
  const r = await depoisDeMudarPedidos({ ids, data });
  if (r.motivo) return { motivo: r.motivo };
  return ids.some(voaNoDia) ? { entrou: true, notas: r.notas } : { entrou: false, notas: r.notas };
}

// ——— Registrar ———

// Registrar um pedido, ou salvar a edição (o botão: 'registrar', o envio; 'excecao', fora do prazo; 'esperar', o 7º voo
// local armado, sem a confirmação). Um de cada vez: o segundo clique (ou Enter), enquanto o primeiro espera a leitura ou a
// gravação, registraria o mesmo pedido de novo
async function registrarPedido(botao, qual) {
  const form = $('#form-agenda');
  if (!podeEditarAgenda() || form.hasAttribute('aria-busy')) return;
  const nome = botao.textContent;
  form.setAttribute('aria-busy', 'true');
  botao.textContent = pedidoEmEdicao() !== null ? 'Salvando…' : 'Registrando…';
  let depois;
  try {
    depois = await conferirERegistrar(qual);
  } finally {
    form.removeAttribute('aria-busy');
    botao.textContent = nome;
    nomearRegistrar();
  }
  // O botão que saiu com o registro ("Sem confirmar o 7º", desarmado): o foco fica no formulário, no envio
  if (botao.hidden && [botao, document.body, null].includes(document.activeElement)) $('#form-agenda [type="submit"]').focus();
  await depois?.();
}

// O envio sem o registro confirmado: a assinatura do pedido e a chave dele (chaveDoEnvio). Registrado, ou recusado porque o
// pedido da chave mudou, o clique seguinte é outro envio
let envio = null;

// Confere o pedido do formulário e o registra (ou salva a edição: editarPedido). Registrado, devolve o que falta fazer:
// ler os pedidos de novo, a entrada na escala (a data aberta) e o aviso
async function conferirERegistrar(qual) {
  const espera = qual === 'esperar';
  // O pedido em edição (o mesmo id: o lugar dele na fila fica); o que saiu da lista enquanto isso não é salvo
  const editado = pedidoEmEdicao() !== null ? pedidoDaLista(pedidoEmEdicao()) || null : null;
  // Sem a confirmação do 7º: o botão que a confirmação armou registra
  const base = espera ? botaoArmado() : qual;
  const excecao = base === 'excecao';
  apagarErroDaAgenda();
  const aluno = S.stu.find(s => s.id === +$('#ag-aluno').value);
  const por = $('#ag-por').value.trim();
  // A lista dos horários como está agora no cadastro: o horário que saiu dela não é registrado
  const horarioNaTela = $('#ag-horario').value;
  atualizarRecursoEHorario();
  const { tipo: missao, doCurso } = missaoEscolhida(), recurso = $('#ag-recurso').value, horario = $('#ag-horario').value, horario2 = $('#ag-horario2').value || null;
  // A missão espera o aluno, o recurso espera a missão, e o horário, os três: só falta o que já pode ser escolhido
  const faltam = [
    !aluno && ['#ag-aluno', 'o aluno'], aluno && !missao && ['#ag-missao', 'a missão'], missao && !recurso && ['#ag-recurso', 'o recurso'],
    aluno && missao && recurso && !horario && ['#ag-horario', 'o horário']
  ].filter(Boolean);
  const recusar = (texto, ...campos) => { $('#ag-erro').textContent = texto; marcarInvalidos(...campos); focarNoPrimeiroInvalido(); return null; };
  if (faltam.length || !por) {
    return recusar([
      faltam.length ? `Escolha ${emLista(faltam.map(([, nome]) => nome))}.` : '', por ? '' : 'Informe quem anotou o pedido (“Registrado por”).'
    ].filter(Boolean).join(' '), ...faltam.map(([campo]) => campo), ...(por ? [] : ['#ag-por']));
  }
  if (horario !== horarioNaTela) return recusar('Os horários deste recurso mudaram no cadastro: confira o horário e registre de novo.', '#ag-horario');
  // A duração: de 0,1 h a 5 h, em décimos (o Ground tem 01h30)
  const horas = duracaoDigitada($('#ag-horas').value);
  if (horas === null) return recusar(ERRO_DA_DURACAO, '#ag-horas');
  if (pedidoEmEdicao() !== null && (!editado || editado.cancelada_em)) { terminarEdicao(); return recusar('Este pedido foi cancelado em outro computador: nada foi salvo.'); }
  const dia = dataDoFormulario(), chave = chaveDaConfirmacao(base);
  const pedido = { data: dia, horario, missao, recurso };
  const observacao = $('#ag-obs').value;
  // As causas que pedem a confirmação (sem os pedidos da data lidos, as duas conferências não são feitas, e quem diz do 7º
  // voo local é o servidor): o 7º voo local no horário (o próximo com vaga) e o voo já marcado do aluno na data (pode ser
  // um reagendamento feito por outra pessoa). A confirmação armada para este pedido vale para as causas que ela mostrou;
  // uma que ela não mostrou pede de novo. A lista de espera responde pelo 7º voo local
  // O pedido que a chave deste envio já registrou (a resposta se perdeu, e a lista já o mostra) não é mais um voo nem ocupa a
  // vaga dele mesmo: a nova tentativa vai com a chave, e o servidor devolve o que registrou
  // Na edição, o pedido não conta para ele mesmo: nem como outro voo do aluno, nem no limite de voos locais; a confirmação
  // do 7º que ele já tem fica quando o horário e a missão são os mesmos (a regra do servidor, editar_solicitacao)
  if (!editado) envio = chaveDoEnvio(envio, { ...pedido, aluno: aluno.id, missaoDoCurso: doCurso ? doCurso.id : null, horario2, horas, observacao, registrado_por: por, conta: ApiClient.autorAtual || null }, novoId);
  const chaveDoRegistro = editado ? null : envio.chave;
  const pedidos = (await pedidosDoFormulario(dia) || []).filter(p => (editado ? p.id !== editado.id : p.chave_do_registro !== chaveDoRegistro));
  const mantemOSetimo = Boolean(editado && editado.limite_confirmado_em) && editado.horario === horario && editado.missao === missao;
  const vaga = mantemOSetimo ? { ok: true } : vagaDeVooLocal(pedidos, pedido, S.horarios);
  const marcados = editado ? [] : pedidos.filter(p => p.aluno === aluno.id && p.data === dia && !p.cancelada_em);
  // O mesmo pedido já na data (o aluno, a missão, o recurso e as preferências, D5): o aviso diz que é igual
  const igual = { ...pedido, aluno: aluno.id, horario2, missaoDoCurso: doCurso ? doCurso.id : null, registrado_por: por };
  const iguais = marcados.filter(p => mesmoPedido(p, igual));
  const causas = [...(marcados.length ? ['marcado'] : []), ...(vaga.ok ? [] : ['locais'])];
  const confirmadas = $('#form-agenda').dataset.confirmado === chave ? causasConfirmadas : [];
  const contexto = { aluno, dia, marcados, iguais, pedido, locais: vaga.locais, proximo: vaga.proximo };
  if (espera && !confirmadas.includes('locais')) return null;
  if (causas.some(c => !confirmadas.includes(c))) return armarConfirmacao(chave, causas, contexto);
  const confirmarLimite = !espera && confirmadas.includes('locais');
  if (editado) {
    return editarPedido(editado, { ...pedido, missaoDoCurso: doCurso ? doCurso.id : null, horario2, horas, observacao, por, excecao, confirmarLimite, espera }, {
      recusar, armar: () => armarConfirmacao(chave, [...new Set([...confirmadas, 'locais'])], { ...contexto, locais: Math.max(LIMITE_DE_VOOS_LOCAIS, vaga.locais || 0) }),
      aluno
    });
  }
  // A aprovação saiu (Pedro, 30/11): o pedido vai sem ela, e o servidor não a pede (as colunas ficam, sem uso)
  const aprovar = false;
  let id, semResposta = false;
  const recusarRepetido = () => {
    envio = null;
    lerPedidosDaAgenda(dia);
    return recusar('Este pedido já foi registrado e mudou depois (ou foi cancelado): confira a lista de pedidos antes de registrar de novo.');
  };
  try {
    id = await ApiClient.registrarSolicitacao({
      ...pedido, aluno: aluno.id, aluno_nome: aluno.nm, janela: 'horario', horas, observacao, registrado_por: por, excecao,
      missaoDoCurso: doCurso ? doCurso.id : null, confirmarLimite, horario2, aprovar, esperar: espera,
      chave: chaveDoRegistro
    });
  } catch (err) {
    // Outra pessoa registrou o 6º local no mesmo horário enquanto isso (ou os pedidos da data não foram lidos): o servidor
    // recusou, e o formulário pede a confirmação dele, com as causas já mostradas (quantos já há: os 6 que o servidor contou),
    // com os dois botões
    if (err.code === 'PT422') {
      const cheio = [...pedidos, ...Array.from({ length: LIMITE_DE_VOOS_LOCAIS }, () => ({ ...pedido, janela: 'horario', cancelada_em: null }))];
      return armarConfirmacao(chave, [...new Set([...confirmadas, 'locais'])],
        { ...contexto, locais: Math.max(LIMITE_DE_VOOS_LOCAIS, vaga.locais || 0), proximo: vagaDeVooLocal(cheio, pedido, S.horarios).proximo });
    }
    if (err.code === 'PT409' && err.campo === 'chave') return recusarRepetido();
    if (!resultadoIncerto(err)) return recusar(...recusaDoServidor(err, missao));
    // Sem resposta (D5): o servidor pode ter gravado o pedido. Os pedidos da data, lidos de novo: o da chave deste envio é o
    // registrado. Sem ele, o registro não chegou (ou ainda vai chegar): a nova tentativa leva a mesma chave, e nunca há dois.
    // A leitura que também falha não diz, nem a do registro que foi sem a chave (o banco ainda sem ela): o aviso pede para
    // conferir a lista, lida de novo, antes de registrar de novo
    const semSaber = () => {
      lerPedidosDaAgenda(dia);
      return recusar('Sem resposta do servidor: não se sabe se o pedido foi registrado. Verifique a conexão e confira a lista de pedidos antes de registrar de novo.');
    };
    if (err.semChave) return semSaber();
    let achado;
    try {
      achado = (await ApiClient.agenda(dia, dia)).find(p => p.chave_do_registro === chaveDoRegistro);
    } catch {
      return semSaber();
    }
    if (!achado) {
      lerPedidosDaAgenda(dia);
      return recusar(...recusaDoServidor(err, missao));
    }
    if (recusaDaChave(achado, { ...igual, horas, observacao, aprovar })) return recusarRepetido();
    id = achado.id;
    semResposta = true;
  }
  const locais = Math.max(LIMITE_DE_VOOS_LOCAIS, vaga.locais || 0);
  const registrado = { id, dia, aluno, descricao: `${missaoDoPedido({ missao, recurso, missao_do_curso: doCurso ? doCurso.id : null })} às ${horario}`, excecao, espera, locais, horario, semResposta };
  envio = null;
  lembrarRegistradoPor(por);
  desarmarConfirmacaoDaAgenda();
  esvaziarPedidoRegistrado();
  return () => depoisDeRegistrar(registrado);
}

// Depois do registro: os pedidos são lidos de novo (os da data dele e os de cada dia do calendário); o da data aberta entra
// na escala (as cinco condições); e o aviso, a linha de estado do formulário e a linha do pedido à vista (N6)
async function depoisDeRegistrar({ id, dia, aluno, descricao, excecao, espera, locais, horario, semResposta = false }) {
  if (dia === DATA) marcarRecente(id);
  await Promise.all([lerPedidosDaAgenda(dia, [id]), lerContagemDosDias()]);
  const entrada = dia === DATA ? await aEscalaDepois([id], dia) : null;
  // A lista é a da data aberta: o pedido de outra data diz para qual ele foi
  const para = dia === DATA ? '' : ` para ${dataCurta(dia)}`;
  const base = excecao ? `Pedido registrado${para} pela Exceção da Coordenação` : `Pedido registrado${para}`;
  // Sem a confirmação do 7º local: o motor põe o voo em outro horário (ou na lista de espera, o aluno preso a esse horário)
  const semOSetimo = espera ? ` Sem a confirmação do ${LIMITE_DE_VOOS_LOCAIS + 1}º local às ${horario} (já há ${locais}): a escala o põe em outro horário.` : '';
  const ondeEsta = entrada && !entrada.motivo ? ondeFicou(id) || 'fora da escala' : '';
  const aviso = !entrada ? `${base}.${semOSetimo}` : !entrada.motivo ? `${base}: ${aluno.nm} ${ondeEsta}${entrada.notas}.${semOSetimo}` : `${base}.${semOSetimo} ${MOTIVOS[entrada.motivo] || ''}`.trim();
  showToast(semResposta ? `${aviso} A resposta do servidor não chegou, mas o pedido foi registrado (conferido na lista de pedidos).` : aviso, 'ok');
  $('#agenda-status').textContent = `Último pedido: ${aluno.nm} · ${descricao}${para}${ondeEsta ? ` · ${ondeEsta}` : ''}.`;
  if (dia === DATA) trazerAVista(id);
}

// Salva a edição do pedido (editar_solicitacao: o mesmo id, o lugar na fila fica). Salvo, devolve o que falta fazer: ler
// os pedidos de novo, a escala da data aberta (o voo muda: a conciliação dele) e o aviso. A recusa diz por quê; o 7º voo
// local que outra pessoa encheu enquanto isso arma a confirmação; sem resposta, os pedidos são lidos de novo e o aviso
// pede para conferir (a edição não tem chave: salvar de novo não cria outro pedido)
async function editarPedido(editado, dados, { recusar, armar, aluno }) {
  const { horario, missao, recurso, missaoDoCurso, horario2, horas, observacao, por, excecao, confirmarLimite, espera } = dados;
  try {
    await ApiClient.editarSolicitacao({ id: editado.id, missao, horario, horas, editadoPor: por, observacao, excecao, recurso, missaoDoCurso, confirmarLimite, horario2, esperar: espera });
  } catch (err) {
    if (err.code === 'PT422') return armar();
    if (err.code === 'P0002') { lerPedidosDaAgenda(editado.data); terminarEdicao(); return recusar('Este pedido foi cancelado em outro computador: nada foi salvo.'); }
    if (resultadoIncerto(err)) { lerPedidosDaAgenda(editado.data); return recusar('Sem resposta do servidor: não se sabe se a edição foi salva. Confira o pedido na lista antes de salvar de novo.'); }
    return recusar(...recusaDoServidor(err, missao, { editar: true }));
  }
  lembrarRegistradoPor(por);
  desarmarConfirmacaoDaAgenda();
  terminarEdicao();
  esvaziarPedidoRegistrado();
  const descricao = `${missaoDoPedido({ missao, recurso, missao_do_curso: missaoDoCurso })} às ${horario}`;
  return async () => {
    const dia = editado.data;
    if (dia === DATA) marcarRecente(editado.id);
    await Promise.all([lerPedidosDaAgenda(dia, [editado.id]), lerContagemDosDias()]);
    const entrada = dia === DATA ? await aEscalaDepois([editado.id], dia) : null;
    const ondeEsta = entrada && !entrada.motivo ? ondeFicou(editado.id) || 'fora da escala' : '';
    const aviso = !entrada ? 'Pedido editado.' : !entrada.motivo ? `Pedido editado: ${aluno.nm} ${ondeEsta}${entrada.notas}.` : `Pedido editado. ${MOTIVOS[entrada.motivo] || ''}`.trim();
    showToast(aviso, 'ok');
    $('#agenda-status').textContent = `Último pedido editado: ${aluno.nm} · ${descricao}${ondeEsta ? ` · ${ondeEsta}` : ''}.`;
    if (dia === DATA) trazerAVista(editado.id);
  };
}

// A linha do pedido que acabou de entrar na lista, à vista (sem tirar o foco do formulário). Numa vista só (o celular), o
// formulário está no lugar da lista: a linha fica à vista, com o foco, quando a lista volta (aoMostrar)
let aVistaNaVolta = null;
const linhaDoPedido = id => document.getElementById(`lin-age-${id}`);
function trazerAVista(id) {
  const linha = linhaDoPedido(id);
  aVistaNaVolta = null;
  if (linha && linha.getClientRects().length) linha.scrollIntoView({ block: 'nearest' });
  else aVistaNaVolta = id;
}
function aVistaNaVoltaDaLista() {
  const id = aVistaNaVolta;
  const linha = id !== null && linhaDoPedido(id);
  if (!linha || !linha.getClientRects().length) return null;
  aVistaNaVolta = null;
  const li = linha.closest('li') || linha;
  const botao = li.querySelector('.lista-botao');
  if (botao) botao.focus({ preventScroll: true });
  // Depois da rolagem que a volta restaura (a da entrada do histórico, js/views/telas.js) e do redesenho da lista, que pode
  // trocar a linha por outra igual
  requestAnimationFrame(() => { const agora = linhaDoPedido(id); if (agora) (agora.closest('li') || agora).scrollIntoView({ block: 'nearest' }); });
  return li;
}

// O texto e o campo da recusa do servidor (o código e a dica dele); editar: a recusa de "Salvar alterações"
function recusaDoServidor(err, missao, { editar = false } = {}) {
  const fixo = HORARIOS_FIXOS[missao];
  if (err.code === '22023' && err.campo === 'recurso') return ['O servidor não aceitou este recurso para a missão: escolha o recurso de novo.', '#ag-recurso'];
  if (err.code === '22023' && err.campo === 'horario' && fixo) return [`${missao} sai sempre às ${fixo}: escolha o horário de novo.`, '#ag-horario'];
  if (err.code === '22023' && err.campo === 'horario2') return ['A 2ª preferência é outro horário, diferente da 1ª (o Noturno e o Voo Solo têm um só): escolha de novo.', '#ag-horario2'];
  if (err.code === '22023' && err.campo === 'missao') {
    return ['Esta missão do curso saiu do programa ou mudou de tipo em Cursos: escolha a missão de novo.', '#ag-missao'];
  }
  if (err.code === 'PT403' && err.campo === 'domingo') return ['O aeroclube não opera aos domingos: escolha outra data.', '#ag-data'];
  if (err.code === 'PT403' && err.campo === 'passada') return [editar ? 'A data deste pedido já passou: ele não muda mais.' : 'Esta data já passou: escolha outra data.', '#ag-data'];
  if (editar && err.code === '22023' && err.campo === 'editada_por') return ['Informe quem editou o pedido (“Registrado por”).', '#ag-por'];
  if (editar) {
    return [{
      PT403: 'Prazo encerrado para esta data: depois das 13:00 do dia anterior, só a Exceção da Coordenação edita o pedido.',
      42501: 'Esta conta não pode editar este pedido (a Exceção da Coordenação é só para operadores).',
      23514: 'Pedido incompleto: confira missão, recurso, horário e quem editou.',
      22023: `Pedido inválido: o horário é obrigatório, e a duração vai de 0,1 h a ${DURACAO_MAXIMA_H} h.`
    }[err.code] || 'Não foi possível salvar as alterações. Verifique a conexão e tente de novo.'];
  }
  return [{
    PT403: 'Prazo encerrado para esta data: os pedidos vão até as 13:00 do dia anterior (a segunda, até sábado às 10:00).',
    42501: 'Esta conta não pode registrar este pedido (a Exceção da Coordenação é só para operadores).',
    23514: 'Pedido incompleto: confira aluno, missão, recurso, horário e quem anotou.',
    22023: `Pedido inválido: o horário é obrigatório, e a duração vai de 0,1 h a ${DURACAO_MAXIMA_H} h.`
  }[err.code] || 'Não foi possível registrar o pedido. Verifique a conexão e tente de novo.'];
}

// A confirmação: o aviso de cada causa, e o botão em uso (o envio ou a Exceção da Coordenação depois do prazo) passa a
// "Registrar mesmo assim" ("Salvar mesmo assim", na edição), armado para este pedido (o aluno, a data, a missão, o recurso,
// o horário e o botão) e para estas causas. Com o 7º voo local, também "Sem confirmar o 7º" (U3; o motor o põe em outro
// horário, e só o aluno preso a esse horário espera: Pedro, 30/11)
let causasConfirmadas = [];
let avisoDaConfirmacao = '';
const chaveDaConfirmacao = botao => [+$('#ag-aluno').value, dataDoFormulario(), $('#ag-missao').value, $('#ag-recurso').value, $('#ag-horario').value, botao].join('|');
function armarConfirmacao(chave, causas, { aluno, dia, marcados, iguais = [], pedido, locais: quantos, proximo }) {
  const naData = `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
  // O mesmo pedido já na data (D5: um registro repetido, ou o que outra pessoa já fez): o aviso diz que é igual e quem anotou
  const marcado = !causas.includes('marcado') ? ''
    : iguais.length ? `${aluno.nm} já tem este mesmo pedido em ${naData}: ${iguais.map(p => `${descreverPedido(p)}, registrado por ${p.registrado_por}`).join('; ')}. É mais um voo igual?`
      : `${aluno.nm} já tem voo marcado em ${naData}: ${marcados.map(descreverPedido).join('; ')}. É um reagendamento ou mais um voo?`;
  const locais = causas.includes('locais') ? semVagaDeVooLocal(pedido, quantos, proximo) : '';
  const mesmoAssim = pedidoEmEdicao() !== null ? '“Salvar mesmo assim”' : '“Registrar mesmo assim”';
  const espera = `para a escala pôr o voo em outro horário (ou na lista de espera das ${pedido.horario}, se o aluno só pode nele), em “Sem confirmar o ${LIMITE_DE_VOOS_LOCAIS + 1}º”.`;
  const fim = !locais ? `Para registrar mais este, clique em ${mesmoAssim}.`
    : !marcado ? `Para este voar como o ${quantos + 1}º, clique em ${mesmoAssim}; ${espera}` : `Para registrar mesmo assim, clique em ${mesmoAssim}; ${espera}`;
  causasConfirmadas = causas;
  avisoDaConfirmacao = [marcado, locais, fim].filter(Boolean).join(' ');
  const form = $('#form-agenda');
  form.dataset.confirmado = chave;
  if (locais) form.dataset.espera = '1';
  else delete form.dataset.espera;
  $('#ag-erro').textContent = avisoDaConfirmacao;
  marcarInvalidos();
  return null;
}
// O horário cheio de voos locais: o motivo (quantos já há: 6, ou mais com o 7º confirmado) e o próximo horário com vaga
function semVagaDeVooLocal({ horario, missao }, quantos, proximo) {
  const depois = missao === 'Voo Solo' ? 'O Voo Solo sai sempre às 06:30.' : proximo ? `Próximo horário com vaga: ${proximo}.` : 'Nenhum horário mais tarde tem vaga.';
  return `Horário cheio: já há ${quantos} voos locais (Voo Local, Voo Solo e TGL) às ${horario}, o máximo no mesmo horário (determinação da diretoria). ${depois}`;
}

// O segundo clique de um duplo clique (detail 2 ou mais) não faz nada: o primeiro arma a confirmação, e o segundo a daria
// sem o aviso ter sido lido (e o pedido ficaria com a confirmação do 7º voo local). Confirma um clique depois do aviso
const segundoClique = e => e.detail > 1;
$('#form-agenda [type="submit"]').addEventListener('click', e => { if (segundoClique(e)) e.preventDefault(); });
$('#form-agenda').onsubmit = e => { e.preventDefault(); registrarPedido($('#form-agenda [type="submit"]'), 'registrar'); };
$('#ag-excecao').onclick = e => { if (!segundoClique(e)) registrarPedido($('#ag-excecao'), 'excecao'); };
$('#ag-esperar').onclick = e => { if (!segundoClique(e)) registrarPedido($('#ag-esperar'), 'esperar'); };
// "Cancelar edição": o formulário volta a ser o do pedido novo, vazio
$('#ag-cancelar-edicao').onclick = () => {
  terminarEdicao();
  desarmarConfirmacaoDaAgenda();
  apagarErroDaAgenda();
  esvaziarPedidoRegistrado();
  // O botão sai com a edição: o foco vai para o primeiro campo do pedido novo
  $('#ag-aluno').focus();
  anunciar('Edição cancelada: nada foi salvo.');
};
// Uma escolha nova: o erro era do pedido de antes. A confirmação armada vale para o pedido como estava: trocar o aluno, a
// missão, o recurso ou o horário a desfaz (trocar a data também: escolherDataDoPedido). Com ela ainda armada (a escolha que
// não mudou nada, ou a 2ª preferência), o aviso fica, ou volta no lugar do erro que o substituiu
const aoEscolher = escolher => () => {
  escolher();
  const form = $('#form-agenda');
  const armado = Boolean(form.dataset.confirmado) && form.dataset.confirmado === chaveDaConfirmacao(botaoArmado());
  if (!armado) desarmarConfirmacaoDaAgenda();
  const texto = armado ? avisoDaConfirmacao : '';
  if ($('#ag-erro').textContent !== texto) $('#ag-erro').textContent = texto;
  marcarInvalidos();
};
$('#ag-data').onchange = e => escolherDataDoPedido(e.target.value);
$('#ag-aluno').onchange = aoEscolher(escolherNaAgenda);
$('#ag-missao').onchange = aoEscolher(escolherMissaoNaAgenda);
$('#ag-recurso').onchange = aoEscolher(escolherNaAgenda);
$('#ag-horario').onchange = aoEscolher(escolherNaAgenda);
$('#ag-horario2').onchange = aoEscolher(escolherNaAgenda);

// "+ Novo pedido": nada escolhido, o formulário (numa vista só, no lugar da lista), com o foco no Aluno; o pedido que estava
// em edição deixa a edição, sem salvar
function novoPedido() {
  if (pedidoEmEdicao() !== null) { terminarEdicao(); desarmarConfirmacaoDaAgenda(); esvaziarPedidoRegistrado(); }
  tela.escolher(null, { abrir: true });
  $('#ag-aluno').focus();
}
$('#agenda-novo').onclick = novoPedido;
// "Registrar de novo…" (no detalhe; sem data-act: também da secretaria, que só consulta a escala): o formulário com os
// campos do pedido
document.addEventListener('click', e => {
  const b = e.target instanceof Element && e.target.closest('#det-age-repetir');
  if (!b || !podeEditarAgenda()) return;
  const pedido = pedidoDaLista(+b.dataset.id);
  if (!pedido) return;
  novoPedido();
  // Outro pedido, mesmo igual ao de um envio sem resposta: outra chave
  envio = null;
  preencherComOPedido(pedido);
  anunciar(`O formulário tem o pedido de ${pedido.aluno_nome}: confira e registre.`);
});
// "Editar pedido" (no detalhe; sem data-act: também da secretaria): o formulário com o pedido, a data e o aluno fixos, e
// "Salvar alterações". O pedido cujo voo já decolou (B1) não muda
document.addEventListener('click', e => {
  const b = e.target instanceof Element && e.target.closest('#det-age-editar');
  if (!b || !podeEditarAgenda() || b.getAttribute('aria-disabled') === 'true') return;
  const pedido = pedidoDaLista(+b.dataset.id);
  if (!pedido || pedido.cancelada_em || voouJa(pedido)) return;
  tela.escolher(null, { abrir: true });
  desarmarConfirmacaoDaAgenda();
  envio = null;
  comecarEdicao(pedido);
  $('#ag-missao').focus();
  anunciar(`Editando o pedido de ${pedido.aluno_nome}: mude o que for preciso e clique em “Salvar alterações”.`);
});

// ——— Cancelar ———

// Quem cancela (no modo compartilhado, o servidor guarda a conta): o nome lembrado do
// último pedido, senão o da conta
const quemAge = () => $('#ag-por').value.trim() || lembradoRegistradoPor() || ApiClient.autorAtual || '';
// Um botão de cada vez por pedido e ação: o clique seguinte, enquanto o servidor responde, não faz nada. O botão não é
// desligado (disabled): desligado, ele perde o foco, e o redesenho não teria onde devolvê-lo (o componente de lista põe o
// foco na linha quando a ação dela sai). O foco que ainda assim se perdeu (o botão que saiu sem lugar equivalente) fica
// na tela: na linha do pedido, no detalhe ou na lista
const ocupado = new Set();
const focoPerdido = () => { const a = document.activeElement; return !a || a === document.body || !a.getClientRects().length; };
const aVista = el => Boolean(el) && el.getClientRects().length > 0;
function focarDepoisDaAcao(onde, id) {
  if (!focoPerdido()) return;
  const linha = onde === 'linha' && document.querySelector(`#age .lista-botao[data-item="${CSS.escape(String(id))}"]`);
  // No detalhe: a primeira ação do rodapé que ficou (a que tomou o lugar da que saiu), senão o título
  const doDetalhe = onde === 'detalhe' && ([...document.querySelectorAll('#det-age .det-rodape button')].find(aVista) || document.getElementById('det-age-titulo'));
  const destino = [linha, doDetalhe, document.querySelector('#age .lista-botao')].find(aVista);
  if (destino) destino.focus();
}
const chaveDoBotao = b => `${b.dataset.act}:${b.dataset.id || ''}`;
// O botão ainda à espera do servidor: o clique seguinte nem arma a confirmação
const emEspera = b => ocupado.has(chaveDoBotao(b));
async function comBotaoOcupado(b, fazer) {
  const chave = chaveDoBotao(b);
  if (ocupado.has(chave)) return;
  ocupado.add(chave);
  const onde = b.closest('#det-age') ? 'detalhe' : b.closest('#age') ? 'linha' : 'barra';
  b.setAttribute('aria-disabled', 'true');
  b.setAttribute('aria-busy', 'true');
  try {
    await fazer();
  } finally {
    ocupado.delete(chave);
    b.removeAttribute('aria-disabled');
    b.removeAttribute('aria-busy');
    focarDepoisDaAcao(onde, b.dataset.id);
  }
}

// O que a ação fez com o voo do pedido cancelado, depois da conciliação dele
// (depoisDeMudarPedidos): saiu; ficou (em voo, pousado, com o status Cancelado, com resultado; o atrasado ou que já decolou,
// até o status ser conferido), com o porquê; ou sai com "Atualizar a escala" (as condições não deixaram), com o motivo
async function oVooDepois(pedido, data) {
  if (!pedido || !voaNoDia(pedido.id)) return '';
  const porque = porQueOVooDoPedidoFica(pedido);
  if (porque) return ` O voo ${comoOVooFica(porque)}.`;
  const r = await depoisDeMudarPedidos({ ids: [pedido.id], data });
  if (r.motivo) return ` O voo continua na escala até “Atualizar a escala”, no Processamento. ${MOTIVOS[r.motivo] || ''}`.trimEnd();
  return voaNoDia(pedido.id) ? '' : ` ${pedido.aluno_nome} saiu da escala.`;
}

// O pedido cujo voo já decolou (B1) não é cancelado nem editado: o botão está desligado, e o clique que
// chegasse mesmo assim (o detalhe desenhado antes do status) só diz por quê
function voouJa(pedido) {
  if (!pedidoJaDecolou(pedido)) return false;
  showToast(MOTIVO_DO_PEDIDO_QUE_DECOLOU);
  return true;
}

async function cancelarPedido(b) {
  const pedido = pedidoDaLista(+b.dataset.id);
  if (emEspera(b) || !podeEditarAgenda() || voouJa(pedido) || !confirmado(b, 'Confirmar cancelamento')) return;
  const por = quemAge() || (ApiClient.perfil ? '' : 'Operador');
  if (!por) {
    showToast('Informe seu nome em “Registrado por” (no formulário do pedido novo) para cancelar o pedido.');
    return;
  }
  await comBotaoOcupado(b, async () => {
    const data = DATA;
    try {
      await ApiClient.cancelarSolicitacao(+b.dataset.id, por);
    } catch (err) {
      showToast(err.code === 'PT403' ? 'O pedido de uma data que já passou não é cancelado.' : err.code === 'P0002'
        ? 'O pedido já tinha sido cancelado em outro computador.' : 'Não foi possível cancelar o pedido. Verifique a conexão e tente de novo.');
      await Promise.all([lerSolicitacoesDaData({ deste: [+b.dataset.id] }), lerContagemDosDias()]);
      return;
    }
    await Promise.all([lerSolicitacoesDaData({ deste: [+b.dataset.id] }), lerContagemDosDias()]);
    const voo = data === DATA ? await oVooDepois(pedido, data) : '';
    showToast(`Pedido cancelado.${voo}`, 'ok');
  });
}
aoAcionar('cancelar-pedido', cancelarPedido, { confereAPermissao: true });

// "Atualizar" (a escala desta data mudou em outro computador) e "Tentar de novo" (a leitura dos pedidos que falhou)
document.addEventListener('click', e => {
  if (!(e.target instanceof Element)) return;
  if (e.target.closest('#agenda-atualizar-data')) carregarData(DATA);
  else if (e.target.closest('#agenda-tentar')) lerSolicitacoesDaData();
});
