-- Esquema gestao: a estrutura. Toda tabela com RLS; nada para o anônimo; as referências só para leitura; toda chave
-- estrangeira entre tabelas de organização leva o organizacao_id; toda função security definer fixa o search_path.
-- Roda dentro de uma transação desfeita no final: não deixa dados no banco.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(16);

select has_schema('gestao', 'o esquema gestao existe');
select cmp_ok((select count(*)::int from gestao.migracoes_aplicadas), '>=', 5, 'as migrações aplicadas estão anotadas');

select is((select count(*)::int from pg_class c where c.relnamespace = 'gestao'::regnamespace and c.relkind = 'r' and not c.relrowsecurity),
  0, 'toda tabela do esquema gestao tem RLS');
select ok(not has_schema_privilege('anon', 'gestao', 'usage'), 'o anônimo não entra no esquema gestao');
select is((select count(*)::int from information_schema.role_table_grants where table_schema = 'gestao' and grantee in ('anon', 'PUBLIC')),
  0, 'nenhuma tabela do esquema gestao para o anônimo');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'gestao'::regnamespace and has_function_privilege('anon', p.oid, 'execute')),
  0, 'nenhuma função do esquema gestao para o anônimo');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'gestao'::regnamespace and p.prosecdef
    and not coalesce(p.proconfig, '{}') && array['search_path=""']),
  0, 'toda função security definer fixa o search_path vazio');
select is((select count(*)::int from information_schema.role_table_grants
    where table_schema = 'gestao' and grantee = 'authenticated' and privilege_type <> 'SELECT'
      and table_name in ('modelos_de_aeronave', 'aerodromos', 'habilitacoes', 'habilitacoes_exigidas_por_modelo', 'tipos_de_documento',
        'categorias_de_custo', 'servicos', 'organizacoes', 'membros', 'tripulantes')),
  0, 'as referências, as organizações, os membros e a tripulação: só leitura pela API');
select ok(not has_table_privilege('authenticated', 'gestao.migracoes_aplicadas', 'select'), 'as migrações aplicadas: ninguém pela API');
select ok(has_table_privilege('service_role', 'gestao.lancamentos', 'insert') and has_schema_privilege('service_role', 'gestao', 'usage'),
  'o service_role (os scripts) alcança o esquema, como no public');

-- Toda chave estrangeira para uma tabela de organização (fora a própria organizacoes) leva o organizacao_id
select is((select count(*)::int from pg_constraint k
    where k.contype = 'f' and k.connamespace = 'gestao'::regnamespace and k.confrelid <> 'gestao.organizacoes'::regclass
      and exists (select 1 from pg_attribute a where a.attrelid = k.confrelid and a.attname = 'organizacao_id')
      and not exists (select 1 from pg_attribute a where a.attrelid = k.conrelid and a.attname = 'organizacao_id' and a.attnum = any (k.conkey))),
  0, 'toda chave estrangeira entre tabelas de organização leva o organizacao_id');

select is(gestao.hoje(), (now() at time zone 'America/Sao_Paulo')::date, 'hoje() é o dia de São Paulo, não o de UTC');

select is((select count(*)::int from gestao.modelos_de_aeronave where propulsao not in ('jato', 'turbo_helice', 'convencional', 'helicoptero')),
  0, 'todo modelo tem a categoria do art. 33 da Lei 13.475');
select ok(exists (select 1 from gestao.aerodromos where icao = 'SBVT'), 'a base SBVT está nos aeródromos');
select is((select count(*)::int from gestao.modelos_de_aeronave m
    where not exists (select 1 from gestao.habilitacoes_exigidas_por_modelo h where h.modelo = m.codigo)),
  0, 'todo modelo exige ao menos uma habilitação');
select is((select array_agg(codigo order by codigo) from gestao.tipos_de_documento where aplica_a = 'piloto'),
  array['cma', 'licenca', 'passaporte'], 'os documentos do piloto');

select * from finish();
rollback;
