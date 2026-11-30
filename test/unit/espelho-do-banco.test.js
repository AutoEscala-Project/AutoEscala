// O banco espelha o app. O pgTAP (supabase/tests/database) não roda no CI, então este teste confere o que as duas
// pontas precisam ter igual: a lista de tipos de missão e recursos da migração dos cursos (missao_e_recurso_validos) é a
// de js/config.js (MIS), o formato dos cursos (formato_dos_cursos) é o FORMATO_DOS_CURSOS do app, um passo do formato
// que o app grava (os dois em js/migracoes.js), os trechos do Noturno são os de js/config.js (NOTURNO), cada caso da
// gravação dos programas (test/helpers/casos-do-programa.js) é uma verificação de supabase/tests/database/cursos.test.sql,
// com os mesmos dados, e cada erro que a gravação devolve tem um caso.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { MIS, GROUND_EQ_TYPE, GROUND_DURATION_H, DURACAO_MAXIMA_H, NOTURNO, MISSOES_LOCAIS, LIMITE_DE_VOOS_LOCAIS, MATRICULA as MATRICULA_DO_APP } from '../../js/config.js';
import { RECURSO_DO_PEDIDO, HORARIOS_FIXOS, FUSO_DO_AEROCLUBE } from '../../js/agenda.js';
import { horariosDaMissao } from '../../js/horarios.js';
import { hm } from '../../js/format.js';
import { CASOS_DA_AGENDA, CASOS_DA_CHAVE } from '../helpers/casos-da-agenda.js';
import { CASOS_DAS_SOLICITACOES } from '../helpers/casos-das-solicitacoes.js';
import { CASOS_DOS_IMPORTADOS } from '../helpers/casos-dos-importados.js';
import { ESQUEMA, FORMATO_DOS_CURSOS, migrarCadastro, antesDosCursosProprios } from '../../js/migracoes.js';
import { CASOS_DO_PROGRAMA, PROGRAMA, NOTURNO_EM_TRECHOS } from '../helpers/casos-do-programa.js';
import { LIMITE_DO_EXIGE, ID_DA_HABILITACAO } from '../../js/programa.js';
import { HABILITACOES } from '../../js/habilitacoes.js';
import { CAMPOS_PESSOAIS, LIMITE_DO_NOME_COMPLETO } from '../../js/dados-pessoais.js';
import { CASOS_DOS_DADOS_PESSOAIS, QUEM_GRAVA_OS_DADOS_PESSOAIS } from '../helpers/casos-dos-dados-pessoais.js';
import { TIPOS_DE_VALOR, TIPOS_GRAVADOS, ATIVIDADES, LIMITE_DE_CENTAVOS, VALE_DE_MINIMO, VALE_DE_MAXIMO, VALORES_POR_GRAVACAO, INVA_PADRAO, RECUSAS_DOS_VALORES } from '../../js/valor.js';
import { CASOS_DOS_VALORES, QUEM_LE_E_GRAVA_OS_VALORES } from '../helpers/casos-dos-valores.js';
import { CASOS_DA_EDICAO } from '../helpers/casos-da-edicao.js';

const ler = caminho => readFileSync(new URL(`../../${caminho}`, import.meta.url), 'utf8');
const MIGRACAO = ler('supabase/migrations/20261117200000_cursos_e_missoes.sql');
const TESTE_DO_BANCO = ler('supabase/tests/database/cursos.test.sql');

// Uma função da migração, da criação até o fim do corpo (sem o $$; final)
function funcaoDaMigracao(nome) {
  const inicio = MIGRACAO.indexOf(`create function public.${nome}(`);
  assert.ok(inicio >= 0, `a migração cria ${nome}`);
  return MIGRACAO.slice(inicio, MIGRACAO.indexOf('$$;', inicio));
}

