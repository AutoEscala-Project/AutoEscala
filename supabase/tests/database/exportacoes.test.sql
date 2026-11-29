-- O Excel da escala aberto numa aba nova (migração 20261129200000_planilhas_temporarias.sql): o arquivo vai para o bucket
-- privado exportacoes, e a aba o lê por um link assinado de 1 h. Quem lê a escala (operador, administrador, gestor e
-- secretaria: le_a_escala) envia; a TV (perfil painel), a conta sem perfil e o visitante anônimo, não. O nome é o do
-- app (escala-acpm-AAAA-MM-DD-<uuid>.xlsx: js/planilha-temporaria.js). Cada conta só lê (lista e assina) as planilhas
-- que ela enviou (o owner_id, que a API do Storage põe no envio) e só apaga as dela que passaram de 2 h (o link vale 1 h);
-- nada é trocado (sem update). Nenhuma outra política no esquema storage.
-- O DELETE direto em storage.objects é bloqueado pelo storage (storage.protect_delete) a não ser com
-- storage.allow_delete_query, como a API do Storage faz: o teste faz o mesmo para conferir a política.
-- Roda dentro de uma transação desfeita no final: não deixa dados no banco.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(39);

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
-- A conta de teste com o final dado (61 a 66)
create function pg_temp.conta(final text) returns text language sql as $$
  select '00000000-0000-4000-a000-0000000000' || final
$$;
-- Um nome do app, com o final do uuid dado
create function pg_temp.nome(final text) returns text language sql as $$
  select 'escala-acpm-2099-01-01-00000000-0000-4000-8000-' || lpad(final, 12, '0') || '.xlsx'
$$;
-- Quantas planilhas de teste (do dia 2099-01-01) quem chama vê
create function pg_temp.vistas() returns integer language sql as $$
  select count(*)::integer from storage.objects where bucket_id = 'exportacoes' and name like 'escala-acpm-2099-01-01-%'
$$;
-- O envio como a API do Storage faz: com o owner_id de quem envia
create function pg_temp.enviar(final text) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner_id)
  values ('exportacoes', pg_temp.nome(final), current_setting('request.jwt.claims', true)::json ->> 'sub')
$$;
-- Quantas linhas de uma planilha existem (lido como dono do banco, sem a política)
create function pg_temp.existe(final text) returns integer language sql as $$
  select count(*)::integer from storage.objects where bucket_id = 'exportacoes' and name = pg_temp.nome(final)
$$;
-- Tenta apagar e trocar uma planilha como quem chama: a política só deixa de fora (sem erro), e o papel sem permissão na
-- tabela recebe 42501; nos dois casos a linha fica
create function pg_temp.tentar_apagar(final text) returns void language plpgsql as $$
begin
  delete from storage.objects where bucket_id = 'exportacoes' and name = pg_temp.nome(final);
exception when insufficient_privilege then null;
end
$$;
create function pg_temp.tentar_trocar(final text) returns void language plpgsql as $$
begin
  update storage.objects set metadata = '{"trocada": true}' where bucket_id = 'exportacoes' and name = pg_temp.nome(final);
exception when insufficient_privilege then null;
end
$$;

-- O bucket: privado, até 1 MiB, só o .xlsx
select is((select public from storage.buckets where id = 'exportacoes'), false, 'o bucket exportacoes é privado');
select is((select file_size_limit from storage.buckets where id = 'exportacoes'), 1048576::bigint, 'o bucket aceita até 1 MiB');
select is((select allowed_mime_types from storage.buckets where id = 'exportacoes'),
  array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], 'o bucket aceita só a planilha do Excel');
-- As políticas: as três do bucket e nenhuma outra no esquema storage (uma criada no painel, como "authenticated lê tudo",
-- abriria as planilhas de todos)
select is((select array_agg(tablename::text || ' ' || cmd::text || ' ' || policyname::text order by policyname::text) from pg_policies where schemaname = 'storage'),
  array['objects DELETE exportacoes: cada conta apaga as suas antigas', 'objects SELECT exportacoes: cada conta lê as suas',
    'objects INSERT exportacoes: perfis da escala enviam'], 'três políticas (enviar, ler e apagar; nenhuma de troca) e nenhuma outra no storage');

