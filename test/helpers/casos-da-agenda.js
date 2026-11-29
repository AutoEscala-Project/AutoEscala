// Os casos do registro de um pedido da agenda (o recurso, a missão do curso e a confirmação do 7º voo local, da migração
// 20261127100000_missao_do_curso_e_limite_do_pedido; a 2ª preferência e a lista de espera, da 20261129100000_aprovacao_dos_pedidos,
// pela função de 16 argumentos, a que o app chama), os mesmos no banco e nas três cópias das regras dele em JavaScript:
// - no banco, cada caso é uma verificação de supabase/tests/database/agenda-missao-do-curso.test.sql, de
//   agenda-locais.test.sql ou de agenda-preferencias.test.sql, com o nome do caso na descrição
//   (test/unit/espelho-do-banco.test.js confere);
// - no app, o modo local (js/backends/local.js), o servidor falso dos testes de ponta a ponta (test/e2e/falso/agenda.js)
//   e o cliente falso de test/unit/backend-supabase.test.js recebem os mesmos dados.
// Cada caso parte da agenda com `locais` voos locais (Voo Local no C152) às 08:20 da data e do programa do curso ZZ1 (logo
// abaixo), e registra um pedido (o que o formulário manda: o recurso, a missão do curso, a confirmação, a 2ª preferência,
// a aprovação e a lista de espera). Recusado: o código do erro e o campo (a dica do servidor). Aceito: o que fica guardado
// (as horas, o recurso, a missão do curso, se a confirmação do limite foi registrada e a 2ª preferência).
// As regras que os casos fixam, nesta ordem (depois de quem pode, do horário específico e da duração, como na função de 11):
// - o recurso é obrigatório e é um dos que a missão permite, com as horas (o Ground, sempre 1,5 h): 22023, recurso;
// - o Noturno sai às 17:30 e o Voo Solo, às 06:30: 22023, horario;
// - a missão do curso existe, está no programa (nem ela nem a fase dela foram retiradas) e é do tipo do pedido: 22023,
//   missao. O recurso dela não é comparado com o do pedido, nem o curso dela com o do aluno;
// - a 2ª preferência é outro horário HH:MM, diferente do 1º, e nunca no Noturno ou no Voo Solo (22023, horario2); o limite
//   de voos locais conta só o 1º horário;
// - a confirmação do 7º voo local e a lista de espera juntas são recusadas (22023, esperar);
// - o 7º voo local no mesmo horário só com a confirmação ou na lista de espera (sem nenhuma, PT422, locais); com 6 ou mais,
//   a confirmação fica registrada (quem e quando), e a lista de espera registra o pedido sem nada a mais (quem espera é o
//   motor); com menos, ou noutra missão, nenhuma das duas registra nada.

const id = (grupo, n) => `00000000-0000-4000-${grupo}-${String(n).padStart(12, '0')}`;

export const IDS_DA_AGENDA = Object.freeze({
  fase: id('9101', 1), faseRetirada: id('9101', 2),
  nav: id('9102', 1), local: id('9102', 2), retirada: id('9102', 3), daFaseRetirada: id('9102', 4), fora: id('9102', 9)
});
const I = IDS_DA_AGENDA;

// O curso dos casos no formato guardado (o de programa_do_curso, como o modo local e o servidor falso o têm)
const missao = (mid, fase, codigo, mis, eq, nb, ordem, marcas = {}) => ({
  id: mid, fase, codigo, nome: codigo, mis, eq, nb, ordem, regra: 'ordem', requer: [], dispensada: false, avaliacao: false, removida: false, ...marcas
});
export const CURSO_DOS_CASOS = Object.freeze({
  sigla: 'ZZ1', nome: 'Curso dos casos da agenda', ordem: 9, ativo: true, versao: 1,
  fases: [
    { id: I.fase, nome: 'Fase 1', modulo: null, ordem: 0, regra: 'ordem', requer: [], removida: false },
    { id: I.faseRetirada, nome: 'Fase 2', modulo: null, ordem: 1, regra: 'ordem', requer: [], removida: true }
  ],
  missoes: [
    missao(I.nav, I.fase, 'NAV-150NM', 'Navegação', 'C152', 3, 0),
    missao(I.local, I.fase, 'LOC-01', 'Voo Local', 'C152', 1, 1),
    missao(I.retirada, I.fase, 'RET-01', 'Voo Local', 'C152', 1, 2, { removida: true }),
    missao(I.daFaseRetirada, I.faseRetirada, 'FR-01', 'Voo Local', 'C152', 1, 0)
  ]
});