// A lista da função, linha a linha: o tipo de missão, os recursos e, no Ground, as horas
function listaDoBanco() {
  const corpo = funcaoDaMigracao('missao_e_recurso_validos');
  const tipos = [...corpo.matchAll(/^\s*when '([^']+)' then p_eq (?:= '([^']+)'|in \(([^)]*)\))(?: and p_nb = ([\d.]+))?$/gm)]
    .map(([, mis, um, varios, horas]) => ({
      mis,
      eq: um ? [um] : [...varios.matchAll(/'([^']+)'/g)].map(r => r[1]),
      horas: horas === undefined ? null : Number(horas)
    }));
  assert.equal(tipos.length, (corpo.match(/\bwhen '/g) || []).length, 'cada linha da lista no formato conhecido');
  return { corpo, tipos };
}

// O texto de uma função pg_temp de cursos.test.sql que devolve um jsonb fixo
function literalDoTeste(funcao) {
  const r = new RegExp(`create function pg_temp\\.${funcao}\\(\\)[\\s\\S]*?select '([\\s\\S]*?)'::jsonb`).exec(TESTE_DO_BANCO);
  assert.ok(r, `cursos.test.sql tem pg_temp.${funcao}()`);
  return JSON.parse(r[1]);
}

describe('O banco espelha o app', () => {
  it('missao_e_recurso_validos tem os tipos de missão de MIS, na mesma ordem, com os mesmos recursos', () => {
    const { tipos } = listaDoBanco();
    assert.deepEqual(tipos.map(t => t.mis), Object.keys(MIS));
    for (const t of tipos) assert.deepEqual(t.eq, MIS[t.mis].eq, t.mis);
  });

  it('o Ground é na Sala Ground, com 1,5 h; as horas vão até 5', () => {
    const { corpo, tipos } = listaDoBanco();
    for (const t of tipos) {
      if (MIS[t.mis].isGround) {
        assert.deepEqual(t.eq, [GROUND_EQ_TYPE], t.mis);
        assert.equal(t.horas, GROUND_DURATION_H, t.mis);
      } else {
        assert.equal(t.horas, null, `${t.mis}: as horas só são fixas no Ground`);
      }
    }
    assert.match(corpo, new RegExp(`else false end and p_nb > 0 and p_nb <= ${DURACAO_MAXIMA_H}\\s*$`));
  });

  // A coluna (a regra da tabela) e a gravação (public.gravar_programa) aceitam os trechos do Noturno do app, e só no tipo
  // Noturno
  it('os trechos do Noturno da migração são os de NOTURNO, só no tipo Noturno', () => {
    const listas = [...MIGRACAO.matchAll(/trecho'?\s+(?:not\s+)?in\s+\(([^)]*)\)/g)].map(r => [...r[1].matchAll(/'([^']+)'/g)].map(x => x[1]));
    assert.equal(listas.length, 2, 'a regra da tabela e a gravação');
    for (const lista of listas) assert.deepEqual(lista, Object.keys(NOTURNO.trechos));
    assert.match(MIGRACAO, /check \(trecho is null or \(trecho in \([^)]*\) and tipo_de_missao = 'Noturno'\)\)/);
    assert.match(funcaoDaMigracao('gravar_programa'), /e ->> 'mis' <> 'Noturno'/);
  });

  // O formato dos cursos é um número só em cada ponta: a função da migração (imutável e interna: só as funções da
  // migração a chamam) e a constante de js/migracoes.js (que os casos também usam). Um aumento é uma linha em cada
  it('formato_dos_cursos() devolve o FORMATO_DOS_CURSOS do app, imutável e fora do alcance da API', () => {
    const corpo = funcaoDaMigracao('formato_dos_cursos');
    const r = new RegExp(String.raw`^create function public\.formato_dos_cursos\(\)\s+returns integer\s+language sql\s+immutable\s+`
      + String.raw`set search_path = ''\s+as \$\$\s+select (\d+)\s*$`).exec(corpo);
    assert.ok(r, 'uma função sql imutável que devolve um número');
    assert.equal(Number(r[1]), FORMATO_DOS_CURSOS);
    assert.match(MIGRACAO, /^revoke execute on function public\.formato_dos_cursos\(\) from public, anon, authenticated;$/m);
    assert.doesNotMatch(MIGRACAO, /grant execute on function public\.formato_dos_cursos/);
  });

  // O formato dos cursos é um passo de js/migracoes.js, e o app grava nele ou num formato depois dele: o cadastro de
  // antes passa pelo passo (sem ele, migrarCadastro quebra), e o regravado já não espera a conversão. Se outro formato
  // chega antes com o mesmo número (o main, numa fusão), o passo dos cursos é renumerado, junto com esta constante e a
  // função do banco: com o cadastro já gravado no número do outro, importar_cursos não traria nada, nunca
  it('o formato dos cursos é um passo do formato que o app grava, e o cadastro de antes passa por ele', () => {
    assert.ok(ESQUEMA >= FORMATO_DOS_CURSOS, `o app grava o formato ${ESQUEMA}: o formato dos cursos (${FORMATO_DOS_CURSOS}) não pode vir depois dele`);
    const antes = { nid: 1000, ins: [], stu: [], esquema: FORMATO_DOS_CURSOS - 1 };
    assert.equal(antesDosCursosProprios(antes), true);
    const regravado = migrarCadastro(antes);
    assert.equal(regravado.esquema, ESQUEMA);
    assert.equal(antesDosCursosProprios(regravado), false);
  });

  // O formato do cadastro (esquema_do_conteudo, direto ou na variável que recebe o valor dele) só é comparado com
  // formato_dos_cursos(), nunca com um número: o número fica só na função. A expressão confere as comparações, mesmo
  // em duas linhas; cada linha que lê o formato confere o resto: uma comparação a mais escrita de outro jeito
  // (coalesce, entre parênteses, o campo "esquema" direto) ou uma conta com a função (formato_dos_cursos() - 1)
  it('a migração compara o formato do cadastro com formato_dos_cursos(), sem nenhum número', () => {
    const formato = String.raw`(?:public\.)?esquema_do_conteudo\([^()]*\)|\bv_esquema\b`;
    const operador = '<=|>=|<>|!=|=|<|>';
    const comparacao = new RegExp(String.raw`(?:${formato})\s*(?:${operador})\s*([\w.]+(?:\(\))?)`, 'g');
    const comparacoes = [...MIGRACAO.matchAll(comparacao)].map(r => r[1]);
    assert.ok(comparacoes.length >= 2, 'salvar_curso e importar_cursos comparam o formato do cadastro');
    assert.deepEqual(comparacoes.filter(outro => outro !== 'public.formato_dos_cursos()'), []);
    assert.doesNotMatch(MIGRACAO, new RegExp(String.raw`\d\s*(?:${operador})\s*(?:${formato})`), 'nem com o número à esquerda');
    const comNumero = MIGRACAO.split('\n').map(l => l.replace(/--.*$/, '')).filter(l => /esquema/i.test(l) && /(?<![\w.])\d/.test(l));
    assert.deepEqual(comNumero, [], 'nenhum número na linha que lê o formato do cadastro (fora dos comentários)');
  });

  it('cada caso da gravação dos programas é uma verificação de cursos.test.sql (o nome é a descrição)', () => {
    const nomes = CASOS_DO_PROGRAMA.map(c => c.nome);
    assert.equal(new Set(nomes).size, nomes.length, 'sem nomes repetidos');
    for (const nome of nomes) assert.ok(!nome.includes("'"), `${nome}: sem aspas simples (o texto igual no SQL)`);
    assert.deepEqual(nomes.filter(nome => !TESTE_DO_BANCO.includes(`'${nome}');`)), []);
  });

  it('cursos.test.sql grava os mesmos programas dos casos', () => {
    assert.deepEqual(literalDoTeste('programa'), PROGRAMA);
    assert.deepEqual(literalDoTeste('noturno'), NOTURNO_EM_TRECHOS);
    assert.deepEqual(literalDoTeste('legado'), CASOS_DO_PROGRAMA.find(c => c.importar).importar.programas);
  });

  // O papel (42501) é do backend, e não da regra da gravação; o curso que não existe num resultado (23514, sem dica) é de
  // registrar_resultado, que o app confere em validarRegistro
  it('cada código de erro da migração, com a dica, tem um caso, e nenhum caso espera um erro que a migração não dá', () => {
    const chave = (code, campo) => (campo ? `${code} ${campo}` : code);
    // Com a gravação recriada pela migração do que a missão exige do INVA (20261127110000)
    const migracoes = `${MIGRACAO}\n${ler('supabase/migrations/20261127110000_habilitacoes_da_missao_do_curso.sql')}`;
    const recusas = [...migracoes.matchAll(/errcode = '(\w+)'(?:, hint = '(\w+)')?/g)];
    assert.equal(recusas.length, (migracoes.match(/\braise exception\b/g) || []).length, 'cada recusa com o código no formato conhecido');
    const doBanco = new Set(recusas.map(([, code, campo]) => chave(code, campo)));
    const dosCasos = new Set(CASOS_DO_PROGRAMA.filter(c => c.erro).map(c => chave(c.erro.code, c.erro.campo)));
    const foraDaRegra = ['42501', '23514'];
    assert.deepEqual([...doBanco].filter(k => !foraDaRegra.includes(k) && !dosCasos.has(k)).sort(), [], 'erros sem caso');
    assert.deepEqual([...dosCasos].filter(k => !doBanco.has(k)), [], 'casos com um erro que a migração não dá');
  });
});

// O que a missão do curso exige do INVA (F1d, migração 20261127110000): a coluna e a gravação (public.gravar_programa,
// recriada nela) conferem o formato que o app confere, e a gravação de antes continua inteira, com a lista a mais
describe('O banco espelha o app: o que a missão do curso exige do INVA', () => {
  const EXIGE = ler('supabase/migrations/20261127110000_habilitacoes_da_missao_do_curso.sql');
  const corpo = (texto, nome, criar = 'create or replace function') => {
    const inicio = texto.indexOf(`${criar} public.${nome}(`);
    assert.ok(inicio >= 0, `${criar} ${nome}`);
    return texto.slice(inicio, texto.indexOf('$$;', inicio));
  };
  const recusas = texto => [...texto.matchAll(/raise exception '([^']*)'[^;]*?errcode = '(\w+)'(?:, hint = '(\w+)')?/g)].map(([, msg, code, campo]) => `${code} ${campo || ''} ${msg}`);

  it('o formato da lista é o do app: até LIMITE_DO_EXIGE ids, cada um em ID_DA_HABILITACAO; os ids do registro cabem nele', () => {
    const valido = corpo(EXIGE, 'exige_da_missao_valido', 'create function');
    assert.match(valido, new RegExp(`cardinality\\(p_exige\\) <= ${LIMITE_DO_EXIGE}\\b`));
    assert.ok(valido.includes(`'${ID_DA_HABILITACAO.source}'`), 'a mesma expressão do app na tabela');
    const gravar = corpo(EXIGE, 'gravar_programa');
    assert.match(gravar, new RegExp(`jsonb_array_length\\(e -> 'exige'\\) > ${LIMITE_DO_EXIGE}\\b`));
    assert.ok(gravar.includes(`'${ID_DA_HABILITACAO.source}'`), 'a mesma expressão do app na gravação');
    assert.match(EXIGE, /add constraint missoes_do_curso_exige check \(public\.exige_da_missao_valido\(exige\)\)/);
    assert.match(EXIGE, /add column exige text\[\] not null default '\{\}'/);
    for (const { id } of HABILITACOES) assert.match(id, ID_DA_HABILITACAO, id);
  });

  it('a gravação recriada recusa o mesmo que a de antes, mais a lista exige (22023, exige), e a leitura devolve a lista', () => {
    const antes = recusas(corpo(MIGRACAO, 'gravar_programa', 'create function'));
    const depois = recusas(corpo(EXIGE, 'gravar_programa'));
    assert.deepEqual(depois.filter(r => !r.startsWith('22023 exige ')), antes);
    assert.equal(depois.filter(r => r.startsWith('22023 exige ')).length, 1);
    const ler = corpo(EXIGE, 'programa_do_curso');
    assert.match(ler, /'exige', to_jsonb\(m\.exige\)/);
    assert.deepEqual(ler.replace(", 'exige', to_jsonb(m.exige)", '').replace('create or replace function', 'create function'), corpo(MIGRACAO, 'programa_do_curso', 'create function'));
  });

  it('cada recusa da migração tem um caso, com a dica', () => {
    const doBanco = new Set([...EXIGE.matchAll(/errcode = '(\w+)'(?:, hint = '(\w+)')?/g)].map(([, code, campo]) => `${code} ${campo}`));
    const dosCasos = new Set(CASOS_DO_PROGRAMA.filter(c => c.erro).map(c => `${c.erro.code} ${c.erro.campo}`));
    assert.ok(doBanco.has('22023 exige'));
    assert.deepEqual([...doBanco].filter(k => !dosCasos.has(k)), []);
  });
});

// O pedido com o recurso (a função de 11 argumentos) é a de 10, a que continua para as abas abertas, com o recurso a mais:
// as mesmas regras (quem pode, o horário, a duração, os 6 locais, o prazo e a exceção), na mesma ordem
describe('O banco espelha o app: o recurso do pedido da agenda', () => {
  const COM_RECURSO = ler('supabase/migrations/20261125230000_agenda_com_recurso.sql');
  const DE_ANTES = ler('supabase/migrations/20261114230012_agenda_limite_de_locais.sql');
  const funcao = texto => texto.slice(texto.indexOf('function public.registrar_solicitacao('), texto.indexOf('$$;'));
  const ASSINATURA = 'date, integer, text, text, text, text, numeric, text, text, boolean';

  it('o formato do recurso é o do app', () => {
    const [, formato] = /recurso ~ '([^']+)'/.exec(COM_RECURSO);
    assert.equal(formato, RECURSO_DO_PEDIDO.source);
  });

  it('a função nova é a de antes, só com o recurso a mais, e a de antes fica', () => {
    const nova = funcao(COM_RECURSO)
      .replace('p_excecao boolean,\n  p_recurso text\n', 'p_excecao boolean\n')
      .replace('horas, recurso, observacao', 'horas, observacao')
      .replace("v_horas, nullif(trim(p_recurso), ''), nullif(", 'v_horas, nullif(');
    assert.equal(nova, funcao(DE_ANTES));
    assert.doesNotMatch(COM_RECURSO, /drop function|create or replace/);
  });

  it('só quem está conectado chama a função nova', () => {
    assert.ok(COM_RECURSO.includes(`revoke execute on function public.registrar_solicitacao(${ASSINATURA}, text) from public, anon;`));
    assert.ok(COM_RECURSO.includes(`grant execute on function public.registrar_solicitacao(${ASSINATURA}, text) to authenticated;`));
  });
});

