-- Os valores por hora da Análise (o issue #116; a migração 20261202100000_valores_por_hora): a tabela só por funções; o
-- Administrador lê e grava, o Gestor só lê; o Operador, a Secretaria, a TV da recepção (painel), a conta sem perfil e o
-- anônimo, nada. A gravação é tudo ou nada, com as recusas da regra. Os casos da gravação e de quem lê e grava são os de
-- test/helpers/casos-dos-valores.js (o nome do caso é a descrição; test/unit/espelho-do-banco.test.js confere).
-- Todos os valores são inventados. Roda dentro de uma transação desfeita no final: não deixa dados no banco.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(69);

insert into auth.users (id, email, created_at, updated_at) values
  ('00000000-0000-4000-a000-000000000161', 'administrador@valores.acpm.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000162', 'gestor@valores.acpm.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000163', 'operador@valores.acpm.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000164', 'secretaria@valores.acpm.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000165', 'painel@valores.acpm.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000166', 'sem-perfil@valores.acpm.invalid', now(), now());
insert into public.perfis (usuario, perfil, nome) values
  ('00000000-0000-4000-a000-000000000161', 'administrador', 'Administrador de teste'),
  ('00000000-0000-4000-a000-000000000162', 'gestor', 'Gestor de teste'),
  ('00000000-0000-4000-a000-000000000163', 'operador', 'Operador de teste'),
  ('00000000-0000-4000-a000-000000000164', 'secretaria', 'Secretaria de teste'),
  ('00000000-0000-4000-a000-000000000165', 'painel', 'TV da recepção');
-- Começa sem valores (a transação é desfeita no final)
delete from public.valores_por_hora;

-- Estrutura: a tabela com RLS e sem nenhuma política; as duas funções, security definer
select has_table('public', 'valores_por_hora', 'a tabela valores_por_hora existe');
select ok((select relrowsecurity from pg_class where oid = 'public.valores_por_hora'::regclass), 'RLS ativo em valores_por_hora');
select is_empty($$ select 1 from pg_policies where schemaname = 'public' and tablename = 'valores_por_hora' $$, 'nenhuma política na tabela');
select has_function('public', 'le_valores', array[]::text[], 'a função le_valores existe');
select has_function('public', 'salvar_valores', array['jsonb'], 'a função salvar_valores existe');
select ok((select prosecdef from pg_proc where oid = 'public.le_valores()'::regprocedure), 'le_valores é security definer');
select ok((select prosecdef from pg_proc where oid = 'public.salvar_valores(jsonb)'::regprocedure), 'salvar_valores é security definer');

-- Ninguém lê nem grava a tabela direto; só quem está conectado chama as funções
select ok(not has_table_privilege('anon', 'public.valores_por_hora', 'select'), 'o anônimo não lê a tabela');
select ok(not has_table_privilege('authenticated', 'public.valores_por_hora', 'select'), 'quem está conectado não lê a tabela direto');
select ok(not has_table_privilege('authenticated', 'public.valores_por_hora', 'insert'), 'quem está conectado não insere na tabela direto');
select ok(not has_table_privilege('authenticated', 'public.valores_por_hora', 'update'), 'quem está conectado não altera a tabela direto');
select ok(not has_table_privilege('authenticated', 'public.valores_por_hora', 'delete'), 'quem está conectado não apaga da tabela direto');
select ok(not has_function_privilege('anon', 'public.le_valores()', 'execute'), 'o anônimo não chama le_valores');
select ok(not has_function_privilege('anon', 'public.salvar_valores(jsonb)', 'execute'), 'o anônimo não chama salvar_valores');
select ok(has_function_privilege('authenticated', 'public.le_valores()', 'execute'), 'quem está conectado chama le_valores (a função decide)');
select ok(has_function_privilege('authenticated', 'public.salvar_valores(jsonb)', 'execute'), 'quem está conectado chama salvar_valores (a função decide)');
select ok(not has_function_privilege('service_role', 'public.le_valores()', 'execute'), 'o service_role não chama le_valores');
select ok(not has_function_privilege('service_role', 'public.salvar_valores(jsonb)', 'execute'), 'o service_role não chama salvar_valores');

-- As regras da tabela: o INVA sempre com a atividade, os outros sem; os limites; a receita já cabe (reservada)
select throws_ok($$ insert into public.valores_por_hora (tipo, alvo, atividade, centavos, vale_de) values ('inva', '*', null, 8000, '2026-11-01') $$, '23514', null,
  'a tabela recusa o INVA sem atividade');
select throws_ok($$ insert into public.valores_por_hora (tipo, alvo, atividade, centavos, vale_de) values ('recurso', 'PR-ABC', 'voo', 30000, '2026-11-01') $$, '23514', null,
  'a tabela recusa o recurso com atividade');
select throws_ok($$ insert into public.valores_por_hora (tipo, alvo, atividade, centavos, vale_de) values ('recurso', 'PR-ABC', null, 10000001, '2026-11-01') $$, '23514', null,
  'a tabela recusa mais de 10.000.000 centavos');
select throws_ok($$ insert into public.valores_por_hora (tipo, alvo, atividade, centavos, vale_de) values ('margem', 'PR-ABC', null, 1, '2026-11-01') $$, '23514', null,
  'a tabela recusa um tipo desconhecido');
select lives_ok($$ insert into public.valores_por_hora (tipo, alvo, atividade, centavos, vale_de) values ('receita', 'C152', null, 52000, '2026-11-01') $$,
  'a tabela já aceita a receita (reservada para a margem)');
delete from public.valores_por_hora;

set local role authenticated;

-- O Administrador grava os casos aceitos e recebe as recusas (test/helpers/casos-dos-valores.js)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000161","role":"authenticated"}', true);
select is(public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":30000,"vale_de":"2026-11-01"}]'::jsonb), 1,
  'valores: grava o custo por hora de um recurso');
select is(public.salvar_valores('[{"tipo":"inva","alvo":"*","atividade":"voo","centavos":8000,"vale_de":"2026-11-01"},{"tipo":"inva","alvo":"*","atividade":"simulador","centavos":6000,"vale_de":"2026-11-01"},{"tipo":"inva","alvo":"7","atividade":"ground","centavos":5000,"vale_de":"2026-11-01"}]'::jsonb), 3,
  'valores: grava o padrão do INVA por atividade e o valor próprio de um INVA');
select is(public.salvar_valores('[{"tipo":"recurso","alvo":"SALA-GROUND","atividade":null,"centavos":2000,"vale_de":"2026-11-01"}]'::jsonb), 1,
  'valores: a Sala Ground é um recurso');

-- Nem o Administrador lê ou grava a tabela direto: só pelas funções
select throws_ok($$ select * from public.valores_por_hora $$, '42501', null, 'o Administrador não lê a tabela direto');
select throws_ok($$ insert into public.valores_por_hora (tipo, alvo, atividade, centavos, vale_de) values ('recurso', 'PR-ABC', null, 1, '2026-11-01') $$, '42501', null,
  'o Administrador não insere na tabela direto');
select is(public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":0,"vale_de":"2026-11-01"}]'::jsonb), 1,
  'valores: zero é um valor');
select is(public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":null,"vale_de":"2026-12-01"}]'::jsonb), 1,
  'valores: sem centavos (null) encerra o valor');
select is(public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":10000000,"vale_de":"2026-11-01"}]'::jsonb), 1,
  'valores: R$ 100.000,00 por hora é o limite');
select throws_ok($$ select public.salvar_valores('[]'::jsonb) $$, '22023', 'grave de 1 a 200 valores de cada vez',
  'valores: a lista vazia é recusada');
select throws_ok($$ select public.salvar_valores((select jsonb_agg('{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":30000,"vale_de":"2026-11-01"}'::jsonb) from generate_series(1, 201))) $$, '22023', 'grave de 1 a 200 valores de cada vez',
  'valores: mais de 200 de uma vez é recusado');
select throws_ok($$ select public.salvar_valores('["PR-ABC"]'::jsonb) $$, '22023', 'grave de 1 a 200 valores de cada vez',
  'valores: um valor que não é um objeto é recusado');
select throws_ok($$ select public.salvar_valores('[{"tipo":"receita","alvo":"C152","atividade":null,"centavos":30000,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'tipo de valor inválido (recurso ou inva)',
  'valores: a receita ainda não é gravada');
select throws_ok($$ select public.salvar_valores('[{"tipo":"margem","alvo":"PR-ABC","atividade":null,"centavos":30000,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'tipo de valor inválido (recurso ou inva)',
  'valores: um tipo desconhecido é recusado');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"pr abc","atividade":null,"centavos":30000,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'recurso ou INVA inválido',
  'valores: uma matrícula inválida é recusada');
select throws_ok($$ select public.salvar_valores('[{"tipo":"inva","alvo":"Instrutor 07","atividade":"voo","centavos":8000,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'recurso ou INVA inválido',
  'valores: o INVA pelo nome, e não pelo id, é recusado');
select throws_ok($$ select public.salvar_valores('[{"tipo":"inva","alvo":"*","atividade":null,"centavos":8000,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'atividade inválida (voo, simulador ou ground só no INVA)',
  'valores: o INVA sem atividade é recusado');
select throws_ok($$ select public.salvar_valores('[{"tipo":"inva","alvo":"*","atividade":"aula","centavos":8000,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'atividade inválida (voo, simulador ou ground só no INVA)',
  'valores: uma atividade desconhecida é recusada');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":"voo","centavos":30000,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'atividade inválida (voo, simulador ou ground só no INVA)',
  'valores: o recurso com atividade é recusado');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'o valor vai de 0 a 100.000,00 reais por hora (vazio encerra)',
  'valores: sem a chave centavos é recusado');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":-1,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'o valor vai de 0 a 100.000,00 reais por hora (vazio encerra)',
  'valores: centavos negativos são recusados');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":10000001,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'o valor vai de 0 a 100.000,00 reais por hora (vazio encerra)',
  'valores: mais de R$ 100.000,00 por hora é recusado');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":100.5,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'o valor vai de 0 a 100.000,00 reais por hora (vazio encerra)',
  'valores: centavos com fração são recusados');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":"30000","vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'o valor vai de 0 a 100.000,00 reais por hora (vazio encerra)',
  'valores: centavos em texto são recusados');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":30000,"vale_de":"2026-02-30"}]'::jsonb) $$, '22023', 'data de vigência inválida',
  'valores: uma data que não existe é recusada');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":30000,"vale_de":"01/11/2026"}]'::jsonb) $$, '22023', 'data de vigência inválida',
  'valores: a data fora do formato é recusada');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":30000,"vale_de":"2019-12-31"}]'::jsonb) $$, '22023', 'data de vigência inválida',
  'valores: a data antes de 2020 é recusada');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":30000,"vale_de":"2026-11-01"},{"tipo":"recurso","alvo":"pr abc","atividade":null,"centavos":30000,"vale_de":"2026-11-01"}]'::jsonb) $$, '22023', 'recurso ou INVA inválido',
  'valores: a recusa de um desfaz a gravação inteira');
