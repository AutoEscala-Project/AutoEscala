-- A edição dos pedidos da agenda (a migração 20261203100000_pedidos_editaveis): as colunas, a função editar_solicitacao e
-- quem a chama. Cada caso de test/helpers/casos-da-edicao.js é uma verificação daqui, com o nome do caso na descrição
-- (test/unit/espelho-do-banco.test.js confere): os pedidos existentes do caso, gravados direto na tabela (a Navegação às
-- 08:20, no C152, por 1 h, do aluno 1000, registrada pela Maria), e a edição do pedido a pela conta do caso, com a edição
-- de base (a Navegação às 10:10, no C172, por 2 h, por Joana) e as diferenças do caso. O resultado: a resposta ("ok", ou o
-- código e a dica da recusa) e o pedido a depois dela. As datas são as de São Paulo (o current_date do servidor é o de
-- UTC), com o curso ZZ1 dos casos.
-- Roda dentro de uma transação desfeita no final.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(50);

delete from public.solicitacoes;
insert into auth.users (id, email, created_at, updated_at) values
  ('00000000-0000-4000-d800-000000000001', 'secretaria@teste-agenda-edicao.acpm.invalid', now(), now()),
  ('00000000-0000-4000-d800-000000000002', 'operador@teste-agenda-edicao.acpm.invalid', now(), now()),
  ('00000000-0000-4000-d800-000000000003', 'gestor@teste-agenda-edicao.acpm.invalid', now(), now()),
  ('00000000-0000-4000-d800-000000000004', 'sem-perfil@teste-agenda-edicao.acpm.invalid', now(), now()),
  ('00000000-0000-4000-d800-000000000005', 'admin@teste-agenda-edicao.acpm.invalid', now(), now());
insert into public.perfis (usuario, perfil, nome) values
  ('00000000-0000-4000-d800-000000000001', 'secretaria', 'Secretaria de teste'),
  ('00000000-0000-4000-d800-000000000002', 'operador', 'Operador de teste'),
  ('00000000-0000-4000-d800-000000000003', 'gestor', 'Gestor de teste'),
  ('00000000-0000-4000-d800-000000000005', 'administrador', 'Admin de teste');

-- O curso ZZ1 dos casos (CURSO_DOS_CASOS): a Fase 1, com a NAV-150NM (Navegação) e a LOC-01 (Voo Local)
insert into public.cursos (sigla, nome, ordem) values ('ZZ1', 'Curso dos casos da agenda', 997);
insert into public.fases_do_curso (id, curso, nome, ordem, removida) values
  ('00000000-0000-4000-9101-000000000001', 'ZZ1', 'Fase 1', 0, false);
insert into public.missoes_do_curso (id, curso, fase, codigo, nome, tipo_de_missao, recurso, horas, ordem, removida) values
  ('00000000-0000-4000-9102-000000000001', 'ZZ1', '00000000-0000-4000-9101-000000000001', 'NAV-150NM', 'NAV-150NM', 'Navegação', 'C152', 3, 0, false),
  ('00000000-0000-4000-9102-000000000002', 'ZZ1', '00000000-0000-4000-9101-000000000001', 'LOC-01', 'LOC-01', 'Voo Local', 'C152', 1, 1, false);

-- As datas dos casos, de hoje em São Paulo: aberta (no prazo), fechada (hoje, ou a segunda quando hoje é domingo: fora do
-- prazo, sem ter passado) e passada (antes de hoje, nunca um domingo)
create function pg_temp.hoje() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function pg_temp.d(p_rotulo text) returns date language sql as $$
  select case p_rotulo
    when 'aberta' then pg_temp.hoje() + 5 + case when extract(isodow from pg_temp.hoje() + 5) = 7 then 1 else 0 end
    when 'fechada' then pg_temp.hoje() + case when extract(isodow from pg_temp.hoje()) = 7 then 1 else 0 end
    when 'passada' then pg_temp.hoje() - 2 - case when extract(isodow from pg_temp.hoje() - 2) = 7 then 1 else 0 end
  end $$;
-- A conta do caso
create function pg_temp.como(p_quem text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-d800-00000000000' || case p_quem
    when 'secretaria' then '1' when 'operador' then '2' when 'gestor' then '3' when 'semPerfil' then '4' when 'administrador' then '5' end,
    'role', 'authenticated')::text, true) $$;
