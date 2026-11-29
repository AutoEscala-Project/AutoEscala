-- A chave do registro do pedido da agenda (a migração 20261201100000_chave_do_registro, #125): a coluna, a função de 17
-- argumentos (a de 16 com p_chave) e as de antes, que ficam. Cada caso de CASOS_DA_CHAVE (test/helpers/casos-da-agenda.js) é
-- uma verificação daqui, com o nome do caso na descrição (test/unit/espelho-do-banco.test.js confere): as respostas dos
-- registros (o número do pedido, na ordem em que foram registrados, ou o código e a dica da recusa) e quantos pedidos ficam.
-- Duas chamadas ao mesmo tempo com a mesma chave não cabem num arquivo de uma transação só: a trava é conferida à mão, com
-- duas sessões (docs/PLAN.md, o passo da #125). Roda dentro de uma transação desfeita no final.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(36);

delete from public.solicitacoes;
insert into auth.users (id, email, created_at, updated_at) values
  ('00000000-0000-4000-d700-000000000001', 'secretaria@teste-agenda-chave.acpm.invalid', now(), now()),
  ('00000000-0000-4000-d700-000000000002', 'operador@teste-agenda-chave.acpm.invalid', now(), now()),
  ('00000000-0000-4000-d700-000000000003', 'gestor@teste-agenda-chave.acpm.invalid', now(), now());
insert into public.perfis (usuario, perfil, nome) values
  ('00000000-0000-4000-d700-000000000001', 'secretaria', 'Secretaria de teste'),
  ('00000000-0000-4000-d700-000000000002', 'operador', 'Operador de teste'),
  ('00000000-0000-4000-d700-000000000003', 'gestor', 'Gestor de teste');
-- A missão do curso dos casos (CURSO_DOS_CASOS)
insert into public.cursos (sigla, nome, ordem) values ('ZZ1', 'Curso dos casos da agenda', 997);
insert into public.fases_do_curso (id, curso, nome, ordem) values ('00000000-0000-4000-9101-000000000001', 'ZZ1', 'Fase 1', 0);
insert into public.missoes_do_curso (id, curso, fase, codigo, nome, tipo_de_missao, recurso, horas, ordem) values
  ('00000000-0000-4000-9102-000000000001', 'ZZ1', '00000000-0000-4000-9101-000000000001', 'NAV-150NM', 'NAV-150NM', 'Navegação', 'C152', 3, 0);

-- A data dos pedidos: no prazo, sem que ela nem o dia seguinte sejam um domingo
create function pg_temp.d() returns date language sql as $$
  select current_date + 5 + case extract(isodow from current_date + 5) when 7 then 1 when 6 then 2 else 0 end $$;
create function pg_temp.como(p_quem text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-d700-00000000000' || case p_quem
    when 'secretaria' then '1' when 'operador' then '2' when 'gestor' then '3' end, 'role', 'authenticated')::text, true) $$;
create function pg_temp.chave(p_letra text) returns uuid language sql as $$
  select ('00000000-0000-4000-9103-00000000000' || case p_letra when 'A' then '1' when 'B' then '2' end)::uuid $$;
-- Os pedidos registrados, numerados na ordem, e as respostas dos passos
create temp table ids (n serial, id bigint not null unique);
create temp table respostas (n serial, resposta text not null);
grant all on ids, ids_n_seq, respostas, respostas_n_seq to public;
-- Antes de cada caso (pelo dono da tabela): nenhum pedido
create function pg_temp.limpar() returns void language sql as $$
  delete from public.solicitacoes; truncate pg_temp.ids, pg_temp.respostas restart identity $$;
-- Um registro pela função de 17 argumentos: o pedido de base dos casos (pedidoDosCasos) com as diferenças (p), pela conta e
-- com a chave. A recusa desfaz só o passo
create function pg_temp.passo(p_como text, p_chave text, p jsonb default '{}') returns void language plpgsql as $$
declare
  t jsonb := '{"dias":0,"aluno":1000,"missao":"Navegação","horario":"08:20","horas":1,"registrado_por":"Maria","observacao":null,"recurso":"C152","missaoDoCurso":null,"horario2":null,"aprovar":false}'::jsonb || p;
  v_id bigint;
  r text;
  codigo text;
  dica text;
begin
  perform pg_temp.como(p_como);
  begin
    v_id := public.registrar_solicitacao(pg_temp.d() + (t ->> 'dias')::int, (t ->> 'aluno')::int, 'Aluno de teste', t ->> 'missao', 'horario', t ->> 'horario',
      (t ->> 'horas')::numeric, t ->> 'registrado_por', t ->> 'observacao', false, t ->> 'recurso', (t ->> 'missaoDoCurso')::uuid, false,
      t ->> 'horario2', (t ->> 'aprovar')::boolean, false, pg_temp.chave(p_chave));
    if not exists (select 1 from pg_temp.ids i where i.id = v_id) then
      insert into pg_temp.ids (id) values (v_id);
    end if;
    r := (select i.n::text from pg_temp.ids i where i.id = v_id);
  exception when others then
    get stacked diagnostics codigo = returned_sqlstate, dica = pg_exception_hint;
    r := codigo || coalesce(' ' || nullif(dica, ''), '');
  end;
  insert into pg_temp.respostas (resposta) values (r);
end;
$$;
-- Aprovar, retirar a aprovação ou cancelar o pedido de número p_n (sem resposta)
create function pg_temp.mexer(p_como text, p_o_que text, p_n integer) returns void language plpgsql as $$
declare
  v_id bigint := (select i.id from pg_temp.ids i where i.n = p_n);
begin
  perform pg_temp.como(p_como);
  if p_o_que = 'aprovar' then
    perform public.aprovar_solicitacoes(array[v_id]);
  elsif p_o_que = 'retirar' then
    perform public.retirar_aprovacao_da_solicitacao(v_id);
  else
    perform public.cancelar_solicitacao(v_id, 'Maria');
  end if;
end;
$$;
-- As respostas, na ordem, e quantos pedidos ficam (lidos pelo operador)
create function pg_temp.resultado() returns text language plpgsql as $$
begin
  perform pg_temp.como('operador');
  return (select string_agg(resposta, ' · ' order by n) from pg_temp.respostas) || ' | ' || (select count(*) from public.solicitacoes);
end;
$$;

-- A coluna e as funções
select has_column('public', 'solicitacoes', 'chave_do_registro', 'a agenda guarda a chave do registro');
select col_is_null('public', 'solicitacoes', 'chave_do_registro', 'a chave pode faltar (os pedidos de antes e os das abas do app de antes)');
select col_is_unique('public', 'solicitacoes', 'chave_do_registro', 'a chave é única');
select is((select array_agg(p.pronargs order by p.pronargs) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'registrar_solicitacao'
  and p.pronargs >= 16), array[16, 17]::smallint[], 'a de 17 argumentos, com a chave, e a de 16, que fica para as abas do app de antes');
select ok((select p.prosecdef and p.proconfig = array['search_path=""'] and p.pronargdefaults = 0 from pg_proc p
  where p.oid = 'public.registrar_solicitacao(date, integer, text, text, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean, boolean, uuid)'::regprocedure), 'a de 17 é security definer, com o search_path vazio e sem valor padrão');
select ok(has_function_privilege('authenticated', 'public.registrar_solicitacao(date, integer, text, text, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean, boolean, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.registrar_solicitacao(date, integer, text, text, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean, boolean, uuid)', 'execute'), 'só quem está conectado chama a de 17');
select ok(not has_table_privilege('anon', 'public.solicitacoes', 'select'), 'quem não está conectado não lê a chave');
select throws_ok($$ insert into public.solicitacoes (data, aluno, aluno_nome, missao, janela, horario, registrado_por, chave_do_registro)
  select current_date, 1, 'A', 'B', 'horario', '08:20', 'C', pg_temp.chave('A') from generate_series(1, 2) $$, '23505', null, 'duas linhas nunca têm a mesma chave');

-- Os casos (gerados de CASOS_DA_CHAVE)
reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A');
select is(pg_temp.resultado(), '1 · 1 | 1', 'a chave repetida: o id do mesmo pedido, sem outro');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'B');
select pg_temp.passo('secretaria', 'A');
select is(pg_temp.resultado(), '1 · 2 · 1 | 2', 'chaves diferentes: dois pedidos iguais');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', null);
select pg_temp.passo('secretaria', null);
select is(pg_temp.resultado(), '1 · 2 | 2', 'sem a chave: dois pedidos iguais');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', null, '{"missao":"Voo Local","aluno":2001}');
select pg_temp.passo('secretaria', null, '{"missao":"Voo Local","aluno":2002}');
select pg_temp.passo('secretaria', null, '{"missao":"Voo Local","aluno":2003}');
select pg_temp.passo('secretaria', null, '{"missao":"Voo Local","aluno":2004}');
select pg_temp.passo('secretaria', null, '{"missao":"Voo Local","aluno":2005}');
select pg_temp.passo('secretaria', 'A', '{"missao":"Voo Local"}');
select pg_temp.passo('secretaria', 'A', '{"missao":"Voo Local"}');
select pg_temp.passo('secretaria', 'B', '{"missao":"Voo Local"}');
select is(pg_temp.resultado(), '1 · 2 · 3 · 4 · 5 · 6 · 6 · PT422 locais | 6', 'a chave repetida com o horário cheio: o id do mesmo pedido, sem a confirmação');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A', '{"observacao":" de manhã ","registrado_por":" Maria ","horas":1.04}');
select pg_temp.passo('secretaria', 'A', '{"observacao":"de manhã"}');
select is(pg_temp.resultado(), '1 · 1 | 1', 'a chave repetida com os textos e as horas a arrumar: o id do mesmo pedido');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A', '{"missao":"Ground C152","recurso":"Sala Ground","horas":3}');
select pg_temp.passo('secretaria', 'A', '{"missao":"Ground C152","recurso":"Sala Ground","horas":null}');
select is(pg_temp.resultado(), '1 · 1 | 1', 'a chave repetida de um Ground, sem as horas: o id do mesmo pedido');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A', '{"horario2":"08:20"}');
select pg_temp.passo('secretaria', 'A');
select is(pg_temp.resultado(), '22023 horario2 · 1 | 1', 'a recusa não gasta a chave: o pedido corrigido é registrado');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A', '{"aluno":1001}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida com outro aluno: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A', '{"dias":1}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida com outra data: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A', '{"missao":"Voo Local"}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida com outra missão: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A', '{"recurso":"C172"}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida com outro recurso: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A', '{"horario":"10:10"}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida com outro horário: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A', '{"horario2":"10:10"}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida com a 2ª preferência: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A', '{"horario2":"10:10"}');
select pg_temp.passo('secretaria', 'A', '{"horario2":null}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida sem a 2ª preferência: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A', '{"missaoDoCurso":"00000000-0000-4000-9102-000000000001"}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida com a missão do curso: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A', '{"horas":2}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida com outra duração: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A', '{"horas":null}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida sem a duração: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A', '{"observacao":"outra"}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida com outra observação: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('secretaria', 'A', '{"registrado_por":"João"}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave repetida anotada por outra pessoa: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.mexer('secretaria', 'cancelar', 1);
select pg_temp.passo('secretaria', 'A');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave de um pedido cancelado: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('operador', 'A', '{"aprovar":true}');
select pg_temp.passo('operador', 'A', '{"aprovar":true}');
select is(pg_temp.resultado(), '1 · 1 | 1', 'a chave repetida do operador que aprova: o id do mesmo pedido');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('operador', 'A');
select pg_temp.passo('operador', 'A', '{"aprovar":true}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave de um pedido que aguarda, agora com a aprovação: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('operador', 'A');
select pg_temp.mexer('operador', 'aprovar', 1);
select pg_temp.passo('operador', 'A');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave de um pedido que alguém aprovou: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('operador', 'A', '{"aprovar":true}');
select pg_temp.mexer('operador', 'retirar', 1);
select pg_temp.passo('operador', 'A', '{"aprovar":true}');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave de um pedido de aprovação retirada: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('operador', 'A');
select pg_temp.passo('secretaria', 'A');
select is(pg_temp.resultado(), '1 · PT409 chave | 1', 'a chave de outra conta: recusada (chave)');

reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.passo('secretaria', 'A');
select pg_temp.passo('gestor', 'A');
select is(pg_temp.resultado(), '1 · 42501 | 1', 'quem não registra pedidos não usa a chave');

-- As abas do app de antes: a de 16 argumentos, pelos nomes (como o PostgREST a chama), registra sem a chave
reset role; select pg_temp.limpar(); set local role authenticated;
select pg_temp.como('secretaria');
select public.registrar_solicitacao(p_data => pg_temp.d(), p_aluno => 1000, p_aluno_nome => 'Aluno de teste', p_missao => 'Navegação', p_janela => 'horario', p_horario => '08:20',
  p_horas => 1, p_registrado_por => 'Maria', p_observacao => null, p_excecao => false, p_recurso => 'C152', p_missao_do_curso => null, p_confirmar_limite => false,
  p_horario2 => null, p_aprovar => false, p_esperar => false) from generate_series(1, 2);
select is((select array_agg(chave_do_registro) from public.solicitacoes), array[null, null]::uuid[], 'pela de 16 argumentos, dois registros são dois pedidos, sem a chave');
select pg_temp.passo('secretaria', 'B');
select is((select count(*)::int from public.solicitacoes where chave_do_registro = pg_temp.chave('B')), 1, 'pela de 17, a chave fica no pedido');

select * from finish();
rollback;