select is((select count(*)::integer from public.le_valores()), 8, 'só os casos aceitos ficaram gravados: as recusas não deixaram nada');
select is((select registrado_por from public.le_valores() order by id desc limit 1), 'Administrador de teste', 'quem gravou é o nome da conta');
select is((select centavos from public.le_valores() where vale_de = '2026-12-01'), null::integer, 'o valor encerrado fica gravado sem centavos');
select is((select array_agg(alvo || '/' || atividade order by id) from public.le_valores() where tipo = 'inva'), array['*/voo', '*/simulador', '7/ground'],
  'o INVA pelo id, com a atividade, na ordem gravada');
-- Nem o Administrador lê ou grava a tabela direto
select throws_ok($$ select * from public.valores_por_hora $$, '42501', null, 'nem o Administrador lê a tabela direto');
select throws_ok($$ insert into public.valores_por_hora (tipo, alvo, centavos, vale_de) values ('recurso', 'PR-ABC', 1, '2026-11-01') $$, '42501', null,
  'nem o Administrador insere na tabela direto');

-- Quem lê e quem grava
select lives_ok($$ select * from public.le_valores() $$, 'valores: o Administrador lê e grava');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000162","role":"authenticated"}', true);
select is((select count(*)::integer from public.le_valores()), 8, 'valores: o Gestor lê e não grava');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":1,"vale_de":"2026-11-01"}]'::jsonb) $$, '42501',
  'somente o Administrador grava os valores por hora', 'o Gestor não grava');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000163","role":"authenticated"}', true);
