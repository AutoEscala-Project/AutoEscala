// Backend local: os documentos da escala ficam no localStorage deste navegador (modo sem login).
// cadastro e dia:AAAA-MM-DD são o formato por data; estado, escala, historico e bi são os documentos antigos, que
// migrarDocumentosAntigos (storage.js) converte para o formato por data.
import { prazoDaAgendaPermite, RECURSO_DO_PEDIDO, recusaDoPedido, recusaDaSegundaPreferencia, recusaDaData, recusaDaChave, aprovarAsDeAntesDaAprovacao, aprovarOsImportadosDeNovo, hojeEmSaoPaulo } from '../agenda.js';
import { gravarDadosPessoais, semQuemSaiu } from '../dados-pessoais.js';
import { acumularHoras } from '../limites.js';
import { hojeISO } from '../format.js';
import { situacaoPorMissao, validarRegistro } from '../resultados.js';
import { cursosIniciais, gravarCurso, importarProgramas, programaComResultados } from '../programa.js';
import { GROUND_DURATION_H, DURACAO_MAXIMA_H, MISSOES_LOCAIS, LIMITE_DE_VOOS_LOCAIS } from '../config.js';
import { duracaoDigitada } from '../rules.js';
import { recusaDosValores } from '../valor.js';

const CHAVES_LOCAIS = { cadastro: 'acpm4_cadastro', estado: 'acpm3', escala: 'acpm3_res', historico: 'acpm3_audit', bi: 'acpm3_bi' };
export const CHAVE_LEGADA = 'acpm2';
const PREFIXO_DIA = 'acpm4_dia_';
// A chave do dia de uma data (a vigia dos pedidos, D3: a escala gravada por outra aba deste navegador)
export const chaveLocalDoDia = data => PREFIXO_DIA + data;
// O dia de cada data e o cadastro como esta aba os leu ou gravou por último (o texto guardado; null: sem nada guardado): a
// versão deles, como a do servidor. Outra aba deste navegador que grava a data (ou o cadastro) muda o que está guardado:
// diaMudou compara os dois, e a gravação desta aba, que não leu a mudança, é recusada (gravar). As versões são as do
// armazenamento de agora (no navegador, um só; nos testes, um novo a cada navegador simulado)
const versoesPorArmazenamento = new WeakMap();
const versoesDestaAba = () => {
  if (!versoesPorArmazenamento.has(localStorage)) versoesPorArmazenamento.set(localStorage, new Map());
  return versoesPorArmazenamento.get(localStorage);
};
const COM_VERSAO = documento => documento === 'cadastro' || DOCUMENTO_DIA.test(documento);
const CHAVE_HISTORICO = 'acpm4_historico';
export const CHAVE_AGENDA = 'acpm4_agenda';
// A marca da conversão dos pedidos de antes da aprovação (feita uma vez, na primeira leitura ou gravação da agenda)
const CHAVE_DA_CONVERSAO = 'acpm4_agenda_aprovacoes';
// A da regra (a) de novo, do G2 (a migração 20261129100100_importados_ja_aprovados), feita uma vez, depois da do D1
const CHAVE_DA_CONVERSAO_G = 'acpm4_agenda_aprovacoes_g';
const CHAVE_DADOS_PESSOAIS = 'acpm4_dados_pessoais';
// As colunas da lista dos dados pessoais (as mesmas do modo compartilhado, js/backends/supabase.js)
const COLUNAS_DA_LISTA = ['nome_completo', 'canac', 'atualizado_em'];
const CHAVE_RESULTADOS = 'acpm4_resultados';
// Os valores por hora da Análise (a tabela valores_por_hora do servidor, #116): a lista, na ordem gravada
const CHAVE_VALORES = 'acpm4_valores';
// O programa dos cursos (as tabelas dos cursos do servidor): { cursos, alteracoes }, com as últimas 200 alterações
const CHAVE_CURSOS = 'acpm4_cursos';
const ALTERACOES_GUARDADAS = 200;
const DOCUMENTO_DIA = /^dia:(\d{4}-\d{2}-\d{2})$/;

const chaveLocal = documento => {
  const dia = DOCUMENTO_DIA.exec(documento);
  if (dia) return PREFIXO_DIA + dia[1];
  if (!Object.hasOwn(CHAVES_LOCAIS, documento)) throw new Error(`documento desconhecido: ${documento}`);
  return CHAVES_LOCAIS[documento];
};

