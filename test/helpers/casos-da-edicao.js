// Os casos da edição de um pedido da agenda (a migração 20261203100000_pedidos_editaveis; Pedro, 30/11: "Make pedidos
// editable"), os mesmos no banco e nas cópias das regras dele em JavaScript:
// - no banco, cada caso é uma verificação de supabase/tests/database/agenda-edicao.test.sql, com o nome do caso na
//   descrição (test/unit/espelho-do-banco.test.js confere);
// - no app, o servidor falso dos testes de ponta a ponta (test/e2e/falso/agenda.js) roda todos os casos, e o modo local
//   (js/backends/local.js), que não tem contas (quem usa tem os direitos de operador), os dos operadores
//   (paraOModoLocal).
// Cada caso parte dos pedidos existentes (gravados direto na tabela, como o banco os teria; as datas e o relógio são os de
// test/helpers/casos-das-solicitacoes.js, AGORA_DOS_CASOS e DATAS_DOS_CASOS), com o programa do curso ZZ1
// (CURSO_DOS_CASOS), e uma conta (como) edita o pedido a (o id que não existe, quando editar é 'x') com a edição de base
// e as diferenças do caso (o que o formulário manda). Recusado: o código do erro e o campo (a dica do servidor; null: sem
// dica), e o pedido fica como estava. Aceito: o que fica guardado no pedido (guardadoDaEdicao), com o mesmo id, a mesma
// data, o mesmo aluno e quem registrou.
// As regras que os casos fixam, nesta ordem:
// - quem pode: a secretaria e os operadores (42501, sem dica);
// - o pedido existe e não foi cancelado (P0002, sem dica);
// - a data do pedido que já passou (PT403, passada), mesmo pela exceção da coordenação;
// - quem editou é obrigatório (22023, editada_por);
// - o horário específico (22023, horario) e a duração (22023, horas; o Ground, sempre 1,5 h);
// - o recurso (22023, recurso), os horários fixos (22023, horario) e a missão do curso (22023, missao), como no registro;
// - a 2ª preferência (22023, horario2); a confirmação e a lista de espera juntas (22023, esperar);
// - o limite de voos locais no horário, sem contar o próprio pedido: o 7º só com a confirmação (que fica registrada) ou
//   na lista de espera (PT422, locais); a confirmação que o pedido já tem fica quando o horário e a missão não mudam; com
//   vaga, a confirmação de antes sai;
// - o prazo (PT403, prazo) e a exceção da coordenação, só dos operadores (42501, excecao);
// - a aprovação de antes não muda.
import { IDS_DA_AGENDA } from './casos-da-agenda.js';
import { AGORA_DOS_CASOS, linhaDoCaso } from './casos-das-solicitacoes.js';

// A edição de base (o que o formulário manda): a Navegação passa às 10:10, no C172, por 2 h
export const EDICAO_DE_BASE = Object.freeze({
  missao: 'Navegação', horario: '10:10', horas: 2, editadoPor: 'Joana', observacao: ' mudou o horário ', excecao: false, recurso: 'C172',
  missaoDoCurso: null, confirmarLimite: false, horario2: null, esperar: false
});
export const edicaoDoCaso = caso => ({ ...EDICAO_DE_BASE, ...caso.edicao });

// A linha de um pedido existente, como a tabela a guarda: a de linhaDoCaso (a Navegação às 08:20, no C152, por 1 h, do
// aluno 1000, registrada pela Maria), com a confirmação do 7º voo local quando o caso diz (confirmado), sem edição
export function linhaDaEdicao({ confirmado = false, ...existente }, id) {
  const em = new Date(AGORA_DOS_CASOS).toISOString();
  return {
    ...linhaDoCaso(existente, id), chave_do_registro: null,
    limite_confirmado_por: confirmado ? 'Secretaria de teste' : null, limite_confirmado_em: confirmado ? em : null,
    editada_em: null, editada_por: null, editada_usuario: null
  };
}

// O que fica guardado no pedido editado, como os casos o dizem
export const guardadoDaEdicao = s => ({
  missao: s.missao, horario: s.horario, horario2: s.horario2 ?? null, horas: s.horas === null ? null : +s.horas, recurso: s.recurso,
  missao_do_curso: s.missao_do_curso ?? null, observacao: s.observacao ?? null, editada_por: s.editada_por ?? null,
  limite_confirmado: Boolean(s.limite_confirmado_por) && Boolean(s.limite_confirmado_em), aprovada: Boolean(s.aprovada_em)
});

// O que não muda com a edição
export const CAMPOS_QUE_FICAM = ['id', 'data', 'aluno', 'aluno_nome', 'registrado_por', 'registrado_em', 'conta', 'excecao', 'chave_do_registro', 'aprovada_em', 'aprovada_por', 'cancelada_em'];

// Os casos que o modo local faz: ele não tem contas, e quem usa tem os direitos de operador
export const paraOModoLocal = caso => ['operador', 'administrador'].includes(caso.como);