-- Os pedidos do caso pela chave, e a resposta da edição
create temp table ids (chave text primary key, id bigint not null);
create temp table respostas (n serial, resposta text);
grant all on ids, respostas, respostas_n_seq to public;
create function pg_temp.id(p_chave text) returns bigint language sql as $$ select coalesce((select id from pg_temp.ids where chave = p_chave), -1) $$;
-- Antes de cada caso (pelo dono da tabela): nenhum pedido, e os existentes do caso
create function pg_temp.limpar() returns void language sql as $$
  delete from public.solicitacoes; delete from pg_temp.ids; delete from pg_temp.respostas $$;
create function pg_temp.existente(p_chave text, p_data text, p_missao text default 'Navegação', p_horario text default '08:20',
  p_recurso text default 'C152', p_aluno integer default 1000, p_cancelada boolean default false, p_confirmado boolean default false,
  p_aprovada boolean default false) returns void language sql as $$
  with nova as (
    insert into public.solicitacoes (data, aluno, aluno_nome, missao, janela, horario, horas, recurso, registrado_por,
      limite_confirmado_por, limite_confirmado_em, aprovada_em, aprovada_por, cancelada_em, cancelada_por)
    values (pg_temp.d(p_data), p_aluno, 'Aluno ' || p_aluno, p_missao, 'horario', p_horario, 1, p_recurso, 'Maria',
      case when p_confirmado then 'Secretaria de teste' end, case when p_confirmado then now() end,
      case when p_aprovada then now() end, case when p_aprovada then 'Operador de teste' end,
      case when p_cancelada then now() end, case when p_cancelada then 'Maria' end)
    returning id
  )
  insert into pg_temp.ids select p_chave, id from nova $$;
-- Seis (ou cinco) voos locais às 08:20 da data aberta, além do pedido a
create function pg_temp.locais(p_n integer) returns void language plpgsql as $$
begin
  for n in 0 .. p_n - 1 loop
    perform pg_temp.existente('l' || n, 'aberta', 'Voo Local', p_aluno => 2000 + n);
  end loop;
end;
$$;
-- A resposta guardada ("ok" ou o código e a dica da recusa: nada do passo recusado fica)
create function pg_temp.passo(p_sql text) returns void language plpgsql as $$
declare
  r text;
  codigo text;
  dica text;
begin
  begin
    execute p_sql into r;
    r := coalesce(nullif(r, ''), 'ok');
  exception when others then
    get stacked diagnostics codigo = returned_sqlstate, dica = pg_exception_hint;
    r := codigo || coalesce(' ' || nullif(dica, ''), '');
  end;
  insert into pg_temp.respostas (resposta) values (r);
end;
$$;
-- Editar o pedido da chave com a edição de base e as diferenças do caso: "ok" quando a resposta é a editada_em gravada
create function pg_temp.editar(p_chave text, p_missao text default 'Navegação', p_horario text default '10:10', p_horas numeric default 2,
  p_editada_por text default 'Joana', p_observacao text default ' mudou o horário ', p_excecao boolean default false,
  p_recurso text default 'C172', p_missao_do_curso uuid default null, p_confirmar boolean default false, p_horario2 text default null,
  p_esperar boolean default false) returns text language plpgsql as $$
declare
  em timestamptz;
begin
  em := public.editar_solicitacao(p_id => pg_temp.id(p_chave), p_missao => p_missao, p_horario => p_horario, p_horas => p_horas,
    p_editada_por => p_editada_por, p_observacao => p_observacao, p_excecao => p_excecao, p_recurso => p_recurso,
    p_missao_do_curso => p_missao_do_curso, p_confirmar_limite => p_confirmar, p_horario2 => p_horario2, p_esperar => p_esperar);
  if em is distinct from (select editada_em from public.solicitacoes where id = pg_temp.id(p_chave)) then
    return 'a resposta não é a editada_em';
  end if;
  return 'ok';
end;
$$;
-- A resposta e o pedido a depois dela (lido pelo operador): a missão, o horário, a 2ª preferência, as horas, o recurso, a
-- missão do curso, a observação, quem editou, a confirmação do 7º voo local, e a aprovação e o cancelamento, quando há
create function pg_temp.resultado() returns text language plpgsql as $$
declare
  antes text := current_setting('request.jwt.claims', true);
  r text;
begin
  perform pg_temp.como('operador');
  r := coalesce((select string_agg(resposta, ' · ' order by n) from pg_temp.respostas), '') || ' | ' || coalesce((
    select concat_ws(' ', s.missao, s.horario, coalesce(s.horario2, '-'), s.horas::text || ' h', s.recurso, coalesce(s.missao_do_curso::text, '-'),
      coalesce('"' || s.observacao || '"', '-'), coalesce('por ' || s.editada_por, 'sem edição'),
      case when s.limite_confirmado_em is not null then 'confirmado' else 'sem confirmação' end,
      case when s.aprovada_em is not null then 'aprovada' end, case when s.cancelada_em is not null then 'cancelada' end)
    from public.solicitacoes s where s.id = pg_temp.id('a')), '');
  perform set_config('request.jwt.claims', antes, true);
  return r;