-- Enviar: os perfis da escala
set local role authenticated;
select pg_temp.como(pg_temp.conta('61'));
select lives_ok($$ select pg_temp.enviar('1') $$, 'o operador envia a planilha');
select pg_temp.como(pg_temp.conta('62'));
select lives_ok($$ select pg_temp.enviar('2') $$, 'o administrador envia a planilha');
select pg_temp.como(pg_temp.conta('63'));
select lives_ok($$ select pg_temp.enviar('3') $$, 'o gestor envia a planilha');
select pg_temp.como(pg_temp.conta('64'));
select lives_ok($$ select pg_temp.enviar('4') $$, 'a secretaria envia a planilha');
select pg_temp.como(pg_temp.conta('65'));
select throws_ok($$ select pg_temp.enviar('5') $$, '42501', null, 'a TV não envia');
select pg_temp.como(pg_temp.conta('66'));
select throws_ok($$ select pg_temp.enviar('6') $$, '42501', null, 'a conta sem perfil não envia');

-- O nome tem de ser o do app: nem outro nome, nem uma pasta, nem outra extensão
select pg_temp.como(pg_temp.conta('61'));
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', 'x.xlsx') $$, '42501', null, 'outro nome: recusado');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', '../' || pg_temp.nome('7')) $$, '42501', null, 'numa pasta: recusado');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', replace(pg_temp.nome('8'), '.xlsx', '.csv')) $$, '42501', null, 'o .csv: recusado');

-- Ler (listar e assinar o link): cada perfil da escala vê só a planilha que enviou; a TV e a conta sem perfil, nenhuma
select pg_temp.como(pg_temp.conta('61'));
select is(pg_temp.vistas(), 1, 'o operador vê só a dele');
select is((select name from storage.objects where bucket_id = 'exportacoes' and name like 'escala-acpm-2099-01-01-%'), pg_temp.nome('1'), 'a do operador é a que ele enviou');
select pg_temp.como(pg_temp.conta('62'));
select is(pg_temp.vistas(), 1, 'o administrador vê só a dele');
select pg_temp.como(pg_temp.conta('63'));
select is(pg_temp.vistas(), 1, 'o gestor vê só a dele');
select pg_temp.como(pg_temp.conta('64'));
select is(pg_temp.vistas(), 1, 'a secretaria vê só a dela');
select pg_temp.como(pg_temp.conta('65'));
select is(pg_temp.vistas(), 0, 'a TV não vê nenhuma');
select pg_temp.como(pg_temp.conta('66'));
select is(pg_temp.vistas(), 0, 'a conta sem perfil não vê nenhuma');

-- O visitante anônimo: nem envia, nem lê
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exportacoes', pg_temp.nome('9')) $$, '42501', null, 'o anônimo não envia');
select is(pg_temp.vistas(), 0, 'o anônimo não vê nenhuma');

-- Trocar: sem política de update, ninguém muda uma planilha (nem a própria)
reset role;
set local role authenticated;
select pg_temp.como(pg_temp.conta('61'));
select pg_temp.tentar_trocar('1');
select pg_temp.como(pg_temp.conta('63'));
select pg_temp.tentar_trocar('3');
select pg_temp.como(pg_temp.conta('64'));
select pg_temp.tentar_trocar('4');
select pg_temp.como(pg_temp.conta('65'));
select pg_temp.tentar_trocar('1');
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.tentar_trocar('2');
reset role;
select is((select count(*)::integer from storage.objects where bucket_id = 'exportacoes' and name like 'escala-acpm-2099-01-01-%' and metadata is not null), 0,
  'ninguém troca uma planilha enviada (o operador, o gestor, a secretaria, a TV e o anônimo)');

-- Apagar (a limpeza do app, pela API do Storage): cada perfil da escala só as dele, e só o que passou de 2 h
insert into storage.objects (bucket_id, name, owner_id, created_at) values
  ('exportacoes', pg_temp.nome('a1'), pg_temp.conta('61'), now() - interval '3 hours'),
  ('exportacoes', pg_temp.nome('a2'), pg_temp.conta('62'), now() - interval '3 hours'),
  ('exportacoes', pg_temp.nome('a3'), pg_temp.conta('63'), now() - interval '3 hours'),
  ('exportacoes', pg_temp.nome('a4'), pg_temp.conta('61'), now() - interval '30 minutes'),
  ('exportacoes', pg_temp.nome('a5'), pg_temp.conta('64'), now() - interval '3 hours'),
  ('exportacoes', pg_temp.nome('a6'), pg_temp.conta('65'), now() - interval '3 hours'),
  ('exportacoes', pg_temp.nome('a7'), pg_temp.conta('66'), now() - interval '3 hours');