// A data dos casos (uma segunda-feira no prazo para o relógio dos testes, 10/11/2026 12:00) e o pedido de base
export const DATA_DOS_CASOS = '2026-11-16';
export const pedidoDosCasos = (extra = {}) => ({
  data: DATA_DOS_CASOS, aluno: 1000, aluno_nome: 'Aluno 1000', missao: 'Navegação', janela: 'horario', horario: '08:20', horas: 1,
  registrado_por: 'Maria', observacao: null, excecao: false, recurso: 'C152', missaoDoCurso: null, confirmarLimite: false,
  horario2: null, aprovar: false, esperar: false, ...extra
});
// Um dos voos locais que já estão na agenda antes do caso
export const localDosCasos = n => pedidoDosCasos({ aluno: 2000 + n, missao: 'Voo Local' });

const aceito = (registrado = {}) => ({ registrado: { horas: 1, recurso: 'C152', missao_do_curso: null, limite_confirmado: false, horario2: null, ...registrado } });
const recusado = (code, campo) => ({ erro: { code, campo } });

export const CASOS_DA_AGENDA = [
  { nome: 'sem recurso: recusado (recurso)', pedido: { recurso: null }, ...recusado('22023', 'recurso') },
  { nome: 'recurso em branco: recusado (recurso)', pedido: { recurso: '  ' }, ...recusado('22023', 'recurso') },
  { nome: 'recurso que a missão não permite: recusado (recurso)', pedido: { missao: 'Noturno', horario: '17:30', recurso: 'C152' }, ...recusado('22023', 'recurso') },
  { nome: 'Ground fora da Sala Ground: recusado (recurso)', pedido: { missao: 'Ground C152', recurso: 'C152' }, ...recusado('22023', 'recurso') },
  { nome: 'Ground sem as horas: 1,5 h', pedido: { missao: 'Ground C152', recurso: 'Sala Ground', horas: null }, ...aceito({ horas: 1.5, recurso: 'Sala Ground' }) },
  { nome: 'Noturno fora das 17:30: recusado (horario)', pedido: { missao: 'Noturno', horario: '16:20', recurso: 'C172', horas: 4 }, ...recusado('22023', 'horario') },
  { nome: 'Noturno às 17:30: aceito', pedido: { missao: 'Noturno', horario: '17:30', recurso: 'C172', horas: 4 }, ...aceito({ horas: 4, recurso: 'C172' }) },
  { nome: 'Voo Solo fora das 06:30: recusado (horario)', pedido: { missao: 'Voo Solo', horario: '08:20' }, ...recusado('22023', 'horario') },
  { nome: 'Voo Solo às 06:30 no PA-34: aceito', pedido: { missao: 'Voo Solo', horario: '06:30', recurso: 'PA-34' }, ...aceito({ recurso: 'PA-34' }) },
  { nome: 'missão do curso que não existe: recusada (missao)', pedido: { missaoDoCurso: I.fora }, ...recusado('22023', 'missao') },
  { nome: 'missão do curso retirada do programa: recusada (missao)', pedido: { missao: 'Voo Local', missaoDoCurso: I.retirada }, ...recusado('22023', 'missao') },
  { nome: 'missão do curso numa fase retirada: recusada (missao)', pedido: { missao: 'Voo Local', missaoDoCurso: I.daFaseRetirada }, ...recusado('22023', 'missao') },
  { nome: 'missão do curso de outro tipo: recusada (missao)', pedido: { missao: 'Voo Local', missaoDoCurso: I.nav }, ...recusado('22023', 'missao') },
  { nome: 'missão do curso: guardada no pedido', pedido: { missaoDoCurso: I.nav, horas: 3 }, ...aceito({ horas: 3, missao_do_curso: I.nav }) },
  { nome: 'missão do curso noutro recurso: aceita', pedido: { missaoDoCurso: I.nav, recurso: 'PA-34', horario: '07:30' }, ...aceito({ recurso: 'PA-34', missao_do_curso: I.nav }) },
  { nome: 'o 7º voo local sem a confirmação: recusado (locais)', locais: 6, pedido: { missao: 'Voo Local' }, ...recusado('PT422', 'locais') },
  { nome: 'o 7º voo local confirmado: registrado com quem confirmou', locais: 6, pedido: { missao: 'TGL (TMA)', confirmarLimite: true }, ...aceito({ limite_confirmado: true }) },
  { nome: 'a confirmação com vaga: nada registrado', locais: 5, pedido: { missao: 'Voo Local', confirmarLimite: true }, ...aceito() },
  { nome: 'a confirmação noutra missão: nada registrado', locais: 6, pedido: { missao: 'Navegação', confirmarLimite: true }, ...aceito() },
  { nome: 'o 7º voo local noutro horário: aceito', locais: 6, pedido: { missao: 'Voo Local', horario: '10:10' }, ...aceito() },
  // A lista de espera (U3)
  { nome: 'o 7º voo local na lista de espera: registrado sem nada a mais', locais: 6, pedido: { missao: 'Voo Local', esperar: true }, ...aceito() },
  { nome: 'a confirmação e a lista de espera juntas: recusadas (esperar)', locais: 6, pedido: { missao: 'Voo Local', confirmarLimite: true, esperar: true }, ...recusado('22023', 'esperar') },
  { nome: 'a lista de espera com vaga: nada registrado', locais: 5, pedido: { missao: 'Voo Local', esperar: true }, ...aceito() },
  // A 2ª preferência (U1)
  { nome: 'a 2ª preferência: guardada no pedido', pedido: { horario2: '10:10' }, ...aceito({ horario2: '10:10' }) },
  { nome: 'a 2ª preferência igual à 1ª: recusada (horario2)', pedido: { horario2: '08:20' }, ...recusado('22023', 'horario2') },
  { nome: 'a 2ª preferência fora do formato HH:MM: recusada (horario2)', pedido: { horario2: '8:20' }, ...recusado('22023', 'horario2') },
  { nome: 'a 2ª preferência no Noturno: recusada (horario2)', pedido: { missao: 'Noturno', horario: '17:30', recurso: 'C172', horas: 4, horario2: '16:20' }, ...recusado('22023', 'horario2') },
  { nome: 'a 2ª preferência num horário com 6 voos locais: aceita (o limite conta o 1º)', locais: 6, pedido: { missao: 'Voo Local', horario: '10:10', horario2: '08:20' }, ...aceito({ horario2: '08:20' }) }
];

