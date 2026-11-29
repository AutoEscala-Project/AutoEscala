-- O Excel da escala aberto numa aba nova (migração 20261129200000_planilhas_temporarias.sql): o arquivo vai para o bucket
-- privado exportacoes, e a aba o lê por um link assinado de 1 h. Quem lê a escala (operador, administrador, gestor e
-- secretaria: le_a_escala) envia e lê; a TV (perfil painel), a conta sem perfil e o visitante anônimo, não. O nome é o do
-- app (escala-acpm-AAAA-MM-DD-<uuid>.xlsx: js/planilha-temporaria.js). Só o operador (e o administrador, que
-- perfil_atual() lê como operador) apaga, e só o que passou de 2 h (o link vale 1 h); nada é trocado (sem update).
-- O DELETE direto em storage.objects é bloqueado pelo storage (storage.protect_delete) a não ser com
-- storage.allow_delete_query, como a API do Storage faz: o teste faz o mesmo para conferir a política.
-- Roda dentro de uma transação desfeita no final: não deixa dados no banco.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(27);

insert into auth.users (id, email, created_at, updated_at) values
  ('00000000-0000-4000-a000-000000000061', 'operador@exportacoes.acpm.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000062', 'administrador@exportacoes.acpm.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000063', 'gestor@exportacoes.acpm.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000064', 'secretaria@exportacoes.acpm.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000065', 'painel@exportacoes.acpm.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000066', 'sem-perfil@exportacoes.acpm.invalid', now(), now());
insert into public.perfis (usuario, perfil, nome) values
  ('00000000-0000-4000-a000-000000000061', 'operador', 'Operador de teste'),
  ('00000000-0000-4000-a000-000000000062', 'administrador', 'Administrador de teste'),
  ('00000000-0000-4000-a000-000000000063', 'gestor', 'Gestor de teste'),
  ('00000000-0000-4000-a000-000000000064', 'secretaria', 'Secretaria de teste'),
  ('00000000-0000-4000-a000-000000000065', 'painel', 'TV de teste');

-- Quem chama (o sub do JWT, como o PostgREST e o Storage põem)
create function pg_temp.como(usuario text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', usuario, 'role', 'authenticated')::text, true)
$$;
-- Um nome do app, com o final do uuid dado
create function pg_temp.nome(final text) returns text language sql as $$
  select 'escala-acpm-2099-01-01-00000000-0000-4000-8000-' || lpad(final, 12, '0') || '.xlsx'
$$;
-- Quantas planilhas de teste (do dia 2099-01-01) quem chama vê
create function pg_temp.vistas() returns integer language sql as $$
  select count(*)::integer from storage.objects where bucket_id = 'exportacoes' and name like 'escala-acpm-2099-01-01-%'
$$;

-- O bucket: privado, até 1 MiB, só o .xlsx; e as três políticas
select is((select public from storage.buckets where id = 'exportacoes'), false, 'o bucket exportacoes é privado');
select is((select file_size_limit from storage.buckets where id = 'exportacoes'), 1048576::bigint, 'o bucket aceita até 1 MiB');
select is((select allowed_mime_types from storage.buckets where id = 'exportacoes'),
  array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], 'o bucket aceita só a planilha do Excel');
select is((select array_agg(cmd::text order by cmd::text) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'exportacoes:%'),
  array['DELETE', 'INSERT', 'SELECT'], 'três políticas: enviar, ler e apagar (nenhuma de troca)');

-- Enviar: os perfis da escala
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a000-000000000061');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', pg_temp.nome('1')) $$, 'o operador envia a planilha');
select pg_temp.como('00000000-0000-4000-a000-000000000062');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', pg_temp.nome('2')) $$, 'o administrador envia a planilha');
select pg_temp.como('00000000-0000-4000-a000-000000000063');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', pg_temp.nome('3')) $$, 'o gestor envia a planilha');
select pg_temp.como('00000000-0000-4000-a000-000000000064');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', pg_temp.nome('4')) $$, 'a secretaria envia a planilha');
select pg_temp.como('00000000-0000-4000-a000-000000000065');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', pg_temp.nome('5')) $$, '42501', null, 'a TV não envia');
select pg_temp.como('00000000-0000-4000-a000-000000000066');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', pg_temp.nome('6')) $$, '42501', null, 'a conta sem perfil não envia');