const recusa = (code, campo = null) => ({ erro: { code, campo } });
// O pedido editado como a edição de base o deixa, com as diferenças do caso
const editado = (extra = {}) => ({
  fica: {
    missao: 'Navegação', horario: '10:10', horario2: null, horas: 2, recurso: 'C172', missao_do_curso: null, observacao: 'mudou o horário',
    editada_por: 'Joana', limite_confirmado: false, aprovada: false, ...extra
  }
});
const pedido = (extra = {}) => ({ chave: 'a', data: 'aberta', ...extra });
// n voos locais (Voo Local) às 08:20 da data aberta, além do pedido a
const locais = n => Array.from({ length: n }, (_, i) => ({ chave: `l${i}`, data: 'aberta', missao: 'Voo Local', aluno: 2000 + i }));
const LOCAL = { missao: 'Voo Local', horario: '08:20', recurso: 'C152' };

export const CASOS_DA_EDICAO = [
  // Quem edita
  { nome: 'a secretaria edita o pedido: o mesmo id, com os dados novos', existentes: [pedido()], como: 'secretaria', ...editado() },
  {
    nome: 'o operador edita o pedido: a duração arredondada e a observação em branco vazia', existentes: [pedido()], como: 'operador',
    edicao: { missao: 'Voo Local', horario: '07:30', horas: 1.04, observacao: '  ', horario2: '09:00', editadoPor: ' Coordenação ' },
    ...editado({ missao: 'Voo Local', horario: '07:30', horas: 1, observacao: null, horario2: '09:00', editada_por: 'Coordenação' })
  },
  { nome: 'o administrador edita o pedido', existentes: [pedido()], como: 'administrador', ...editado() },
  { nome: 'o gestor não edita pedidos', existentes: [pedido()], como: 'gestor', ...recusa('42501') },
  { nome: 'conta sem perfil não edita pedidos', existentes: [pedido()], como: 'semPerfil', ...recusa('42501') },
  // O pedido
  { nome: 'o pedido cancelado não é editado', existentes: [pedido({ cancelada: true })], como: 'operador', ...recusa('P0002') },
  { nome: 'o id que não existe: recusado', existentes: [pedido()], como: 'operador', editar: 'x', ...recusa('P0002') },
  {
    nome: 'o pedido de uma data que já passou não é editado, nem pela exceção', existentes: [pedido({ data: 'passada' })], como: 'operador',
    edicao: { excecao: true }, ...recusa('PT403', 'passada')
  },
  // Quem editou, o horário e a duração
  { nome: 'sem quem editou: recusado (editada_por)', existentes: [pedido()], como: 'operador', edicao: { editadoPor: '  ' }, ...recusa('22023', 'editada_por') },
  { nome: 'o horário fora do formato HH:MM: recusado (horario)', existentes: [pedido()], como: 'operador', edicao: { horario: '8:20' }, ...recusa('22023', 'horario') },
  { nome: 'a duração acima de 5 h: recusada (horas)', existentes: [pedido()], como: 'operador', edicao: { horas: 5.5 }, ...recusa('22023', 'horas') },
  { nome: 'sem a duração: recusada (horas)', existentes: [pedido()], como: 'operador', edicao: { horas: null }, ...recusa('22023', 'horas') },
  {
    nome: 'o Ground sem as horas: 1,5 h', existentes: [pedido()], como: 'operador', edicao: { missao: 'Ground C152', recurso: 'Sala Ground', horas: null },
    ...editado({ missao: 'Ground C152', recurso: 'Sala Ground', horas: 1.5 })
  },
  // O recurso, os horários fixos e a missão do curso
  { nome: 'sem recurso: recusado (recurso)', existentes: [pedido()], como: 'operador', edicao: { recurso: '  ' }, ...recusa('22023', 'recurso') },
  {
    nome: 'recurso que a missão não permite: recusado (recurso)', existentes: [pedido()], como: 'operador',
    edicao: { missao: 'Noturno', horario: '17:30', recurso: 'C152', horas: 4 }, ...recusa('22023', 'recurso')
  },
  {
    nome: 'Noturno fora das 17:30: recusado (horario)', existentes: [pedido()], como: 'operador',
    edicao: { missao: 'Noturno', horario: '16:20', recurso: 'C172', horas: 4 }, ...recusa('22023', 'horario')
  },
  {
    nome: 'Voo Solo às 06:30: aceito', existentes: [pedido()], como: 'operador', edicao: { missao: 'Voo Solo', horario: '06:30', recurso: 'PA-34', horas: 1 },
    ...editado({ missao: 'Voo Solo', horario: '06:30', recurso: 'PA-34', horas: 1 })
  },
  {
    nome: 'missão do curso que não existe: recusada (missao)', existentes: [pedido()], como: 'operador',
    edicao: { missaoDoCurso: IDS_DA_AGENDA.fora }, ...recusa('22023', 'missao')
  },
  {
    nome: 'missão do curso de outro tipo: recusada (missao)', existentes: [pedido()], como: 'operador',
    edicao: { missao: 'Voo Local', missaoDoCurso: IDS_DA_AGENDA.nav }, ...recusa('22023', 'missao')
  },
  {
    nome: 'a missão do curso: guardada no pedido', existentes: [pedido()], como: 'operador', edicao: { missaoDoCurso: IDS_DA_AGENDA.nav, horas: 3 },
    ...editado({ missao_do_curso: IDS_DA_AGENDA.nav, horas: 3 })
  },
  // A 2ª preferência e a lista de espera
  { nome: 'a 2ª preferência igual à 1ª: recusada (horario2)', existentes: [pedido()], como: 'operador', edicao: { horario2: '10:10' }, ...recusa('22023', 'horario2') },
  {
    nome: 'a 2ª preferência no Voo Solo: recusada (horario2)', existentes: [pedido()], como: 'operador',
    edicao: { missao: 'Voo Solo', horario: '06:30', recurso: 'C152', horas: 1, horario2: '08:20' }, ...recusa('22023', 'horario2')
  },
  {
    nome: 'a confirmação e a lista de espera juntas: recusadas (esperar)', existentes: [pedido()], como: 'operador',
    edicao: { confirmarLimite: true, esperar: true }, ...recusa('22023', 'esperar')
  },
  // O limite de voos locais no horário
  {
    nome: 'o 7º voo local sem a confirmação: recusado (locais)', existentes: [...locais(6), pedido()], como: 'secretaria',
    edicao: LOCAL, ...recusa('PT422', 'locais')
  },
  {
    nome: 'o 7º voo local confirmado: a confirmação fica registrada', existentes: [...locais(6), pedido()], como: 'operador',
    edicao: { ...LOCAL, confirmarLimite: true }, ...editado({ ...LOCAL, limite_confirmado: true })
  },
  {
    nome: 'o 7º voo local na lista de espera: editado sem a confirmação', existentes: [...locais(6), pedido()], como: 'operador',
    edicao: { ...LOCAL, esperar: true }, ...editado(LOCAL)
  },
  {
    nome: 'o 7º voo local já confirmado, no mesmo horário e na mesma missão: a confirmação fica',
    existentes: [...locais(6), pedido({ ...LOCAL, confirmado: true })], como: 'operador', edicao: LOCAL, ...editado({ ...LOCAL, limite_confirmado: true })
  },
  {
    nome: 'o 7º voo local já confirmado, noutra missão local: recusado sem nova confirmação (locais)',
    existentes: [...locais(6), pedido({ ...LOCAL, confirmado: true })], como: 'operador', edicao: { ...LOCAL, missao: 'TGL (TMA)' }, ...recusa('PT422', 'locais')
  },
  {
    nome: 'o voo local num horário com outros 5: aceito (o pedido não conta a si mesmo)',
    existentes: [...locais(5), pedido(LOCAL)], como: 'operador', edicao: LOCAL, ...editado(LOCAL)
  },
  {
    nome: 'com vaga no horário, a confirmação de antes sai',
    existentes: [...locais(5), pedido({ ...LOCAL, confirmado: true })], como: 'operador', edicao: { ...LOCAL, horario: '10:10' },
    ...editado({ ...LOCAL, horario: '10:10' })
  },
  {
    nome: 'o voo local confirmado que vira navegação: a confirmação sai',
    existentes: [...locais(6), pedido({ ...LOCAL, confirmado: true })], como: 'operador', edicao: { horario: '08:20' }, ...editado({ horario: '08:20' })
  },
  // O prazo e a exceção da coordenação
  { nome: 'fora do prazo, sem a exceção: recusado (prazo)', existentes: [pedido({ data: 'fechada' })], como: 'operador', ...recusa('PT403', 'prazo') },
  {
    nome: 'a secretaria não edita pela exceção da coordenação', existentes: [pedido({ data: 'fechada' })], como: 'secretaria',
    edicao: { excecao: true }, ...recusa('42501', 'excecao')
  },
  { nome: 'o operador edita fora do prazo pela exceção da coordenação', existentes: [pedido({ data: 'fechada' })], como: 'operador', edicao: { excecao: true }, ...editado() },
  // A aprovação de antes
  { nome: 'a aprovação de antes não muda com a edição', existentes: [pedido({ aprovada: true })], como: 'secretaria', ...editado({ aprovada: true }) }
];

// A edição como o backend do Supabase a manda (js/backends/supabase.js): os 12 argumentos da função, pelos nomes
export const argumentosDaEdicao = (id, e) => ({
  p_id: id, p_missao: e.missao, p_horario: e.horario, p_horas: e.horas, p_editada_por: e.editadoPor, p_observacao: e.observacao ?? null,
  p_excecao: Boolean(e.excecao), p_recurso: e.recurso ?? null, p_missao_do_curso: e.missaoDoCurso ?? null,
  p_confirmar_limite: Boolean(e.confirmarLimite), p_horario2: e.horario2 ?? null, p_esperar: Boolean(e.esperar)
});