select throws_ok($$ select * from public.le_valores() $$, '42501', 'somente o Administrador e o Gestor leem os valores por hora', 'valores: o Operador não lê nem grava');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":1,"vale_de":"2026-11-01"}]'::jsonb) $$, '42501', null, 'o Operador não grava');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000164","role":"authenticated"}', true);
select throws_ok($$ select * from public.le_valores() $$, '42501', null, 'valores: a Secretaria não lê nem grava');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":1,"vale_de":"2026-11-01"}]'::jsonb) $$, '42501', null, 'a Secretaria não grava');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000165","role":"authenticated"}', true);
select throws_ok($$ select * from public.le_valores() $$, '42501', null, 'valores: a TV da recepção não lê nem grava');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":1,"vale_de":"2026-11-01"}]'::jsonb) $$, '42501', null, 'a TV da recepção não grava');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000166","role":"authenticated"}', true);
select throws_ok($$ select * from public.le_valores() $$, '42501', null, 'valores: a conta sem perfil não lê nem grava');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":1,"vale_de":"2026-11-01"}]'::jsonb) $$, '42501', null, 'a conta sem perfil não grava');

-- O anônimo não chama nenhuma das duas
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select * from public.le_valores() $$, '42501', null, 'o anônimo não lê os valores');
select throws_ok($$ select public.salvar_valores('[{"tipo":"recurso","alvo":"PR-ABC","atividade":null,"centavos":1,"vale_de":"2026-11-01"}]'::jsonb) $$, '42501', null, 'o anônimo não grava os valores');

select * from finish();
rollback;