-- O nome tem de ser o do app: nem outro nome, nem uma pasta, nem outra extensão
select pg_temp.como('00000000-0000-4000-a000-000000000061');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', 'x.xlsx') $$, '42501', null, 'outro nome: recusado');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', '../' || pg_temp.nome('7')) $$, '42501', null, 'numa pasta: recusado');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', replace(pg_temp.nome('8'), '.xlsx', '.csv')) $$, '42501', null, 'o .csv: recusado');

-- Ler: os perfis da escala veem as quatro; a TV e a conta sem perfil, nenhuma
select pg_temp.como('00000000-0000-4000-a000-000000000061');
select is(pg_temp.vistas(), 4, 'o operador lê as planilhas');
select pg_temp.como('00000000-0000-4000-a000-000000000062');
select is(pg_temp.vistas(), 4, 'o administrador lê as planilhas');
select pg_temp.como('00000000-0000-4000-a000-000000000063');
select is(pg_temp.vistas(), 4, 'o gestor lê as planilhas');
select pg_temp.como('00000000-0000-4000-a000-000000000064');
select is(pg_temp.vistas(), 4, 'a secretaria lê as planilhas');
select pg_temp.como('00000000-0000-4000-a000-000000000065');
select is(pg_temp.vistas(), 0, 'a TV não lê nenhuma');
select pg_temp.como('00000000-0000-4000-a000-000000000066');
select is(pg_temp.vistas(), 0, 'a conta sem perfil não lê nenhuma');

-- O visitante anônimo: nem envia, nem lê
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', pg_temp.nome('9')) $$, '42501', null, 'o anônimo não envia');
select is(pg_temp.vistas(), 0, 'o anônimo não lê nenhuma');

-- Trocar: sem política de update, nada muda
reset role;
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a000-000000000061');
update storage.objects set metadata = '{"trocada": true}' where bucket_id = 'exportacoes' and name = pg_temp.nome('1');
reset role;
select is((select metadata from storage.objects where bucket_id = 'exportacoes' and name = pg_temp.nome('1')), null, 'o operador não troca a planilha enviada');

-- Apagar (a limpeza do app, pela API do Storage): só o operador e o administrador, só o que passou de 2 h
insert into storage.objects (bucket_id, name, created_at) values
  ('exportacoes', pg_temp.nome('a1'), now() - interval '3 hours'),
  ('exportacoes', pg_temp.nome('a2'), now() - interval '3 hours'),
  ('exportacoes', pg_temp.nome('a3'), now() - interval '3 hours'),
  ('exportacoes', pg_temp.nome('a4'), now() - interval '30 minutes');
set local storage.allow_delete_query = 'true';
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a000-000000000063');
delete from storage.objects where bucket_id = 'exportacoes' and name = pg_temp.nome('a3');
select pg_temp.como('00000000-0000-4000-a000-000000000061');
delete from storage.objects where bucket_id = 'exportacoes' and name in (pg_temp.nome('a1'), pg_temp.nome('a4'));
select pg_temp.como('00000000-0000-4000-a000-000000000062');
delete from storage.objects where bucket_id = 'exportacoes' and name = pg_temp.nome('a2');
reset role;
select is((select count(*)::integer from storage.objects where name = pg_temp.nome('a1')), 0, 'o operador apaga a planilha de 3 h atrás');
select is((select count(*)::integer from storage.objects where name = pg_temp.nome('a4')), 1, 'o operador não apaga a de 30 min atrás (o link ainda pode valer)');
select is((select count(*)::integer from storage.objects where name = pg_temp.nome('a2')), 0, 'o administrador apaga a de 3 h atrás');
select is((select count(*)::integer from storage.objects where name = pg_temp.nome('a3')), 1, 'o gestor não apaga nada');
select is((select count(*)::integer from storage.objects where bucket_id = 'exportacoes' and name like 'escala-acpm-2099-01-01-%'), 6,
  'sobram as quatro enviadas, a recente e a que o gestor tentou apagar');

select * from finish();
rollback;