const lerJson = chave => {
  try { return JSON.parse(localStorage.getItem(chave)); } catch { return null; }
};

function datasGuardadas() {
  const datas = [];
  for (let i = 0; i < localStorage.length; i++) {
    const chave = localStorage.key(i);
    if (chave && chave.startsWith(PREFIXO_DIA)) datas.push(chave.slice(PREFIXO_DIA.length));
  }
  return datas.sort();
}

// Ids crescentes para o histórico, a agenda e os resultados (o modo local não tem servidor para numerar as entradas)
const proximoId = lista => Math.max(Date.now(), ...lista.map(e => e.id + 1));

// O formato de um documento guardado, como no servidor (public.esquema_do_conteudo): o número inteiro do campo
// "esquema"; sem ele, 0
const formatoDe = conteudo => (conteudo && typeof conteudo.esquema === 'number' ? Math.floor(conteudo.esquema) : 0);

// Os cursos guardados neste navegador, no formato do servidor, e as alterações do programa. Sem nada gravado, os
// cursos com que o servidor começa (PP, PC e INVA, vazios): a leitura não grava a chave
function cursosGuardados() {
  const guardados = lerJson(CHAVE_CURSOS);
  if (!guardados || !Array.isArray(guardados.cursos)) return { cursos: cursosIniciais(), alteracoes: [] };
  return { cursos: guardados.cursos, alteracoes: Array.isArray(guardados.alteracoes) ? guardados.alteracoes : [] };
}
const gravarCursos = (cursos, alteracoes) => localStorage.setItem(CHAVE_CURSOS, JSON.stringify({ cursos, alteracoes: alteracoes.slice(-ALTERACOES_GUARDADAS) }));
// O que a gravação dos cursos confere, como no servidor: os cursos, os resultados (o código com resultados não muda) e
// o cadastro (o formato dele; o modo local não tem a versão do servidor: 0)
const estadoDosCursos = cursos => {
  const cadastro = lerJson(CHAVES_LOCAIS.cadastro);
  return { cursos, resultados: lerJson(CHAVE_RESULTADOS) || [], cadastro: cadastro === null ? null : { esquema: formatoDe(cadastro), versao: 0 } };
};

// Erros da agenda com o mesmo código do servidor (PT403: fora do prazo; 23514: dado inválido; P0002: não achado)
const erroDaAgenda = (code, message, campo = null) => Object.assign(new Error(message), { code, campo });
const textoObrigatorio = (valor, max) => typeof valor === 'string' && valor.trim().length >= 1 && valor.trim().length <= max;

// A agenda guardada. Na primeira vez depois do passo D1 com pedidos guardados, os de antes da aprovação (sem as colunas
// dela) são convertidos pela regra do banco (aprovarAsDeAntesDaAprovacao, sobre os dias deste navegador), e a marca fica:
// a conversão não volta. Na primeira vez depois do G2, a regra (a) de novo (aprovarOsImportadosDeNovo, a migração
// 20261129100100_importados_ja_aprovados), com a marca dela. Sem pedidos, nada é gravado (nem as marcas)
function agendaGuardada(agora = new Date()) {
  let lista = lerJson(CHAVE_AGENDA) || [];
  if (!lista.length) return lista;
  const diaDe = data => lerJson(PREFIXO_DIA + data), quando = { hoje: hojeEmSaoPaulo(agora), agora: agora.toISOString() };
  const conversoes = [[CHAVE_DA_CONVERSAO, aprovarAsDeAntesDaAprovacao], [CHAVE_DA_CONVERSAO_G, aprovarOsImportadosDeNovo]]
    .filter(([marca]) => !localStorage.getItem(marca));
  if (!conversoes.length) return lista;
  for (const [, converter] of conversoes) lista = converter(lista, diaDe, quando);
  localStorage.setItem(CHAVE_AGENDA, JSON.stringify(lista));
  for (const [marca] of conversoes) localStorage.setItem(marca, '1');
  return lista;
}

// Formato acpm2 (7 janelas) convertido para as 9 janelas atuais
function converterAcpm2(o) {
  if (!(o && o.stu && o.ins && o.lim)) return null;
  const OLD = [0,1,2,2,3,3,4,5,6], NEW = [0,1,2,4,6,7,8];
  o.win = OLD.map(k => o.win[k]);
  o.ins.forEach(i => i.aw = OLD.map(k => i.aw[k]));
  o.stu.forEach(d => {
    d.p1 = d.p1 < 0 ? -1 : NEW[d.p1];
    d.p2 = d.p2 < 0 ? -1 : NEW[d.p2];
    d.ss = 1;
  });
  return o;
}