end;
$$;

-- As colunas, a função e quem a chama
select has_column('public', 'solicitacoes', 'editada_em', 'a agenda guarda quando o pedido foi editado');
select has_column('public', 'solicitacoes', 'editada_por', 'a agenda guarda quem editou (o nome digitado)');
select has_column('public', 'solicitacoes', 'editada_usuario', 'a agenda guarda a conta que editou');
select has_function('public', 'editar_solicitacao',
  array['bigint', 'text', 'text', 'numeric', 'text', 'text', 'boolean', 'text', 'uuid', 'boolean', 'text', 'boolean'],
  'a função da edição, com 12 argumentos');
select ok(has_function_privilege('authenticated', 'public.editar_solicitacao(bigint, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.editar_solicitacao(bigint, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean)', 'execute'),
  'só quem está conectado chama a edição');
select ok((select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p
  where p.oid = 'public.editar_solicitacao(bigint, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean)'::regprocedure),
  'a edição é security definer, com o search_path vazio');
select throws_ok($$ insert into public.solicitacoes (data, aluno, aluno_nome, missao, janela, horario, registrado_por, editada_por)
  values (current_date, 1, 'A', 'B', 'horario', '08:20', 'C', '') $$, '23514', null, 'quem editou não fica em branco na tabela');

set local role authenticated;

-- Quem edita (os casos)
reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('secretaria');
select pg_temp.passo($$ select pg_temp.editar('a') $$);
select is(pg_temp.resultado(), 'ok | Navegação 10:10 - 2.0 h C172 - "mudou o horário" por Joana sem confirmação',
  'a secretaria edita o pedido: o mesmo id, com os dados novos');
select results_eq($$ select data = pg_temp.d('aberta'), aluno, aluno_nome, registrado_por, janela, editada_usuario, editada_em is not null, count(*) over ()
  from public.solicitacoes where id = pg_temp.id('a') $$,
  $$ values (true, 1000, 'Aluno 1000'::text, 'Maria'::text, 'horario'::text, '00000000-0000-4000-d800-000000000001'::uuid, true, 1::bigint) $$,
  'a edição fica no mesmo id, com a data, o aluno e quem registrou, e guarda a conta que editou');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Voo Local', p_horario => '07:30', p_horas => 1.04, p_observacao => '  ',
  p_horario2 => '09:00', p_editada_por => ' Coordenação ') $$);
select is(pg_temp.resultado(), 'ok | Voo Local 07:30 09:00 1.0 h C172 - - por Coordenação sem confirmação',
  'o operador edita o pedido: a duração arredondada e a observação em branco vazia');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('administrador');