// A função de 13 argumentos (a migração #0b): a de 11 com a missão do curso e a confirmação do 7º voo local; os horários
// fixos, a lista dos voos locais e o limite são os do app, e cada caso de test/helpers/casos-da-agenda.js é uma
// verificação do banco
describe('O banco espelha o app: a missão do curso e o limite do pedido da agenda', () => {
  const MIGRACAO_0B = ler('supabase/migrations/20261127100000_missao_do_curso_e_limite_do_pedido.sql');
  const TESTES = ['agenda-missao-do-curso', 'agenda-locais', 'agenda-preferencias'].map(nome => ler(`supabase/tests/database/${nome}.test.sql`)).join('\n');
  const ASSINATURA = 'date, integer, text, text, text, text, numeric, text, text, boolean, text, uuid, boolean';
  const corpo = MIGRACAO_0B.slice(MIGRACAO_0B.indexOf('create function public.registrar_solicitacao('), MIGRACAO_0B.indexOf('$$;'));

  it('o Noturno às 17:30 e o Voo Solo às 06:30, como os horários da missão no app', () => {
    const fixos = Object.fromEntries([...corpo.matchAll(/p_missao = '([^']+)' and p_horario is distinct from '(\d\d:\d\d)'/g)].map(r => [r[1], r[2]]));
    assert.deepEqual(fixos, HORARIOS_FIXOS);
    assert.deepEqual(fixos, { Noturno: hm(horariosDaMissao(null, 'Noturno', 'C172')[0]), 'Voo Solo': hm(horariosDaMissao(null, 'Voo Solo', 'C152')[0]) });
  });

  it('os voos locais e o limite são os do app', () => {
    const listas = [...corpo.matchAll(/missao in \(((?:'[^']*'(?:, )?)+)\)/g)].map(r => [...r[1].matchAll(/'([^']+)'/g)].map(x => x[1]));
    assert.equal(listas.length, 2, 'o pedido e os que já estão na agenda');
    for (const lista of listas) assert.deepEqual(lista, MISSOES_LOCAIS);
    assert.match(corpo, new RegExp(`\\) >= ${LIMITE_DE_VOOS_LOCAIS} then`));
  });

  it('a função nova não tem valor padrão, só quem está conectado a chama, e as de antes ficam', () => {
    const cabeca = corpo.slice(0, corpo.indexOf(')'));
    assert.doesNotMatch(cabeca, /default|=/i);
    assert.ok(MIGRACAO_0B.includes(`revoke execute on function public.registrar_solicitacao(${ASSINATURA}) from public, anon;`));
    assert.ok(MIGRACAO_0B.includes(`grant execute on function public.registrar_solicitacao(${ASSINATURA}) to authenticated;`));
    assert.doesNotMatch(MIGRACAO_0B, /drop function|create or replace|drop column/);
    assert.match(corpo, /public\.missao_e_recurso_validos\(p_missao, v_recurso, v_horas\)/);
  });

  it('cada caso da agenda é uma verificação do banco (o nome é a descrição)', () => {
    const nomes = CASOS_DA_AGENDA.map(c => c.nome);
    assert.equal(new Set(nomes).size, nomes.length, 'sem nomes repetidos');
    for (const nome of nomes) assert.ok(!nome.includes("'"), `${nome}: sem aspas simples (o texto igual no SQL)`);
    assert.deepEqual(nomes.filter(nome => !TESTES.includes(`'${nome}');`)), []);
  });

  // As recusas novas (o recurso, o horário fixo e a missão do curso, a de 22023; o limite, PT422) têm um caso; as de
  // antes (quem pode, o horário específico, a duração e o prazo) são as da função de 11
  it('cada recusa nova da função tem um caso, e nenhum caso espera uma recusa que a função não dá', () => {
    const chave = (code, campo) => `${code} ${campo}`;
    const daFuncao = new Set([...corpo.matchAll(/errcode = '(\w+)', hint = '(\w+)'/g)].map(([, code, campo]) => chave(code, campo)));
    const dosCasos = new Set(CASOS_DA_AGENDA.filter(c => c.erro).map(c => chave(c.erro.code, c.erro.campo)));
    const deAntes = ['22023 horas'];
    // As da 2ª preferência e da lista de espera são da função de 16 argumentos (a migração do passo D1)
    const doD1 = ['22023 horario2', '22023 esperar'];
    assert.deepEqual([...daFuncao].filter(k => !deAntes.includes(k) && !dosCasos.has(k)).sort(), [], 'recusas sem caso');
    assert.deepEqual([...dosCasos].filter(k => !daFuncao.has(k) && !doD1.includes(k)), [], 'casos com uma recusa que a função não dá');
  });
});

// O nome completo nos dados pessoais e quem grava (a migração do passo A): o limite e os campos do histórico são os do app,
// a Secretaria lê e não grava, a versão de 3 argumentos saiu, e cada caso de test/helpers/casos-dos-dados-pessoais.js é
// uma verificação do banco
describe('O banco espelha o app: o nome completo e quem grava os dados pessoais', () => {
  const MIGRACAO_A = ler('supabase/migrations/20261128100000_nome_completo_nos_dados_pessoais.sql');
  const TESTE = ler('supabase/tests/database/dados-pessoais.test.sql');

  it('o limite do nome completo é o do app, na coluna e na função', () => {
    assert.match(MIGRACAO_A, new RegExp(`nome_completo text check \\(char_length\\(nome_completo\\) between 1 and ${LIMITE_DO_NOME_COMPLETO}\\)`));
    assert.match(MIGRACAO_A, new RegExp(`char_length\\(v_nome_completo\\) > ${LIMITE_DO_NOME_COMPLETO} then`));
  });

  it('o histórico diz os campos na ordem e com os nomes da tela', () => {
    const rotulos = [...MIGRACAO_A.matchAll(/is distinct from v_\w+ then '([^']+)' end/g)].map(r => r[1]);
    assert.deepEqual(rotulos, CAMPOS_PESSOAIS.map(c => c.rotulo));
  });

  it('só operador (e administrador, que conta como operador) grava; a leitura fica; a versão de 3 argumentos sai', () => {
    assert.match(MIGRACAO_A, /select coalesce\(public\.perfil_atual\(\)::text = 'operador', false\)/);
    assert.match(MIGRACAO_A, /if not public\.grava_dados_pessoais\(\) then/);
    assert.ok(MIGRACAO_A.includes('drop function public.salvar_dados_pessoais(text, integer, jsonb);'));
    assert.doesNotMatch(MIGRACAO_A, /function public\.le_dados_pessoais|drop policy|create policy|alter policy/);
  });

  it('cada caso do nome completo e de quem grava é uma verificação do banco (o nome é a descrição)', () => {
    const nomes = [...CASOS_DOS_DADOS_PESSOAIS, ...QUEM_GRAVA_OS_DADOS_PESSOAIS].map(c => c.nome);
    assert.equal(new Set(nomes).size, nomes.length, 'sem nomes repetidos');
    assert.deepEqual(nomes.filter(nome => !TESTE.includes(`'${nome}'`)), []);
  });
});

// A aprovação dos pedidos (o passo D1, a migração #3): a função de 16 argumentos e os atalhos de 13, 11 e 10 sobre uma
// função interna com as regras da de 13; os voos locais, o limite, os horários fixos e o fuso são os do app; quem chama
// cada função; e cada caso de test/helpers/casos-das-solicitacoes.js é uma verificação do banco
describe('O banco espelha o app: a aprovação dos pedidos', () => {
  const D1 = ler('supabase/migrations/20261129100000_aprovacao_dos_pedidos.sql');
  const MIGRACAO_0B = ler('supabase/migrations/20261127100000_missao_do_curso_e_limite_do_pedido.sql');
  const TESTES = ['agenda-aprovacao', 'agenda-preferencias'].map(nome => ler(`supabase/tests/database/${nome}.test.sql`)).join('\n');
  const ARGUMENTOS = 'date, integer, text, text, text, text, numeric, text, text, boolean';
  const ASSINATURAS = { 16: `${ARGUMENTOS}, text, uuid, boolean, text, boolean, boolean`, 13: `${ARGUMENTOS}, text, uuid, boolean`, 11: `${ARGUMENTOS}, text`, 10: ARGUMENTOS };
  // Cada criação de função da migração, do nome ao fim do corpo
  const funcoes = [...D1.matchAll(/create (?:or replace )?function public\.(\w+)\(([\s\S]*?)\)\s+returns[\s\S]*?\$\$;/g)]
    .map(([texto, nome, parametros]) => ({ texto, nome, n: parametros.split(',').length }));
  const funcao = (nome, n) => funcoes.find(f => f.nome === nome && (n === undefined || f.n === n)).texto;
  const interna = funcao('registrar_solicitacao_interna');
  // As regras da de 13 (o recurso, os horários fixos e a missão do curso), da de 0b e do bloco p_regras_do_recurso da interna
  const regrasDa13 = () => {
    const corpo13 = MIGRACAO_0B.slice(MIGRACAO_0B.indexOf('  -- O recurso: obrigatório'), MIGRACAO_0B.indexOf('  -- No máximo 6 voos locais'));
    return corpo13.trimEnd().split('\n').map(l => (l ? `  ${l}` : l)).join('\n');
  };

  it('a interna tem as regras da de 13 (o recurso, os horários fixos e a missão do curso), iguais, só com elas', () => {
    const bloco = interna.slice(interna.indexOf('  if p_regras_do_recurso then\n') + '  if p_regras_do_recurso then\n'.length, interna.indexOf('\n  end if;\n  -- A 2ª preferência'));
    assert.equal(bloco, regrasDa13());
  });

  it('os voos locais, o limite, os horários fixos e o dia de São Paulo são os do app', () => {
    const listas = [...interna.matchAll(/missao in \(((?:'[^']*'(?:, )?)+)\)/g)].map(r => [...r[1].matchAll(/'([^']+)'/g)].map(x => x[1]));
    assert.deepEqual(listas, [Object.keys(HORARIOS_FIXOS), MISSOES_LOCAIS, MISSOES_LOCAIS], 'os de um horário só (a 2ª preferência), o pedido e os que já estão na agenda');
    assert.match(interna, new RegExp(`\\) >= ${LIMITE_DE_VOOS_LOCAIS} then`));
    const fusos = [...D1.matchAll(/at time zone '([^']+)'/g)].map(r => r[1]);
    assert.ok(fusos.length >= 5);
    assert.deepEqual([...new Set(fusos)], [FUSO_DO_AEROCLUBE]);
    assert.ok(interna.includes("p_horario2 !~ '^[0-2][0-9]:[0-5][0-9]$'"), 'o formato da 2ª preferência é o do 1º horário');
    assert.ok(D1.includes("add column horario2 text check (horario2 ~ '^[0-2][0-9]:[0-5][0-9]$')"));
  });

  it('a de 16 chama a interna com as regras da de 13; os atalhos, sem 2ª preferência e sem a lista de espera, aprovando o do operador', () => {
    const chamada = n => {
      const r = /registrar_solicitacao_interna\(([^;]*)\);/.exec(funcao('registrar_solicitacao', n));
      return r[1].split(/,\s*/).map(a => a.trim()).slice(10);
    };
    const operador = "coalesce(public.perfil_atual()::text = 'operador'";
    assert.deepEqual(chamada(16), ['p_recurso', 'p_missao_do_curso', 'p_confirmar_limite', 'p_horario2', 'p_aprovar', 'p_esperar', 'true']);
    assert.deepEqual(chamada(13), ['p_recurso', 'p_missao_do_curso', 'p_confirmar_limite', 'null', operador, 'false)', 'false', 'true']);
    assert.deepEqual(chamada(11), ['p_recurso', 'null', 'false', 'null', operador, 'false)', 'false', 'false']);
    assert.deepEqual(chamada(10), ['null', 'null', 'false', 'null', operador, 'false)', 'false', 'false']);
    for (const n of [16, 13, 11, 10]) {
      const texto = funcao('registrar_solicitacao', n);
      assert.doesNotMatch(texto.slice(0, texto.indexOf(')')), /default|=/i, `${n} argumentos, sem valor padrão`);
      assert.match(texto, /security definer\s+set search_path = ''/);
    }
  });

  it('quem chama: a de 16, aprovar, retirar, cancelar, a contagem e os atalhos só quem está conectado; a interna e a conversão, ninguém (nem o service_role, a quem o Supabase dá toda função nova); a de 9 sai', () => {
    const daApi = [...Object.values(ASSINATURAS).map(a => `registrar_solicitacao(${a})`), 'cancelar_solicitacao(bigint, text)', 'aprovar_solicitacoes(bigint[])',
      'retirar_aprovacao_da_solicitacao(bigint)', 'solicitacoes_por_dia(date, date)'];
    for (const f of daApi) {
      assert.ok(D1.includes(`revoke execute on function public.${f} from public, anon;`), f);
      assert.ok(D1.includes(`grant execute on function public.${f} to authenticated;`), f);
    }
    for (const f of [`registrar_solicitacao_interna(${ASSINATURAS[16]}, boolean)`, 'aprovar_solicitacoes_de_antes_da_aprovacao(boolean)']) {
      assert.ok(D1.includes(`revoke execute on function public.${f} from public, anon, authenticated, service_role;`), f);
      assert.ok(!D1.includes(`grant execute on function public.${f.slice(0, f.indexOf('('))}`), f);
    }
    assert.match(funcao('solicitacoes_por_dia'), /security invoker/);
    assert.ok(D1.includes('drop function public.registrar_solicitacao(date, integer, text, text, text, text, text, text, boolean);'));
    assert.deepEqual([...D1.matchAll(/drop (?:function|column|table|policy)[^;]*;/g)].map(r => r[0]), ['drop function public.registrar_solicitacao(date, integer, text, text, text, text, text, text, boolean);']);
    assert.match(D1, /select public\.aprovar_solicitacoes_de_antes_da_aprovacao\(true\);\s*$/);
  });

  it('cada caso da aprovação é uma verificação do banco (o nome é a descrição)', () => {
    const nomes = CASOS_DAS_SOLICITACOES.map(c => c.nome);
    assert.equal(new Set(nomes).size, nomes.length, 'sem nomes repetidos');
    for (const nome of nomes) assert.ok(!nome.includes("'"), `${nome}: sem aspas simples (o texto igual no SQL)`);
    assert.deepEqual(nomes.filter(nome => !TESTES.includes(`'${nome}');`)), []);
  });

  // O papel sem dica (quem pode registrar e cancelar) e a duração são das funções de antes
  it('cada recusa das funções da migração, com a dica, tem um caso, e nenhum caso espera uma recusa que elas não dão', () => {
    const chave = (code, campo) => (campo ? `${code} ${campo}` : code);
    const recusas = [...D1.matchAll(/errcode = '(\w+)'(?:, hint = '(\w+)')?/g)];
    assert.equal(recusas.length, (D1.match(/\braise exception\b/g) || []).length, 'cada recusa com o código no formato conhecido');
    const doBanco = new Set(recusas.map(([, code, campo]) => chave(code, campo)));
    const casos = [...CASOS_DA_AGENDA.filter(c => c.erro), ...CASOS_DAS_SOLICITACOES.flatMap(c => c.passos.filter(p => p.erro))];
    const dosCasos = new Set(casos.map(c => chave(c.erro.code, c.erro.campo)));
    const deAntes = ['42501', '22023 horas'];
    assert.deepEqual([...doBanco].filter(k => !deAntes.includes(k) && !dosCasos.has(k)).sort(), [], 'recusas sem caso');
    assert.deepEqual([...dosCasos].filter(k => !doBanco.has(k)), [], 'casos com uma recusa que a migração não dá');
  });
});

// A regra (a) de novo (G2, a migração #4): o arquivo só chama a conversão do D1 sem a regra dos operadores (nada de esquema
// muda). A conversão saiu do banco com a migração #5 (o passo I), e o pgTAP dela com ela: os casos de
// test/helpers/casos-dos-importados.js continuam no modo local (test/unit/backend-local.test.js)
describe('O banco espelha o app: os importados já aprovados (G2)', () => {
  const G2 = ler('supabase/migrations/20261129100100_importados_ja_aprovados.sql');
  it('a migração é a conversão do D1, só a regra (a), e nada mais', () => {
    const comandos = G2.split('\n').filter(l => l.trim() && !l.trim().startsWith('--'));
    assert.deepEqual(comandos, ['select public.aprovar_solicitacoes_de_antes_da_aprovacao(false);']);
  });
  it('o pgTAP da conversão saiu com ela (a migração #5); os casos ficam, sem nomes repetidos, no modo local', () => {
    assert.equal(existsSync(new URL('../../supabase/tests/database/importados-ja-aprovados.test.sql', import.meta.url)), false);
    const nomes = CASOS_DOS_IMPORTADOS.map(c => c.nome);
    assert.ok(nomes.length > 0);
    assert.equal(new Set(nomes).size, nomes.length, 'sem nomes repetidos');
  });
});

// A chave do registro (a migração 20261201100000, #125): a função de 17 argumentos chama a de 16 (que fica, para as abas
// abertas do app de antes) e só acrescenta a chave; e cada caso é uma verificação do banco
describe('O banco espelha o app: a chave do registro', () => {
  const sql = ler('supabase/migrations/20261201100000_chave_do_registro.sql').split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  const TESTE = ler('supabase/tests/database/agenda-chave.test.sql');
  const DE_16 = 'date, integer, text, text, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean, boolean';
  const [, parametros] = /create function public\.registrar_solicitacao\(([\s\S]*?)\)\s+returns bigint/.exec(sql);
  const corpo = sql.slice(sql.indexOf('as $$'), sql.indexOf('\n$$;'));

  it('nada sai nem é trocado: nenhuma função derrubada, nenhum direito novo na tabela', () => {
    assert.doesNotMatch(sql, /\bdrop\b|create or replace|\bdelete\b|\bgrant (?:select|insert|update|all)/i);
    assert.equal([...sql.matchAll(/create function/g)].length, 1);
  });

  it('a coluna é um uuid que pode faltar, único', () => {
    assert.match(sql, /add column chave_do_registro uuid,\s+add constraint solicitacoes_chave_do_registro unique \(chave_do_registro\);/);
  });

  it('a função de 17 argumentos é a de 16 com p_chave no fim, sem valor padrão, com os mesmos direitos', () => {
    assert.equal(parametros.split(',').length, 17);
    assert.match(parametros, /p_chave uuid\s*$/);
    assert.doesNotMatch(parametros, /default|=/i);
    assert.match(sql, /returns bigint\s+language plpgsql\s+security definer\s+set search_path = ''/);
    assert.ok(sql.includes(`revoke execute on function public.registrar_solicitacao(${DE_16}, uuid) from public, anon;`));
    assert.ok(sql.includes(`grant execute on function public.registrar_solicitacao(${DE_16}, uuid) to authenticated;`));
  });

  it('a ordem: quem pode, a trava da chave, o pedido dela, e só então o registro pela de 16 e a chave gravada', () => {
    const passos = ["not in ('secretaria', 'operador')", 'pg_advisory_xact_lock(', 'where s.chave_do_registro = p_chave', 'nova := public.registrar_solicitacao(', 'set chave_do_registro = p_chave where id = nova'];
    const lugares = passos.map(p => corpo.indexOf(p));
    assert.ok(lugares.every(l => l >= 0), String(lugares));
    assert.deepEqual([...lugares].sort((a, b) => a - b), lugares);
    const [, args] = /nova := public\.registrar_solicitacao\(([^;]*)\);/.exec(corpo);
    assert.deepEqual(args.split(/,\s*/).map(a => a.trim()), parametros.split(',').slice(0, 16).map(a => a.trim().split(' ')[0]), 'os 16, na ordem');
  });

  it('a chave repetida é comparada com a conta, o cancelamento, a aprovação e tudo o que o pedido grava', () => {
    for (const trecho of ['v.usuario is distinct from auth.uid()', 'v.cancelada_em is not null', 'v.data is distinct from p_data', 'v.aluno is distinct from p_aluno', 'v.missao is distinct from p_missao',
      'v.recurso is distinct from nullif(trim(p_recurso), \'\')', 'v.horario is distinct from p_horario\n', 'v.horario2 is distinct from p_horario2', 'v.missao_do_curso is distinct from p_missao_do_curso',
      'v.observacao is distinct from nullif(trim(p_observacao), \'\')', 'v.registrado_por is distinct from trim(p_registrado_por)',
      '(v.aprovada_em is not null) is distinct from (coalesce(p_aprovar, false) or v.excecao)']) assert.ok(corpo.includes(trecho), trecho);
    // As horas como a de 16 grava (o Ground, sempre GROUND_DURATION_H), calculadas num if antes da comparação (o Supabase CLI
    // corta o corpo da função num "case ... end" dentro de um if)
    assert.match(corpo, new RegExp(`if p_missao like 'Ground%' then\\s+horas_gravadas := ${String(GROUND_DURATION_H).replace('.', '\\.')};\\s+else\\s+horas_gravadas := round\\(p_horas, 1\\);\\s+end if;`));
    assert.match(corpo, /v\.horas is distinct from horas_gravadas/);
    const recusas = [...corpo.matchAll(/errcode = '(\w+)'(?:, hint = '(\w+)')?/g)].map(([, code, campo]) => `${code} ${campo ?? ''}`.trim());
    assert.deepEqual(recusas, ['42501', 'PT409 chave']);
  });

  it('cada caso da chave é uma verificação de agenda-chave.test.sql, e o plano conta todas', () => {
    const nomes = CASOS_DA_CHAVE.map(c => c.nome);
    assert.equal(new Set(nomes).size, nomes.length, 'sem nomes repetidos');
    for (const nome of nomes) assert.ok(!nome.includes("'"), nome);
    assert.deepEqual(nomes.filter(nome => !TESTE.includes(`'${nome}');`)), []);
    const verificacoes = [...TESTE.matchAll(/^select (?:is|ok|has_column|col_is_null|col_is_unique|throws_ok)\(/gm)].length;
    assert.equal(Number(/select plan\((\d+)\);/.exec(TESTE)[1]), verificacoes);
  });
});

// O Excel aberto numa aba nova (a migração 20261129200000_planilhas_temporarias.sql): o bucket, o limite, o tipo do arquivo,
// as 2 h da limpeza e o nome que o banco aceita são os de js/planilha-temporaria.js, e o pgTAP dela conta todas as
// verificações no plano
describe('O banco espelha o app: as planilhas temporárias', () => {
  const MIGRACAO_DAS_PLANILHAS = ler('supabase/migrations/20261129200000_planilhas_temporarias.sql');
  const TESTE = ler('supabase/tests/database/exportacoes.test.sql');
  it('o bucket é o do app, privado, com o limite e o tipo do arquivo do app', async () => {
    const { BUCKET, LIMITE_BYTES, MIME } = await import('../../js/planilha-temporaria.js');
    const bucket = /insert into storage\.buckets \(id, name, public, file_size_limit, allowed_mime_types\)\s+values \('([^']+)', '([^']+)', (\w+), (\d+), array\['([^']+)'\]\)/.exec(MIGRACAO_DAS_PLANILHAS);
    assert.ok(bucket, 'a migração cria o bucket');
    assert.deepEqual(bucket.slice(1), [BUCKET, BUCKET, 'false', String(LIMITE_BYTES), MIME]);
    for (const politica of [...MIGRACAO_DAS_PLANILHAS.matchAll(/create policy "([^"]+)" on storage\.objects[\s\S]*?;/g)]) {
      assert.match(politica[0], new RegExp(`bucket_id = '${BUCKET}'`), politica[1]);
      assert.ok(politica[1].startsWith(`${BUCKET}:`), politica[1]);
    }
  });

  it('cada conta lê só as planilhas dela e apaga só as dela que passaram das horas do app; nenhuma política de troca', async () => {
    const { LIMPEZA_DEPOIS_DE_H, VALIDADE_DO_LINK_S } = await import('../../js/planilha-temporaria.js');
    const dona = /owner_id = \(select auth\.uid\(\)\)::text/;
    const ler = /create policy "[^"]+" on storage\.objects for select to authenticated\s+using \(([\s\S]*?)\);/.exec(MIGRACAO_DAS_PLANILHAS);
    assert.ok(ler);
    assert.match(ler[1], dona, 'a leitura (listar e assinar) é só do dono');
    assert.match(ler[1], /\(select public\.le_a_escala\(\)\)/);
    const apagar = /create policy "[^"]+" on storage\.objects for delete to authenticated\s+using \(([\s\S]*?)\);/.exec(MIGRACAO_DAS_PLANILHAS);
    assert.ok(apagar);
    assert.match(apagar[1], new RegExp(`created_at < now\\(\\) - interval '${LIMPEZA_DEPOIS_DE_H} hours'`));
    assert.match(apagar[1], dona);
    assert.match(apagar[1], /\(select public\.le_a_escala\(\)\)/);
    assert.ok(LIMPEZA_DEPOIS_DE_H * 3600 > VALIDADE_DO_LINK_S, 'a planilha só é apagada depois que o link dela venceu');
    assert.doesNotMatch(MIGRACAO_DAS_PLANILHAS, /for update/, 'nenhuma política de troca');
    assert.equal([...MIGRACAO_DAS_PLANILHAS.matchAll(/create policy /g)].length, 3);
  });

  it('o nome que o app dá à planilha é o que a migração aceita (e só ele)', async () => {
    const { caminhoDaPlanilha } = await import('../../js/planilha-temporaria.js');
    const [, padrao] = /and name ~ '([^']+)'\);/.exec(MIGRACAO_DAS_PLANILHAS);
    const aceita = new RegExp(padrao);
    for (let i = 0; i < 20; i++) assert.match(caminhoDaPlanilha('2026-11-30', crypto.randomUUID()), aceita);
    for (const nome of ['x.xlsx', `../${caminhoDaPlanilha('2026-11-30', crypto.randomUUID())}`, caminhoDaPlanilha('2026-11-30', crypto.randomUUID()).replace('.xlsx', '.csv'),
      `pasta/${caminhoDaPlanilha('2026-11-30', crypto.randomUUID())}`, caminhoDaPlanilha('2026-11-30', 'nao-e-uuid')]) {
      assert.doesNotMatch(nome, aceita, nome);
    }
  });

  it('o pgTAP das planilhas conta todas as verificações no plano', () => {
    const verificacoes = [...TESTE.matchAll(/^select (?:is|ok|lives_ok|throws_ok)\(/gm)].length;
    assert.equal(Number(/select plan\((\d+)\);/.exec(TESTE)[1]), verificacoes);
  });
});

// A agenda sem a versão anterior (a migração #5, o passo I, aplicada só depois do lançamento): saem as funções de 13, 11 e
// 10 argumentos do registrar_solicitacao (os atalhos das abas do app de antes) e a conversão dos pedidos de antes, com as
// assinaturas exatas das migrações que as criaram; fica a de 16. O pgTAP chama só a de 16, diz que as outras saíram, e
// o plano de cada arquivo da agenda conta todas as verificações (o pgTAP não roda no CI)
describe('O banco espelha o app: a agenda sem a versão anterior (a migração #5)', () => {
  const ARGUMENTOS = ['date', 'integer', 'text', 'text', 'text', 'text', 'numeric', 'text', 'text', 'boolean'];
  const SAEM = [
    ['registrar_solicitacao', [...ARGUMENTOS, 'text', 'uuid', 'boolean']],
    ['registrar_solicitacao', [...ARGUMENTOS, 'text']],
    ['registrar_solicitacao', ARGUMENTOS],
    ['aprovar_solicitacoes_de_antes_da_aprovacao', ['boolean']]
  ];
  const assinatura = ([nome, tipos]) => `${nome}(${tipos.join(', ')})`;
  const D1 = ler('supabase/migrations/20261129100000_aprovacao_dos_pedidos.sql');
  const MIGRACAO_5 = ler('supabase/migrations/20261201200000_agenda_sem_a_versao_anterior.sql');
  const PASTA = 'supabase/tests/database';
  const TESTES = Object.fromEntries(readdirSync(new URL(`../../${PASTA}/`, import.meta.url)).filter(n => n.endsWith('.test.sql')).map(n => [n, ler(`${PASTA}/${n}`)]));

  // Os argumentos de cada chamada de public.registrar_solicitacao( (fora de um texto entre aspas simples, como o de um
  // regprocedure): quantos, e se são pelos nomes; e o que vem depois dela, até o fim do comando
  function chamadas(texto) {
    const lista = [];
    for (const r of texto.matchAll(/public\.registrar_solicitacao\(/g)) {
      if (texto[r.index - 1] === "'") continue;
      let nivel = 1, n = 1, aspas = false, i = r.index + r[0].length;
      const inicio = i;
      for (; nivel > 0; i++) {
        const c = texto[i];
        if (c === "'") aspas = !aspas;
        else if (!aspas && c === '(') nivel++;
        else if (!aspas && c === ')') nivel--;
        else if (!aspas && c === ',' && nivel === 1) n++;
      }
      lista.push({ n, nomes: texto.slice(inicio, i).includes('=>'), depois: texto.slice(i, texto.indexOf(';', i)) });
    }
    return lista;
  }

  it('a migração tira as de 13, 11 e 10 argumentos e a conversão, com if exists, e nada mais', () => {
    const comandos = MIGRACAO_5.split('\n').filter(l => l.trim() && !l.trim().startsWith('--'));
    assert.deepEqual(comandos, SAEM.map(f => `drop function if exists public.${assinatura(f)};`));
  });

  it('cada assinatura que sai é uma das que a migração do D1 deixou, e a de 16 fica', () => {
    for (const f of SAEM) assert.ok(D1.includes(`revoke execute on function public.${assinatura(f)} from`), assinatura(f));
    const comandos = MIGRACAO_5.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    assert.ok(!comandos.includes(`${ARGUMENTOS.join(', ')}, text, uuid, boolean, text, boolean, boolean`), 'a de 16 fica');
    assert.ok(!comandos.includes('registrar_solicitacao_interna'), 'a interna fica');
  });

  it('o pgTAP chama só a de 16 argumentos e a de 17 da chave do registro (#135) (uma chamada pelos nomes, só para ver que nenhuma outra existe)', () => {
    const outras = Object.entries(TESTES).flatMap(([arquivo, texto]) => chamadas(texto)
      .filter(c => (c.nomes ? !c.depois.includes("'42883'") && arquivo !== 'agenda-chave.test.sql' : c.n !== 16 && c.n !== 17)).map(c => `${arquivo}: ${c.n} argumentos`));
    assert.deepEqual(outras, []);
    assert.ok(Object.values(TESTES).some(t => chamadas(t).length > 0), 'a busca acha as chamadas');
    const conversao = Object.entries(TESTES).filter(([, t]) => /aprovar_solicitacoes_de_antes_da_aprovacao\((?:true|false)\)/.test(t)).map(([a]) => a);
    assert.deepEqual(conversao, []);
  });

  it('o pgTAP diz que cada uma saiu (hasnt_function), e nenhum diz que ela existe', () => {
    const todos = Object.values(TESTES).join('\n').replace(/\s+/g, ' ');
    for (const [nome, tipos] of SAEM) {
      const lista = `array[${tipos.map(t => `'${t}'`).join(', ')}]`;
      assert.ok(todos.includes(`hasnt_function('public', '${nome}', ${lista}`), `hasnt_function ${nome}(${tipos.length})`);
      assert.ok(!todos.includes(`has_function('public', '${nome}', ${lista}`), `has_function ${nome}(${tipos.length})`);
    }
  });

  it('o plano de cada pgTAP da agenda conta todas as verificações', () => {
    const verificacao = /^select (?:is|isnt|ok|results_eq|throws_ok|lives_ok|has_function|hasnt_function|has_column|has_table|col_is_null|col_is_unique|is_empty)\(/gm;
    for (const [arquivo, texto] of Object.entries(TESTES).filter(([a]) => a.startsWith('agenda'))) {
      assert.equal(Number(/select plan\((\d+)\);/.exec(texto)[1]), [...texto.matchAll(verificacao)].length, arquivo);
    }
  });

  it('o reinício do ensaio da prévia não chama mais a conversão', () => {
    assert.doesNotMatch(ler('scripts/reiniciar-ensaio-previa.mjs'), /aprovar_solicitacoes_de_antes_da_aprovacao/);
  });
});

// Os valores por hora da Análise (o issue #116): a migração vem depois das do lançamento; a tabela aceita os tipos, as
// atividades e os limites de js/valor.js; a gravação aceita só os tipos gravados hoje (a receita fica reservada), recusa com
// os textos e as dicas do app, e só o Administrador grava; o Administrador e o Gestor leem; a tabela não tem direitos nem
// políticas; nenhum valor é semeado; nenhum "case" (o Supabase CLI corta o corpo da função num "case ... end" dentro de um
// if); e cada caso de test/helpers/casos-dos-valores.js é uma verificação de valores.test.sql
describe('O banco espelha o app: os valores por hora', () => {
  const ARQUIVO = '20261202100000_valores_por_hora.sql';
  const COM_COMENTARIOS = ler(`supabase/migrations/${ARQUIVO}`);
  const SQL = COM_COMENTARIOS.split('\n').map(l => l.replace(/--.*$/, '')).join('\n');
  const TESTE = ler('supabase/tests/database/valores.test.sql');
  const lista = texto => [...texto.matchAll(/'([^']+)'/g)].map(r => r[1]);
  const corpo = nome => {
    const inicio = SQL.indexOf(`create function public.${nome}(`);
    assert.ok(inicio >= 0, `a migração cria ${nome}`);
    return SQL.slice(inicio, SQL.indexOf('$$;', inicio));
  };

  it('a migração vem depois das do lançamento (a última delas, a 20261201200000 do pós-lançamento I, e as de antes)', () => {
    const migracoes = readdirSync(new URL('../../supabase/migrations/', import.meta.url)).filter(n => n.endsWith('.sql')).sort();
    assert.ok(migracoes.includes(ARQUIVO));
    assert.ok(ARQUIVO > '20261201200000_');
    assert.ok(migracoes.filter(n => n < '20261202').every(n => n < ARQUIVO));
  });

  it('a tabela aceita os tipos (a receita, reservada), as atividades e os limites do app', () => {
    assert.deepEqual(lista(/tipo text not null check \(tipo in \(([^)]*)\)\)/.exec(SQL)[1]), TIPOS_DE_VALOR);
    assert.deepEqual(lista(/atividade text check \(atividade in \(([^)]*)\)\)/.exec(SQL)[1]), ATIVIDADES);
    assert.match(SQL, new RegExp(`centavos integer check \\(centavos between 0 and ${LIMITE_DE_CENTAVOS}\\)`));
    assert.match(SQL, new RegExp(`vale_de date not null check \\(vale_de between date '${VALE_DE_MINIMO}' and date '${VALE_DE_MAXIMO}'\\)`));
    assert.match(SQL, /check \(\(tipo = 'inva'\) = \(atividade is not null\)\)/);
  });

  it('a gravação aceita só os tipos gravados hoje, as atividades, a matrícula, o id do INVA ou o padrão, e os mesmos limites', () => {
    const salvar = corpo('salvar_valores');
    assert.deepEqual(lista(/\(v->>'tipo'\) not in \(([^)]*)\)/.exec(salvar)[1]), TIPOS_GRAVADOS);
    assert.ok(!TIPOS_GRAVADOS.includes('receita'));
    assert.deepEqual(lista(/\(v->>'atividade'\) not in \(([^)]*)\)/.exec(salvar)[1]), ATIVIDADES);
    assert.ok(salvar.includes(`v_alvo !~ '${MATRICULA_DO_APP.source}'`), 'a matrícula do app');
    assert.ok(salvar.includes(`v_alvo <> '${INVA_PADRAO}' and v_alvo !~ '^[1-9][0-9]{0,8}$'`), 'o padrão ou o id do INVA');
    assert.ok(salvar.includes(`jsonb_array_length(p_valores) > ${VALORES_POR_GRAVACAO}`));
    assert.ok(salvar.includes(`v_numero > ${LIMITE_DE_CENTAVOS}`));
    assert.ok(salvar.includes(`v_vale_de < date '${VALE_DE_MINIMO}' or v_vale_de > date '${VALE_DE_MAXIMO}'`));
  });

  it('cada recusa da gravação tem o texto e a dica do app, e o app não tem recusa que a gravação não dê', () => {
    const recusas = [...corpo('salvar_valores').matchAll(/raise exception '([^']+)' using errcode = '22023', hint = '(\w+)'/g)].map(r => [r[2], r[1]]);
    assert.ok(recusas.length >= Object.keys(RECUSAS_DOS_VALORES).length);
    for (const [campo, texto] of recusas) assert.equal(RECUSAS_DOS_VALORES[campo], texto, campo);
    assert.deepEqual([...new Set(recusas.map(r => r[0]))].sort(), Object.keys(RECUSAS_DOS_VALORES).sort());
    assert.ok(!Object.values(RECUSAS_DOS_VALORES).some(t => t.includes('$')), 'sem cifrão nos textos (o corpo da função é entre $$)');
  });

  it('só o Administrador grava; o Administrador e o Gestor leem; as duas, security definer e com o search_path vazio', () => {
    assert.match(corpo('salvar_valores'), /if not public\.administrador_atual\(\) then\s+raise exception '[^']+' using errcode = '42501';/);
    assert.match(corpo('le_valores'), /if not \(public\.administrador_atual\(\) or coalesce\(public\.perfil_atual\(\)::text = 'gestor', false\)\) then\s+raise exception '[^']+' using errcode = '42501';/);
    for (const nome of ['le_valores', 'salvar_valores']) assert.match(corpo(nome), /security definer\s+set search_path = ''/, nome);
  });

  it('a tabela sem direitos nem políticas; as funções só para quem está conectado; nenhum valor semeado; nenhum "case"', () => {
    assert.match(SQL, /alter table public\.valores_por_hora enable row level security;/);
    assert.match(SQL, /revoke all on public\.valores_por_hora from public, anon, authenticated;/);
    assert.doesNotMatch(SQL, /create policy|grant [^;]* on public\.valores_por_hora|grant [^;]* on table/);
    assert.ok(SQL.includes('revoke execute on function public.le_valores() from public, anon, service_role;\ngrant execute on function public.le_valores() to authenticated;'));
    assert.ok(SQL.includes('revoke execute on function public.salvar_valores(jsonb) from public, anon, service_role;\ngrant execute on function public.salvar_valores(jsonb) to authenticated;'));
    assert.equal([...SQL.matchAll(/insert into public\.valores_por_hora/g)].length, 1, 'só a gravação insere');
    assert.ok(corpo('salvar_valores').includes('insert into public.valores_por_hora'));
    assert.doesNotMatch(SQL, /\bcase\b/i);
    assert.doesNotMatch(SQL, /\b(drop|alter function|create or replace)\b/i, 'só acrescenta');
  });

  it('cada caso da gravação e de quem lê e grava é uma verificação de valores.test.sql, e o plano conta todas', () => {
    const nomes = [...CASOS_DOS_VALORES, ...QUEM_LE_E_GRAVA_OS_VALORES].map(c => c.nome);
    assert.equal(new Set(nomes).size, nomes.length, 'sem nomes repetidos');
    assert.deepEqual(nomes.filter(nome => !TESTE.includes(`'${nome}'`)), []);
    const verificacoes = [...TESTE.matchAll(/^select (?:is|ok|is_empty|has_table|has_function|lives_ok|throws_ok)\(/gm)].length;
    assert.equal(Number(/select plan\((\d+)\);/.exec(TESTE)[1]), verificacoes);
    // As recusas dos casos com o texto do app
    for (const caso of CASOS_DOS_VALORES.filter(c => c.erro)) {
      assert.ok(TESTE.includes(`'${caso.erro.code}', '${RECUSAS_DOS_VALORES[caso.erro.campo]}',\n  '${caso.nome}'`), caso.nome);
    }
  });
});

// Os pedidos editáveis (a migração 20261203100000; Pedro, 30/11: "Make pedidos editable"): a migração vem depois da dos
// valores por hora e só acrescenta; a função tem as regras do registro (o recurso, os horários fixos, a missão do curso,
// a 2ª preferência e a lista de espera com o mesmo texto da função interna), na ordem da migração; os voos locais, o
// limite, o fuso e a trava do horário são os do registro e do app; nenhum "case"; e cada caso de
// test/helpers/casos-da-edicao.js é uma verificação de agenda-edicao.test.sql
describe('O banco espelha o app: os pedidos editáveis', () => {
  const ARQUIVO = '20261203100000_pedidos_editaveis.sql';
  const SQL = ler(`supabase/migrations/${ARQUIVO}`).split('\n').map(l => l.replace(/--.*$/, '')).join('\n');
  const COM_COMENTARIOS = ler(`supabase/migrations/${ARQUIVO}`);
  const D1 = ler('supabase/migrations/20261129100000_aprovacao_dos_pedidos.sql');
  const TESTE = ler('supabase/tests/database/agenda-edicao.test.sql');
  const ASSINATURA = 'editar_solicitacao(bigint, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean)';
  const inicio = COM_COMENTARIOS.indexOf('create function public.editar_solicitacao(');
  const funcao = COM_COMENTARIOS.slice(inicio, COM_COMENTARIOS.indexOf('\n$$;', inicio));
  const interna = D1.slice(D1.indexOf('create function public.registrar_solicitacao_interna('), D1.indexOf('\n$$;', D1.indexOf('create function public.registrar_solicitacao_interna(')));
  const trecho = (texto, de, ate) => {
    const a = texto.indexOf(de), b = texto.indexOf(ate, a);
    assert.ok(a >= 0 && b > a, `${de} … ${ate}`);
    return texto.slice(a, b);
  };

  // Acrescenta a edição e troca só o cancelar_solicitacao: o pedido de uma data que já passou não é cancelado, aprovado ou não
  it('a migração vem depois da dos valores por hora: acrescenta a edição e troca só o cancelar_solicitacao', () => {
    const migracoes = readdirSync(new URL('../../supabase/migrations/', import.meta.url)).filter(n => n.endsWith('.sql')).sort();
    assert.equal(migracoes.at(-1) >= ARQUIVO, true);
    assert.ok(ARQUIVO > '20261202100000_valores_por_hora.sql');
    assert.doesNotMatch(SQL, /\b(drop|alter function|delete from)\b/i);
    assert.deepEqual([...SQL.matchAll(/create or replace function public\.(\w+)/g)].map(m => m[1]), ['cancelar_solicitacao']);
    assert.match(SQL, /if v\.data < \(now\(\) at time zone 'America\/Sao_Paulo'\)::date then\s+raise exception 'o pedido de uma data que já passou não é cancelado' using errcode = 'PT403', hint = 'passada';/);
    assert.equal([...SQL.matchAll(/create function/g)].length, 1);
    assert.doesNotMatch(SQL, /\bcase\b/i, 'sem "case" (o Supabase CLI corta o corpo da função)');
  });

  it('as colunas: vazias nos pedidos de antes, quem editou com a regra de registrado_por, e a conta', () => {
    assert.match(SQL, /add column editada_em timestamptz,/);
    assert.match(SQL, /add column editada_por text check \(char_length\(editada_por\) between 1 and 80\),/);
    assert.match(SQL, /add column editada_usuario uuid references auth\.users \(id\) on delete set null;/);
    assert.doesNotMatch(trecho(SQL, 'alter table public.solicitacoes', ';'), /not null|default/i);
    for (const c of ['editada_em', 'editada_por', 'editada_usuario']) assert.ok(SQL.includes(`comment on column public.solicitacoes.${c} is`), c);
    assert.match(SQL, /comment on table public\.solicitacoes is '[^']*editar_solicitacao[^']*';/);
  });

  it('a função: 12 argumentos sem valor padrão, devolve a hora da edição, security definer, só para quem está conectado', () => {
    const [, parametros] = /create function public\.editar_solicitacao\(([\s\S]*?)\)\s+returns/.exec(SQL);
    assert.deepEqual(parametros.split(',').map(a => a.trim().split(' ')[0]), ['p_id', 'p_missao', 'p_horario', 'p_horas', 'p_editada_por', 'p_observacao',
      'p_excecao', 'p_recurso', 'p_missao_do_curso', 'p_confirmar_limite', 'p_horario2', 'p_esperar']);
    assert.equal(`editar_solicitacao(${parametros.split(',').map(a => a.trim().split(' ')[1]).join(', ')})`, ASSINATURA);
    assert.doesNotMatch(parametros, /default|=/i);
    assert.match(SQL, /returns timestamptz\s+language plpgsql\s+security definer\s+set search_path = ''/);
    assert.ok(SQL.includes(`revoke execute on function public.${ASSINATURA} from public, anon;\ngrant execute on function public.${ASSINATURA} to authenticated;`));
  });

  it('as regras do recurso, dos horários fixos, da missão do curso, da 2ª preferência e da lista de espera são as do registro, com o mesmo texto', () => {
    const doRegistro = trecho(interna, '    -- O recurso: obrigatório', '\n  end if;\n  -- A 2ª preferência').split('\n').map(l => l.replace(/^ {2}/, '')).join('\n');
    assert.equal(trecho(funcao, '  -- O recurso: obrigatório', '\n  -- A 2ª preferência'), doRegistro);
    assert.equal(trecho(funcao, '  -- A 2ª preferência', '  -- No máximo 6'), trecho(interna, '  -- A 2ª preferência', '  -- O domingo'));
    assert.ok(funcao.includes("if p_missao like 'Ground%' then\n    v_horas := 1.5;\n  elsif v_horas is null or v_horas <= 0 or v_horas > 5 then"));
    assert.ok(interna.includes("if p_missao like 'Ground%' then\n    v_horas := 1.5;\n  elsif v_horas is null or v_horas <= 0 or v_horas > 5 then"));
    assert.equal(GROUND_DURATION_H, 1.5);
    assert.equal(DURACAO_MAXIMA_H, 5);
  });

  it('a ordem: quem pode, o pedido travado, a data que passou, quem editou, o horário, a duração, o recurso, a 2ª preferência, o limite, o prazo e só então a gravação', () => {
    const passos = ["not in ('secretaria', 'operador')", 'for update', "hint = 'passada'", "hint = 'editada_por'", "p_horario !~ '^[0-2][0-9]:[0-5][0-9]$'",
      "hint = 'horas'", "hint = 'recurso'", "hint = 'missao'", "hint = 'horario2'", "hint = 'esperar'", 'pg_advisory_xact_lock(', "hint = 'locais'",
      "hint = 'prazo'", "hint = 'excecao'", 'update public.solicitacoes'];
    const lugares = passos.map(p => funcao.indexOf(p));
    assert.ok(lugares.every(l => l >= 0), String(lugares));
    assert.deepEqual([...lugares].sort((a, b) => a - b), lugares);
  });

  it('os voos locais, o limite, o fuso e a trava do horário são os do registro e do app; o limite não conta o próprio pedido', () => {
    const listas = [...funcao.matchAll(/missao in \(((?:'[^']*'(?:, )?)+)\)/g)].map(r => [...r[1].matchAll(/'([^']+)'/g)].map(x => x[1]));
    assert.deepEqual(listas, [Object.keys(HORARIOS_FIXOS), MISSOES_LOCAIS, MISSOES_LOCAIS]);
    assert.match(funcao, new RegExp(`\\) >= ${LIMITE_DE_VOOS_LOCAIS} then`));
    assert.deepEqual([...new Set([...SQL.matchAll(/at time zone '([^']+)'/g)].map(r => r[1]))], [FUSO_DO_AEROCLUBE]);
    const trava = /pg_advisory_xact_lock\(hashtext\('agenda-locais:' \|\| \w+\.?data(?:::text)? \|\| ':' \|\| p_horario\)\)/;
    assert.match(funcao, trava);
    assert.match(interna, trava);
    assert.ok(funcao.includes('s.cancelada_em is null and s.id <> v.id'));
  });

  it('a gravação muda só o que a edição muda (nem a data, nem o aluno, nem quem registrou, nem a aprovação)', () => {
    const [, colunas] = /update public\.solicitacoes\s+set ([\s\S]*?)\s+where id = v\.id;/.exec(funcao);
    const nomes = colunas.split(/,\s*(?=\w+ = )/).map(c => c.split('=')[0].trim());
    assert.deepEqual(nomes, ['missao', 'missao_do_curso', 'recurso', 'janela', 'horario', 'horario2', 'horas', 'observacao', 'limite_confirmado_por', 'limite_confirmado_em',
      'editada_em', 'editada_por', 'editada_usuario']);
  });

  it('cada caso da edição é uma verificação de agenda-edicao.test.sql', () => {
    const nomes = CASOS_DA_EDICAO.map(c => c.nome);
    assert.equal(new Set(nomes).size, nomes.length, 'sem nomes repetidos');
    for (const nome of nomes) assert.ok(!nome.includes("'"), `${nome}: sem aspas simples (o texto igual no SQL)`);
    assert.deepEqual(nomes.filter(nome => !TESTE.includes(`'${nome}');`)), []);
  });

  it('cada recusa da edição, com a dica, tem um caso, e nenhum caso espera uma recusa que ela não dá', () => {
    const chave = (code, campo) => (campo ? `${code} ${campo}` : code);
    const recusas = [...funcao.matchAll(/errcode = '(\w+)'(?:, hint = '(\w+)')?/g)];
    assert.equal(recusas.length, (funcao.match(/\braise exception\b/g) || []).length, 'cada recusa com o código no formato conhecido');
    const doBanco = new Set(recusas.map(([, code, campo]) => chave(code, campo)));
    const dosCasos = new Set(CASOS_DA_EDICAO.filter(c => c.erro).map(c => chave(c.erro.code, c.erro.campo)));
    assert.deepEqual([...doBanco].filter(k => !dosCasos.has(k)).sort(), [], 'recusas sem caso');
    assert.deepEqual([...dosCasos].filter(k => !doBanco.has(k)).sort(), [], 'casos com uma recusa que a função não dá');
  });
});