export const backendLocal = {
  // Como no backend do servidor (js/backends/supabase.js), o app liga os avisos (js/main.js): aoConflito, a gravação
  // recusada porque outra aba gravou o documento depois da leitura desta (formato: sempre false aqui; outraAba: true, o
  // aviso diz que foi outra aba deste navegador; a resposta 'releitura' diz que o app lê a data de novo); aoErro, a recusa
  // do armazenamento deste navegador (definitiva). gravar os chama pelo backend (backendLocal.aoConflito), não por this:
  // o gravar destacado do objeto também avisa
  aoConflito: () => 'travar',
  aoErro: () => {},

  // guardarVersao: false só consulta (a véspera): o dia desta aba continua o da leitura de antes, como no servidor
  async ler(documento, { guardarVersao = true } = {}) {
    const chave = chaveLocal(documento);
    try {
      if (guardarVersao && COM_VERSAO(documento)) versoesDestaAba().set(chave, localStorage.getItem(chave));
      const x = JSON.parse(localStorage.getItem(chave));
      if (x || documento !== 'estado') return x;
      return converterAcpm2(JSON.parse(localStorage.getItem(CHAVE_LEGADA)));
    } catch { return null; }
  },

  // Como salvar_dia e salvar_documento no servidor: o dia (ou o cadastro) que outra aba gravou depois da última leitura ou
  // gravação desta não é gravado por cima (o conflito, que o app trata como o do servidor). O documento que esta aba nunca
  // leu nem gravou vale como lido sem nada guardado (a versão 0 do servidor): o que outra aba já gravou também é recusado.
  // O conflito é avisado depois da tarefa de agora, como a resposta do servidor: a entrada "gravando…" do histórico da
  // alteração recusada já existe, e o aviso a nomeia (js/actions.js, aposConflito)
  async gravar(documento, conteudo) {
    const chave = chaveLocal(documento);
    const lida = versoesDestaAba().has(chave) ? versoesDestaAba().get(chave) : null;
    if (COM_VERSAO(documento) && localStorage.getItem(chave) !== lida) {
      await new Promise(pronto => setTimeout(pronto));
      backendLocal.aoConflito(documento, { formato: false, outraAba: true });
      return false;
    }
    try {
      localStorage.setItem(chave, JSON.stringify(conteudo));
      if (COM_VERSAO(documento)) versoesDestaAba().set(chave, localStorage.getItem(chave));
      // Como o servidor: quem sai do cadastro leva os dados pessoais junto
      if (documento === 'cadastro') {
        const dados = lerJson(CHAVE_DADOS_PESSOAIS);
        if (dados) localStorage.setItem(CHAVE_DADOS_PESSOAIS, JSON.stringify(semQuemSaiu(dados, conteudo)));
      }
      return true;
    } catch (erro) {
      backendLocal.aoErro(erro, documento, { definitivo: true });
      return false;
    }
  },

  // As datas guardadas num formato anterior (a atualização do formato lê só essas); o dia ilegível também
  async diasEmFormatoAntigo(esquema) {
    return datasGuardadas().filter(d => formatoDe(lerJson(PREFIXO_DIA + d)) < esquema);
  },

  // Sem servidor, só as abas deste navegador gravam as datas dele: a escala mudou quando o dia guardado agora não é o que
  // esta aba leu ou gravou por último (outra aba gravou a data). A data que esta aba nunca leu nem gravou: nada a comparar
  async diaMudou(data) {
    const chave = chaveLocalDoDia(data);
    return versoesDestaAba().has(chave) && localStorage.getItem(chave) !== versoesDestaAba().get(chave);
  },

  async listarDias(de, ate) {
    return datasGuardadas()
      .filter(d => d >= de && d <= ate)
      .map(d => ({ data: d, conteudo: lerJson(PREFIXO_DIA + d) }))
      .filter(dia => dia.conteudo !== null);
  },

  async diaAnterior(data) {
    const anterior = datasGuardadas().filter(d => d < data).pop();
    return anterior ? { data: anterior, conteudo: lerJson(PREFIXO_DIA + anterior) } : null;
  },

  // Histórico local: guarda as últimas 1000 entradas
  async registrar({ data, tipo, descricao, reverter = null, reverte = null }) {
    const lista = lerJson(CHAVE_HISTORICO) || [];
    const id = proximoId(lista);
    lista.push({ id, data, registrado_em: new Date().toISOString(), autor: null, tipo, descricao, reverter, reverte, importado: false });
    localStorage.setItem(CHAVE_HISTORICO, JSON.stringify(lista.slice(-1000)));
    return id;
  },

  async listarHistorico(data) {
    return (lerJson(CHAVE_HISTORICO) || [])
      .filter(e => e.data === data)
      .sort((a, b) => (a.registrado_em < b.registrado_em) - (a.registrado_em > b.registrado_em) || b.id - a.id);
  },

  // Só no modo local: o botão "Limpar" do histórico e o "Limpar BI" (dias simulados)
  async limparHistorico(data) {
    const lista = (lerJson(CHAVE_HISTORICO) || []).filter(e => e.data !== data);
    localStorage.setItem(CHAVE_HISTORICO, JSON.stringify(lista));
  },

  async removerDiasSimulados() {
    for (const d of datasGuardadas()) {
      const dia = lerJson(PREFIXO_DIA + d);
      if (!dia || !dia.simulado) continue;
      localStorage.removeItem(PREFIXO_DIA + d);
      if (versoesDestaAba().has(PREFIXO_DIA + d)) versoesDestaAba().set(PREFIXO_DIA + d, null);
    }
  },

  // Agenda de solicitações neste navegador. Sem login, quem usa tem os direitos de operador (inclusive a exceção e a
  // aprovação)
  async listarSolicitacoes(de, ate) {
    const ordem = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    return agendaGuardada().filter(s => s.data >= de && s.data <= ate)
      .sort((a, b) => ordem(a.data, b.data) || ordem(a.registrado_em, b.registrado_em));
  },

  // Como a função de 17 argumentos do servidor: a chave do registro que já registrou um pedido devolve o id dele, ou é
  // recusada quando ele não é este ou mudou (recusaDaChave; a migração chave_do_registro), antes de tudo; senão, como a de 16
  // (a migração aprovacao_dos_pedidos), na mesma ordem: o pedido é num horário
  // específico, com a duração de 0,1 a 5 h (o Ground, 01h30); o recurso, o horário fixo e a missão do curso
  // (recusaDoPedido, com os cursos deste navegador); a 2ª preferência (recusaDaSegundaPreferencia); a confirmação e a lista
  // de espera juntas, não; o domingo e a data que já passou (recusaDaData); no máximo LIMITE_DE_VOOS_LOCAIS voos locais no
  // mesmo horário, a não ser com a confirmação (confirmarLimite), que fica registrada quando o limite foi passado (quem:
  // quem anotou, já que este navegador não tem conta), ou na lista de espera (esperar), que não registra nada; o prazo e a
  // exceção da coordenação; e os textos e o formato do recurso. Nasce aprovado (por quem anotou) com aprovar ou pela exceção
  async registrarSolicitacao({ data, aluno, aluno_nome, missao, janela, horario = null, horas, observacao = null, registrado_por, excecao = false, recurso = null, missaoDoCurso = null, confirmarLimite = false, horario2 = null, aprovar = false, esperar = false, chave = null }, agora = new Date()) {
    const daChave = chave ? agendaGuardada(agora).find(s => s.chave_do_registro === chave) : null;
    if (daChave) {
      const mudou = recusaDaChave(daChave, { data, aluno, missao, missaoDoCurso, recurso, horario, horario2, horas, observacao: (observacao || '').trim().slice(0, 300), registrado_por, aprovar });
      if (mudou) throw erroDaAgenda(mudou.code, mudou.mensagem, mudou.campo);
      return daChave.id;
    }
    if (janela !== 'horario' || !/^[0-2][0-9]:[0-5][0-9]$/.test(horario || '')) throw erroDaAgenda('22023', 'o pedido é num horário específico', 'horario');
    const h = String(missao).startsWith('Ground') ? GROUND_DURATION_H : duracaoDigitada(horas);
    if (h === null) throw erroDaAgenda('22023', `a duração vai de 0,1 h a ${DURACAO_MAXIMA_H} h`, 'horas');
    const recusa = recusaDoPedido({ missao, recurso, horario, horas: h, missaoDoCurso }, cursosGuardados().cursos)
      || recusaDaSegundaPreferencia({ missao, horario, horario2 })
      || (confirmarLimite && esperar ? { code: '22023', campo: 'esperar', mensagem: 'o 7º voo local é confirmado ou vai para a lista de espera, não os dois' } : null)
      || recusaDaData(data, agora);
    if (recusa) throw erroDaAgenda(recusa.code, recusa.mensagem, recusa.campo);
    const lista = agendaGuardada(agora);
    const local = m => MISSOES_LOCAIS.includes(m);
    const cheio = local(missao) && lista.filter(s => s.data === data && !s.cancelada_em && s.horario === horario && local(s.missao)).length >= LIMITE_DE_VOOS_LOCAIS;
    if (cheio && !confirmarLimite && !esperar) throw erroDaAgenda('PT422', `já há ${LIMITE_DE_VOOS_LOCAIS} voos locais às ${horario}`, 'locais');
    const alemDoLimite = cheio && Boolean(confirmarLimite);
    const noPrazo = prazoDaAgendaPermite(data, agora);
    if (!noPrazo && !excecao) throw erroDaAgenda('PT403', 'prazo encerrado: pedido para o dia seguinte só até as 13:00', 'prazo');
    if (!textoObrigatorio(registrado_por, 80) || !textoObrigatorio(aluno_nome, 80) || !textoObrigatorio(missao, 60)) {
      throw erroDaAgenda('23514', 'pedido incompleto: confira aluno, missão, horário e quem anotou');
    }
    const tipo = recurso.trim();
    if (!RECURSO_DO_PEDIDO.test(tipo)) throw erroDaAgenda('23514', 'recurso inválido');
    const aprovado = Boolean(aprovar) || !noPrazo;
    const id = proximoId(lista);
    lista.push({
      id, data, aluno, aluno_nome: aluno_nome.trim(), missao, janela, horario, horario2: horario2 ?? null, horas: h, recurso: tipo, missao_do_curso: missaoDoCurso || null,
      observacao: (observacao || '').trim().slice(0, 300) || null, registrado_por: registrado_por.trim(),
      registrado_em: agora.toISOString(), conta: null, chave_do_registro: chave || null, excecao: !noPrazo,
      limite_confirmado_por: alemDoLimite ? registrado_por.trim() : null, limite_confirmado_em: alemDoLimite ? agora.toISOString() : null,
      aprovada_em: aprovado ? agora.toISOString() : null, aprovada_por: aprovado ? registrado_por.trim() : null,
      aprovacao_retirada_em: null, aprovacao_retirada_por: null,
      cancelada_em: null, cancelada_por: null
    });
    localStorage.setItem(CHAVE_AGENDA, JSON.stringify(lista));
    return id;
  },

  // Como editar_solicitacao do servidor (a migração pedidos_editaveis): o pedido muda no lugar (o mesmo id, a mesma data,
  // o mesmo aluno e quem registrou; a aprovação de antes não muda), e a resposta é a hora da edição (editada_em). Na mesma
  // ordem: o pedido que não existe ou foi cancelado (P0002); a data que já passou (PT403, passada), nem pela exceção;
  // quem editou (22023, editada_por); o horário específico e a duração (o Ground, 01h30); o recurso, o horário fixo e a
  // missão do curso (recusaDoPedido); a 2ª preferência; a confirmação e a lista de espera juntas, não; o limite de voos
  // locais no horário, sem contar este pedido: a confirmação que ele já tem fica quando o horário e a missão não mudam,
  // senão a nova fica registrada (quem: quem editou, já que este navegador não tem conta), ou a lista de espera, sem
  // nada; com vaga, ou noutra missão, a confirmação de antes sai; o prazo e a exceção da coordenação (quem usa tem os
  // direitos de operador)
  async editarSolicitacao({ id, missao, horario = null, horas, editadoPor, observacao = null, excecao = false, recurso = null, missaoDoCurso = null, confirmarLimite = false, horario2 = null, esperar = false }, agora = new Date()) {
    const lista = agendaGuardada(agora);
    const solicitacao = lista.find(s => s.id === id && !s.cancelada_em);
    if (!solicitacao) throw erroDaAgenda('P0002', `pedido ${id} não encontrado ou cancelado`);
    if (solicitacao.data < hojeEmSaoPaulo(agora)) throw erroDaAgenda('PT403', 'a data do pedido já passou', 'passada');
    if (!textoObrigatorio(editadoPor, 80)) throw erroDaAgenda('22023', 'informe quem editou o pedido (até 80 letras)', 'editada_por');
    if (!/^[0-2][0-9]:[0-5][0-9]$/.test(horario || '')) throw erroDaAgenda('22023', 'o pedido é num horário específico', 'horario');
    const h = String(missao).startsWith('Ground') ? GROUND_DURATION_H : duracaoDigitada(horas);
    if (h === null) throw erroDaAgenda('22023', `a duração vai de 0,1 h a ${DURACAO_MAXIMA_H} h`, 'horas');
    const recusa = recusaDoPedido({ missao, recurso, horario, horas: h, missaoDoCurso }, cursosGuardados().cursos)
      || recusaDaSegundaPreferencia({ missao, horario, horario2 })
      || (confirmarLimite && esperar ? { code: '22023', campo: 'esperar', mensagem: 'o 7º voo local é confirmado ou vai para a lista de espera, não os dois' } : null);
    if (recusa) throw erroDaAgenda(recusa.code, recusa.mensagem, recusa.campo);
    const local = m => MISSOES_LOCAIS.includes(m);
    const cheio = local(missao) && lista.filter(s => s.id !== id && s.data === solicitacao.data && !s.cancelada_em && s.horario === horario && local(s.missao)).length >= LIMITE_DE_VOOS_LOCAIS;
    let confirmacao = { por: null, em: null };
    if (cheio) {
      if (solicitacao.limite_confirmado_em && solicitacao.horario === horario && solicitacao.missao === missao) {
        confirmacao = { por: solicitacao.limite_confirmado_por, em: solicitacao.limite_confirmado_em };
      } else if (confirmarLimite) confirmacao = { por: editadoPor.trim(), em: agora.toISOString() };
      else if (!esperar) throw erroDaAgenda('PT422', `já há ${LIMITE_DE_VOOS_LOCAIS} voos locais às ${horario}`, 'locais');
    }
    if (!prazoDaAgendaPermite(solicitacao.data, agora) && !excecao) throw erroDaAgenda('PT403', 'prazo encerrado: pedido para o dia seguinte só até as 13:00', 'prazo');
    const tipo = recurso.trim();
    if (!RECURSO_DO_PEDIDO.test(tipo)) throw erroDaAgenda('23514', 'recurso inválido');
    Object.assign(solicitacao, {
      missao, missao_do_curso: missaoDoCurso || null, recurso: tipo, janela: 'horario', horario, horario2: horario2 ?? null, horas: h,
      observacao: (observacao || '').trim().slice(0, 300) || null, limite_confirmado_por: confirmacao.por, limite_confirmado_em: confirmacao.em,
      editada_em: agora.toISOString(), editada_por: editadoPor.trim()
    });
    localStorage.setItem(CHAVE_AGENDA, JSON.stringify(lista));
    return solicitacao.editada_em;
  },

  // Como o servidor: o pedido que aguarda e o aprovado; o aprovado de uma data que já passou, não (PT403, passada)
  async cancelarSolicitacao(id, por, agora = new Date()) {
    const lista = agendaGuardada(agora);
    const solicitacao = lista.find(s => s.id === id && !s.cancelada_em);
    if (!solicitacao) throw erroDaAgenda('P0002', `pedido ${id} não encontrado ou já cancelado`);
    if (solicitacao.aprovada_em && solicitacao.data < hojeEmSaoPaulo(agora)) throw erroDaAgenda('PT403', 'o pedido aprovado de uma data que já passou não é cancelado', 'passada');
    if (!textoObrigatorio(por, 80)) throw erroDaAgenda('23514', 'informe quem cancelou');
    Object.assign(solicitacao, { cancelada_em: agora.toISOString(), cancelada_por: por.trim() });
    localStorage.setItem(CHAVE_AGENDA, JSON.stringify(lista));
  },

  // Aprovar uma lista (de 1 a 200; senão, 22023 ids), como o servidor: os ids aprovados agora, em ordem (o já aprovado, o
  // cancelado, o de uma data que já passou e o id que não existe ficam fora). Quem aprovou: por (sem ele, "Operador")
  async aprovarSolicitacoes(ids, { por = null, agora = new Date() } = {}) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 200) throw erroDaAgenda('22023', 'aprove de 1 a 200 pedidos de cada vez', 'ids');
    const lista = agendaGuardada(agora);
    const hoje = hojeEmSaoPaulo(agora);
    const aprovadas = lista.filter(s => ids.includes(s.id) && !s.cancelada_em && !s.aprovada_em && s.data >= hoje);
    for (const s of aprovadas) {
      Object.assign(s, { aprovada_em: agora.toISOString(), aprovada_por: (por || '').trim() || 'Operador', aprovacao_retirada_em: null, aprovacao_retirada_por: null });
    }
    if (aprovadas.length) localStorage.setItem(CHAVE_AGENDA, JSON.stringify(lista));
    return aprovadas.map(s => s.id).sort((a, b) => a - b);
  },

  // Retirar a aprovação, como o servidor: o pedido volta a aguardar, com o rastro (quem: por, sem ele "Operador"; e quando)
  async retirarAprovacaoDaSolicitacao(id, { por = null, agora = new Date() } = {}) {
    const lista = agendaGuardada(agora);
    const solicitacao = lista.find(s => s.id === id && !s.cancelada_em && s.aprovada_em);
    if (!solicitacao) throw erroDaAgenda('P0002', `pedido ${id} não encontrado, cancelado ou sem aprovação`);
    if (solicitacao.data < hojeEmSaoPaulo(agora)) throw erroDaAgenda('PT403', 'a aprovação de uma data que já passou não é retirada', 'passada');
    Object.assign(solicitacao, { aprovada_em: null, aprovada_por: null, aprovacao_retirada_em: agora.toISOString(), aprovacao_retirada_por: (por || '').trim() || 'Operador' });
    localStorage.setItem(CHAVE_AGENDA, JSON.stringify(lista));
  },

  // Os pedidos por data, de de a ate, como o servidor (solicitacoes_por_dia): os que aguardam e os aprovados, sem os
  // cancelados e sem as datas sem pedidos
  async solicitacoesPorDia(de, ate) {
    const contagem = {};
    for (const s of agendaGuardada().filter(x => !x.cancelada_em && x.data >= de && x.data <= ate)) {
      contagem[s.data] ??= { aguardando: 0, aprovadas: 0 };
      contagem[s.data][s.aprovada_em ? 'aprovadas' : 'aguardando']++;
    }
    return contagem;
  },

  // As horas de voo de cada instrutor antes da data (limites da lei), com a mesma conta do servidor
  async horasDosInstrutores(data) {
    const dias = datasGuardadas().filter(d => d < data && d >= `${String(+data.slice(0, 4) - 1)}-12-31`)
      .map(d => ({ data: d, conteudo: lerJson(PREFIXO_DIA + d) })).filter(d => d.conteudo);
    return acumularHoras(dias, data);
  },

  // Dados pessoais neste navegador (fora do cadastro), com a mesma regra do servidor. A lista traz só o que as linhas e a
  // busca mostram (o CANAC e o nome completo) e a versão; os outros campos vêm na leitura da pessoa
  async listarDadosPessoais(tipo) {
    return Object.fromEntries(Object.entries(lerJson(CHAVE_DADOS_PESSOAIS) || {})
      .filter(([chave]) => chave.startsWith(`${tipo}:`))
      .map(([chave, dados]) => [Number(chave.slice(tipo.length + 1)), Object.fromEntries(COLUNAS_DA_LISTA.filter(c => dados[c]).map(c => [c, dados[c]]))]));
  },

  async lerDadosPessoais(tipo, id) {
    return (lerJson(CHAVE_DADOS_PESSOAIS) || {})[`${tipo}:${id}`] || {};
  },

  // Como o servidor: a partir da versão lida, só para quem está no cadastro, e o histórico da data registra os campos
  async salvarDadosPessoais(tipo, id, dados, { autor = null, agora = new Date(), atualizadoEm = null, data = null } = {}) {
    const r = gravarDadosPessoais(lerJson(CHAVE_DADOS_PESSOAIS) || {}, tipo, id, dados, {
      hoje: hojeISO(), autor, agora: agora.toISOString(), atualizadoEmLido: atualizadoEm, cadastro: lerJson(CHAVES_LOCAIS.cadastro)
    });
    localStorage.setItem(CHAVE_DADOS_PESSOAIS, JSON.stringify(r.tabela));
    const historico = r.descricao ? { id: await this.registrar({ data: data || hojeISO(), tipo: 'mod', descricao: r.descricao }), descricao: r.descricao } : null;
    return { atualizado_em: r.atualizado_em, atualizado_por: autor, historico };
  },

  // Os valores por hora da Análise neste navegador, só para os testes e a demonstração (a proteção de verdade é a do
  // servidor: só o Administrador e o Gestor leem, só o Administrador grava). Sem login, quem usa é o Administrador. Como
  // salvar_valores: a regra da gravação (recusaDosValores, com o código e o campo), tudo ou nada; os ids crescem, e a
  // lista só cresce
  async lerValores() {
    return lerJson(CHAVE_VALORES) || [];
  },

  async salvarValores(valores, { autor = null, agora = new Date() } = {}) {
    const recusa = recusaDosValores(valores);
    if (recusa) throw erroDaAgenda(recusa.code, recusa.mensagem, recusa.campo);
    const lista = lerJson(CHAVE_VALORES) || [];
    let id = lista.reduce((maior, v) => Math.max(maior, v.id), 0);
    for (const v of valores) {
      lista.push({ id: ++id, tipo: v.tipo, alvo: v.alvo, atividade: v.atividade ?? null, centavos: v.centavos, vale_de: v.vale_de, registrado_em: agora.toISOString(), registrado_por: autor });
    }
    localStorage.setItem(CHAVE_VALORES, JSON.stringify(lista));
    return valores.length;
  },

  // Resultados das missões dos cursos neste navegador, com as regras do servidor: só acréscimo; vale o último registro;
  // o curso tem de existir (um dos cursos guardados)
  async registrarResultado(registro, { autor = null, agora = new Date() } = {}) {
    const lista = lerJson(CHAVE_RESULTADOS) || [];
    const id = proximoId(lista);
    const cursos = cursosGuardados().cursos.map(c => c.sigla);
    lista.push({ id, ...validarRegistro(registro, { cursos }), registrado_em: agora.toISOString(), registrado_por: autor });
    localStorage.setItem(CHAVE_RESULTADOS, JSON.stringify(lista));
    return id;
  },

  async situacaoDasMissoes() {
    return [...situacaoPorMissao(lerJson(CHAVE_RESULTADOS) || []).values()].map(({ id, ...r }) => r);
  },

  async resultadosDoDia(data) {
    return (lerJson(CHAVE_RESULTADOS) || []).filter(r => r.data === data);
  },

  // O programa dos cursos neste navegador, como o servidor devolve (programa_dos_cursos): se cada missão já tem
  // resultados e as últimas 20 alterações de cada curso
  async programaDosCursos() {
    const { cursos, alteracoes } = cursosGuardados();
    return programaComResultados({ cursos, resultados: lerJson(CHAVE_RESULTADOS) || [], alteracoes });
  },

  // Grava o curso inteiro a partir da versão lida (0 cria) com as regras do servidor (gravarCurso, em js/programa.js):
  // a recusa vem com o código e o campo, como a do servidor, e nada é gravado. Antes do formato dos cursos (o cadastro
  // deste navegador num formato anterior), o programa espera a conversão
  async salvarCurso(sigla, versaoLida, conteudo, { descricao, autor = null, agora = new Date() } = {}) {
    const guardados = cursosGuardados();
    const r = gravarCurso(estadoDosCursos(guardados.cursos), { sigla, versaoLida, conteudo, descricao, autor, agora: agora.toISOString() });
    gravarCursos(r.cursos, [...guardados.alteracoes, r.alteracao]);
    return r.retorno;
  },

  // A conversão única do programa guardado no cadastro (importarProgramas, em js/programa.js): com o cadastro deste
  // navegador no formato dos cursos, nada (0); o curso igual ao guardado é pulado, e a chave só é gravada quando algum
  // curso muda
  async importarCursos(programas, { autor = null, agora = new Date() } = {}) {
    const guardados = cursosGuardados();
    const r = importarProgramas(estadoDosCursos(guardados.cursos), { programas, versaoDoCadastro: 0, autor, agora: agora.toISOString() });
    if (r.alteracoes.length) gravarCursos(r.cursos, [...guardados.alteracoes, ...r.alteracoes]);
    return r.retorno;
  },

  // O Excel aberto numa aba nova: sem o servidor não há link (a aba recebe o arquivo direto)
  async publicarPlanilha() {
    return null;
  },

  async importarHistorico(data, entradas) {
    const lista = lerJson(CHAVE_HISTORICO) || [];
    if (lista.some(e => e.importado)) return 0;
    let id = proximoId(lista);
    for (const e of entradas) {
      lista.push({ id: id++, data, registrado_em: e.registrado_em || new Date().toISOString(), autor: null,
        tipo: e.tipo, descricao: e.descricao, reverter: null, reverte: null, importado: true });
    }
    localStorage.setItem(CHAVE_HISTORICO, JSON.stringify(lista.slice(-1000)));
    return entradas.length;
  }
};