select pg_temp.passo($$ select pg_temp.editar('a') $$);
select is(pg_temp.resultado(), 'ok | Navegação 10:10 - 2.0 h C172 - "mudou o horário" por Joana sem confirmação', 'o administrador edita o pedido');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('gestor');
select pg_temp.passo($$ select pg_temp.editar('a') $$);
select is(pg_temp.resultado(), '42501 | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'o gestor não edita pedidos');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('semPerfil');
select pg_temp.passo($$ select pg_temp.editar('a') $$);
select is(pg_temp.resultado(), '42501 | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'conta sem perfil não edita pedidos');

-- O pedido (os casos)
reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta', p_cancelada => true); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a') $$);
select is(pg_temp.resultado(), 'P0002 | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação cancelada', 'o pedido cancelado não é editado');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('x') $$);
select is(pg_temp.resultado(), 'P0002 | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'o id que não existe: recusado');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'passada'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_excecao => true) $$);
select is(pg_temp.resultado(), 'PT403 passada | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação',
  'o pedido de uma data que já passou não é editado, nem pela exceção');

-- Quem editou, o horário e a duração (os casos)
reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_editada_por => '  ') $$);
select is(pg_temp.resultado(), '22023 editada_por | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'sem quem editou: recusado (editada_por)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_horario => '8:20') $$);
select is(pg_temp.resultado(), '22023 horario | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'o horário fora do formato HH:MM: recusado (horario)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_horas => 5.5) $$);
select is(pg_temp.resultado(), '22023 horas | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'a duração acima de 5 h: recusada (horas)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_horas => null) $$);
select is(pg_temp.resultado(), '22023 horas | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'sem a duração: recusada (horas)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Ground C152', p_recurso => 'Sala Ground', p_horas => null) $$);
select is(pg_temp.resultado(), 'ok | Ground C152 10:10 - 1.5 h Sala Ground - "mudou o horário" por Joana sem confirmação', 'o Ground sem as horas: 1,5 h');

-- O recurso, os horários fixos e a missão do curso (os casos)
reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_recurso => '  ') $$);
select is(pg_temp.resultado(), '22023 recurso | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'sem recurso: recusado (recurso)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Noturno', p_horario => '17:30', p_recurso => 'C152', p_horas => 4) $$);
select is(pg_temp.resultado(), '22023 recurso | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'recurso que a missão não permite: recusado (recurso)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Noturno', p_horario => '16:20', p_recurso => 'C172', p_horas => 4) $$);
select is(pg_temp.resultado(), '22023 horario | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'Noturno fora das 17:30: recusado (horario)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Voo Solo', p_horario => '06:30', p_recurso => 'PA-34', p_horas => 1) $$);
select is(pg_temp.resultado(), 'ok | Voo Solo 06:30 - 1.0 h PA-34 - "mudou o horário" por Joana sem confirmação', 'Voo Solo às 06:30: aceito');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao_do_curso => '00000000-0000-4000-9102-000000000009') $$);
select is(pg_temp.resultado(), '22023 missao | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'missão do curso que não existe: recusada (missao)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Voo Local', p_missao_do_curso => '00000000-0000-4000-9102-000000000001') $$);
select is(pg_temp.resultado(), '22023 missao | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'missão do curso de outro tipo: recusada (missao)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao_do_curso => '00000000-0000-4000-9102-000000000001', p_horas => 3) $$);
select is(pg_temp.resultado(), 'ok | Navegação 10:10 - 3.0 h C172 00000000-0000-4000-9102-000000000001 "mudou o horário" por Joana sem confirmação',
  'a missão do curso: guardada no pedido');

-- A 2ª preferência e a lista de espera (os casos)
reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_horario2 => '10:10') $$);
select is(pg_temp.resultado(), '22023 horario2 | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'a 2ª preferência igual à 1ª: recusada (horario2)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Voo Solo', p_horario => '06:30', p_recurso => 'C152', p_horas => 1, p_horario2 => '08:20') $$);
select is(pg_temp.resultado(), '22023 horario2 | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'a 2ª preferência no Voo Solo: recusada (horario2)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_confirmar => true, p_esperar => true) $$);
select is(pg_temp.resultado(), '22023 esperar | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'a confirmação e a lista de espera juntas: recusadas (esperar)');

-- O limite de voos locais no horário (os casos)
reset role; select pg_temp.limpar(); select pg_temp.locais(6); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('secretaria');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Voo Local', p_horario => '08:20', p_recurso => 'C152') $$);
select is(pg_temp.resultado(), 'PT422 locais | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'o 7º voo local sem a confirmação: recusado (locais)');

reset role; select pg_temp.limpar(); select pg_temp.locais(6); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Voo Local', p_horario => '08:20', p_recurso => 'C152', p_confirmar => true) $$);
select is(pg_temp.resultado(), 'ok | Voo Local 08:20 - 2.0 h C152 - "mudou o horário" por Joana confirmado', 'o 7º voo local confirmado: a confirmação fica registrada');
select results_eq($$ select limite_confirmado_por, limite_confirmado_em = editada_em from public.solicitacoes where id = pg_temp.id('a') $$,
  $$ values ('Operador de teste'::text, true) $$, 'a confirmação nova guarda o nome da conta e a hora da edição');

reset role; select pg_temp.limpar(); select pg_temp.locais(6); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Voo Local', p_horario => '08:20', p_recurso => 'C152', p_esperar => true) $$);
select is(pg_temp.resultado(), 'ok | Voo Local 08:20 - 2.0 h C152 - "mudou o horário" por Joana sem confirmação', 'o 7º voo local na lista de espera: editado sem a confirmação');

reset role; select pg_temp.limpar(); select pg_temp.locais(6);
select pg_temp.existente('a', 'aberta', 'Voo Local', p_confirmado => true);
set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Voo Local', p_horario => '08:20', p_recurso => 'C152') $$);
select is(pg_temp.resultado(), 'ok | Voo Local 08:20 - 2.0 h C152 - "mudou o horário" por Joana confirmado',
  'o 7º voo local já confirmado, no mesmo horário e na mesma missão: a confirmação fica');
select results_eq($$ select limite_confirmado_por, limite_confirmado_em < editada_em or limite_confirmado_em = editada_em from public.solicitacoes where id = pg_temp.id('a') $$,
  $$ values ('Secretaria de teste'::text, true) $$, 'a confirmação que fica guarda quem confirmou antes');

reset role; select pg_temp.limpar(); select pg_temp.locais(6);
select pg_temp.existente('a', 'aberta', 'Voo Local', p_confirmado => true);
set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'TGL (TMA)', p_horario => '08:20', p_recurso => 'C152') $$);
select is(pg_temp.resultado(), 'PT422 locais | Voo Local 08:20 - 1.0 h C152 - - sem edição confirmado',
  'o 7º voo local já confirmado, noutra missão local: recusado sem nova confirmação (locais)');