set local storage.allow_delete_query = 'true';
set local role authenticated;
-- A antiga dele, a recente dele e a antiga do gestor
select pg_temp.como(pg_temp.conta('61'));
select is((select count(*)::integer from storage.objects where name in (pg_temp.nome('a1'), pg_temp.nome('a4'), pg_temp.nome('a3'))), 2,
  'o operador vê as duas dele, a antiga também (para apagar), e não a do gestor');
select pg_temp.tentar_apagar('a1');
select pg_temp.tentar_apagar('a4');
select pg_temp.tentar_apagar('a3');
select pg_temp.tentar_apagar('a5');
select pg_temp.como(pg_temp.conta('62'));
select pg_temp.tentar_apagar('a2');
-- Os sem perfil da escala tentam a deles e a da secretaria
select pg_temp.como(pg_temp.conta('65'));
select pg_temp.tentar_apagar('a6');
select pg_temp.tentar_apagar('a5');
select pg_temp.como(pg_temp.conta('66'));
select pg_temp.tentar_apagar('a7');
select pg_temp.tentar_apagar('a5');
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.tentar_apagar('a5');
select pg_temp.tentar_apagar('a3');
reset role;
select is(pg_temp.existe('a1'), 0, 'o operador apaga a dele de 3 h atrás');
select is(pg_temp.existe('a4'), 1, 'o operador não apaga a dele de 30 min atrás (o link ainda pode valer)');
select is(pg_temp.existe('a3'), 1, 'o operador não apaga a do gestor');
select is(pg_temp.existe('a2'), 0, 'o administrador apaga a dele de 3 h atrás');
select is(pg_temp.existe('a5'), 1, 'a da secretaria fica: nem o operador, nem a TV, nem a conta sem perfil, nem o anônimo a apagam');
select is(pg_temp.existe('a6'), 1, 'a TV não apaga nem a que é dela');
select is(pg_temp.existe('a7'), 1, 'a conta sem perfil não apaga nem a que é dela');
-- O gestor e a secretaria apagam as deles
set local role authenticated;
select pg_temp.como(pg_temp.conta('63'));
select pg_temp.tentar_apagar('a3');
select pg_temp.como(pg_temp.conta('64'));
select pg_temp.tentar_apagar('a5');
select pg_temp.tentar_apagar('4');
reset role;
select is(pg_temp.existe('a3'), 0, 'o gestor apaga a dele de 3 h atrás');
select is(pg_temp.existe('a5'), 0, 'a secretaria apaga a dela de 3 h atrás');
select is(pg_temp.existe('4'), 1, 'a secretaria não apaga a dela recente');
select is((select count(*)::integer from storage.objects where bucket_id = 'exportacoes' and name like 'escala-acpm-2099-01-01-%'), 7,
  'sobram as quatro enviadas, a recente do operador, a da TV e a da conta sem perfil');

-- O dono do banco (como a migração) continua vendo tudo: a política vale para authenticated e anon
select is(pg_temp.vistas(), 7, 'sem papel de cliente, as sete');
select is((select count(*)::integer from storage.objects where bucket_id = 'exportacoes' and name like 'escala-acpm-2099-01-01-%' and owner_id is null), 0,
  'toda planilha de teste tem dono');

-- A política de leitura não depende da idade: a planilha de 3 h da secretaria (para a limpeza) aparece para ela
insert into storage.objects (bucket_id, name, owner_id, created_at) values ('exportacoes', pg_temp.nome('b1'), pg_temp.conta('64'), now() - interval '3 hours');
set local role authenticated;
select pg_temp.como(pg_temp.conta('64'));
select is((select count(*)::integer from storage.objects where name = pg_temp.nome('b1')), 1, 'a secretaria vê a dela de 3 h atrás');
select pg_temp.como(pg_temp.conta('63'));
select is((select count(*)::integer from storage.objects where name = pg_temp.nome('b1')), 0, 'o gestor não a vê');
reset role;

select * from finish();
rollback;