// Os casos da chave do registro (a migração 20261201100000_chave_do_registro, #125), verificações de
// supabase/tests/database/agenda-chave.test.sql. Cada passo é de uma conta (a secretaria, sem como) e:
// - registra o pedido de base com as diferenças dele e a chave ('A' ou 'B'; sem ela, null). Aceito: devolve diz de qual
//   pedido é o id (1, o 1º registrado; um repetido é o id de um que já existe). Recusado: o erro;
// - ou aprova, retira a aprovação ou cancela o pedido de número n.
// total: quantos pedidos ficam. contas: o caso precisa de duas contas (o modo local não as tem).
const CHAVES = Object.freeze({ A: id('9103', 1), B: id('9103', 2) });
export const pedidoDaChave = passo => pedidoDosCasos({ ...passo.pedido, chave: passo.chave ? CHAVES[passo.chave] : null });
const outros = (nome, primeiro, pedido) => ({
  nome, passos: [{ chave: 'A', pedido: primeiro, devolve: 1 }, { chave: 'A', pedido: { ...primeiro, ...pedido }, ...recusado('PT409', 'chave') }], total: 1
});
export const CASOS_DA_CHAVE = [
  { nome: 'a chave repetida: o id do mesmo pedido, sem outro', passos: [{ chave: 'A', devolve: 1 }, { chave: 'A', devolve: 1 }], total: 1 },
  { nome: 'chaves diferentes: dois pedidos iguais', passos: [{ chave: 'A', devolve: 1 }, { chave: 'B', devolve: 2 }, { chave: 'A', devolve: 1 }], total: 2 },
  { nome: 'sem a chave: dois pedidos iguais', passos: [{ devolve: 1 }, { devolve: 2 }], total: 2 },
  { nome: 'a chave repetida com o horário cheio: o id do mesmo pedido, sem a confirmação', passos: [
    ...[1, 2, 3, 4, 5].map(n => ({ pedido: { missao: 'Voo Local', aluno: 2000 + n }, devolve: n })),
    { chave: 'A', pedido: { missao: 'Voo Local' }, devolve: 6 }, { chave: 'A', pedido: { missao: 'Voo Local' }, devolve: 6 },
    { chave: 'B', pedido: { missao: 'Voo Local' }, ...recusado('PT422', 'locais') }
  ], total: 6 },
  { nome: 'a chave repetida com os textos e as horas a arrumar: o id do mesmo pedido', passos: [
    { chave: 'A', pedido: { observacao: ' de manhã ', registrado_por: ' Maria ', horas: 1.04 }, devolve: 1 },
    { chave: 'A', pedido: { observacao: 'de manhã' }, devolve: 1 }
  ], total: 1 },
  { nome: 'a chave repetida de um Ground, sem as horas: o id do mesmo pedido', passos: [
    { chave: 'A', pedido: { missao: 'Ground C152', recurso: 'Sala Ground', horas: 3 }, devolve: 1 },
    { chave: 'A', pedido: { missao: 'Ground C152', recurso: 'Sala Ground', horas: null }, devolve: 1 }
  ], total: 1 },
  { nome: 'a recusa não gasta a chave: o pedido corrigido é registrado', passos: [
    { chave: 'A', pedido: { horario2: '08:20' }, ...recusado('22023', 'horario2') }, { chave: 'A', devolve: 1 }
  ], total: 1 },
  outros('a chave repetida com outro aluno: recusada (chave)', {}, { aluno: 1001 }),
  outros('a chave repetida com outra data: recusada (chave)', {}, { data: '2026-11-17' }),
  outros('a chave repetida com outra missão: recusada (chave)', {}, { missao: 'Voo Local' }),
  outros('a chave repetida com outro recurso: recusada (chave)', {}, { recurso: 'C172' }),
  outros('a chave repetida com outro horário: recusada (chave)', {}, { horario: '10:10' }),
  outros('a chave repetida com a 2ª preferência: recusada (chave)', {}, { horario2: '10:10' }),
  outros('a chave repetida sem a 2ª preferência: recusada (chave)', { horario2: '10:10' }, { horario2: null }),
  outros('a chave repetida com a missão do curso: recusada (chave)', {}, { missaoDoCurso: I.nav }),
  outros('a chave repetida com outra duração: recusada (chave)', {}, { horas: 2 }),
  outros('a chave repetida sem a duração: recusada (chave)', {}, { horas: null }),
  outros('a chave repetida com outra observação: recusada (chave)', {}, { observacao: 'outra' }),
  outros('a chave repetida anotada por outra pessoa: recusada (chave)', {}, { registrado_por: 'João' }),
  { nome: 'a chave de um pedido cancelado: recusada (chave)', passos: [{ chave: 'A', devolve: 1 }, { cancelar: 1 }, { chave: 'A', ...recusado('PT409', 'chave') }], total: 1 },
  { nome: 'a chave repetida do operador que aprova: o id do mesmo pedido', passos: [
    { como: 'operador', chave: 'A', pedido: { aprovar: true }, devolve: 1 }, { como: 'operador', chave: 'A', pedido: { aprovar: true }, devolve: 1 }
  ], total: 1 },
  { nome: 'a chave de um pedido que aguarda, agora com a aprovação: recusada (chave)', passos: [
    { como: 'operador', chave: 'A', devolve: 1 }, { como: 'operador', chave: 'A', pedido: { aprovar: true }, ...recusado('PT409', 'chave') }
  ], total: 1 },
  { nome: 'a chave de um pedido que alguém aprovou: recusada (chave)', passos: [
    { como: 'operador', chave: 'A', devolve: 1 }, { como: 'operador', aprovar: 1 }, { como: 'operador', chave: 'A', ...recusado('PT409', 'chave') }
  ], total: 1 },
  { nome: 'a chave de um pedido de aprovação retirada: recusada (chave)', passos: [
    { como: 'operador', chave: 'A', pedido: { aprovar: true }, devolve: 1 }, { como: 'operador', retirar: 1 },
    { como: 'operador', chave: 'A', pedido: { aprovar: true }, ...recusado('PT409', 'chave') }
  ], total: 1 },
  { nome: 'a chave de outra conta: recusada (chave)', contas: true, passos: [
    { como: 'operador', chave: 'A', devolve: 1 }, { como: 'secretaria', chave: 'A', ...recusado('PT409', 'chave') }
  ], total: 1 },
  { nome: 'quem não registra pedidos não usa a chave', contas: true, passos: [
    { como: 'secretaria', chave: 'A', devolve: 1 }, { como: 'gestor', chave: 'A', ...recusado('42501', null) }
  ], total: 1 }
];

// O pedido como o backend do Supabase o manda (js/backends/supabase.js): os 17 argumentos da função, pelos nomes
export const argumentosDoBanco = p => ({
  p_data: p.data, p_aluno: p.aluno, p_aluno_nome: p.aluno_nome, p_missao: p.missao, p_janela: p.janela, p_horario: p.horario, p_horas: p.horas,
  p_registrado_por: p.registrado_por, p_observacao: p.observacao ?? null, p_excecao: Boolean(p.excecao), p_recurso: p.recurso ?? null,
  p_missao_do_curso: p.missaoDoCurso ?? null, p_confirmar_limite: Boolean(p.confirmarLimite),
  p_horario2: p.horario2 ?? null, p_aprovar: Boolean(p.aprovar), p_esperar: Boolean(p.esperar),
  p_chave: p.chave ?? null
});
// O que fica guardado de um pedido aceito, como os casos o dizem
export const guardadoDoCaso = s => ({
  horas: s.horas === null ? null : +s.horas, recurso: s.recurso, missao_do_curso: s.missao_do_curso ?? null,
  limite_confirmado: Boolean(s.limite_confirmado_por) && Boolean(s.limite_confirmado_em), horario2: s.horario2 ?? null
});