reset role; select pg_temp.limpar(); select pg_temp.locais(5); select pg_temp.existente('a', 'aberta', 'Voo Local'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Voo Local', p_horario => '08:20', p_recurso => 'C152') $$);
select is(pg_temp.resultado(), 'ok | Voo Local 08:20 - 2.0 h C152 - "mudou o horário" por Joana sem confirmação',
  'o voo local num horário com outros 5: aceito (o pedido não conta a si mesmo)');

reset role; select pg_temp.limpar(); select pg_temp.locais(5);
select pg_temp.existente('a', 'aberta', 'Voo Local', p_confirmado => true);
set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_missao => 'Voo Local', p_horario => '10:10', p_recurso => 'C152') $$);
select is(pg_temp.resultado(), 'ok | Voo Local 10:10 - 2.0 h C152 - "mudou o horário" por Joana sem confirmação', 'com vaga no horário, a confirmação de antes sai');

reset role; select pg_temp.limpar(); select pg_temp.locais(6);
select pg_temp.existente('a', 'aberta', 'Voo Local', p_confirmado => true);
set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_horario => '08:20') $$);
select is(pg_temp.resultado(), 'ok | Navegação 08:20 - 2.0 h C172 - "mudou o horário" por Joana sem confirmação', 'o voo local confirmado que vira navegação: a confirmação sai');

-- O prazo e a exceção da coordenação (os casos)
reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'fechada'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a') $$);
select is(pg_temp.resultado(), 'PT403 prazo | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'fora do prazo, sem a exceção: recusado (prazo)');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'fechada'); set local role authenticated;
select pg_temp.como('secretaria');
select pg_temp.passo($$ select pg_temp.editar('a', p_excecao => true) $$);
select is(pg_temp.resultado(), '42501 excecao | Navegação 08:20 - 1.0 h C152 - - sem edição sem confirmação', 'a secretaria não edita pela exceção da coordenação');

reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'fechada'); set local role authenticated;
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_excecao => true) $$);
select is(pg_temp.resultado(), 'ok | Navegação 10:10 - 2.0 h C172 - "mudou o horário" por Joana sem confirmação', 'o operador edita fora do prazo pela exceção da coordenação');
select is((select excecao from public.solicitacoes where id = pg_temp.id('a')), false, 'a coluna excecao continua dizendo como o pedido foi registrado');

-- A aprovação de antes (o caso)
reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta', p_aprovada => true); set local role authenticated;
select pg_temp.como('secretaria');
select pg_temp.passo($$ select pg_temp.editar('a') $$);
select is(pg_temp.resultado(), 'ok | Navegação 10:10 - 2.0 h C172 - "mudou o horário" por Joana sem confirmação aprovada', 'a aprovação de antes não muda com a edição');
select results_eq($$ select aprovada_por, aprovacao_retirada_em from public.solicitacoes where id = pg_temp.id('a') $$,
  $$ values ('Operador de teste'::text, null::timestamptz) $$, 'quem aprovou fica');

-- A edição de novo troca a de antes
reset role; select pg_temp.limpar(); select pg_temp.existente('a', 'aberta'); set local role authenticated;
select pg_temp.como('secretaria');
select pg_temp.passo($$ select pg_temp.editar('a') $$);
select pg_temp.como('operador');
select pg_temp.passo($$ select pg_temp.editar('a', p_editada_por => 'Coordenação', p_horas => 3) $$);
select is(pg_temp.resultado(), 'ok · ok | Navegação 10:10 - 3.0 h C172 - "mudou o horário" por Coordenação sem confirmação', 'a edição de novo troca a de antes');
select is((select editada_usuario from public.solicitacoes where id = pg_temp.id('a')), '00000000-0000-4000-d800-000000000002'::uuid, 'com a conta da última edição');

-- O anônimo não edita
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select public.editar_solicitacao(1, 'Navegação', '10:10', 2, 'Joana', null, false, 'C172', null, false, null, false) $$, '42501', null,
  'anônimo não executa a edição');

select * from finish();
rollback;
