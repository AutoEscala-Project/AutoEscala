-- Esquema gestao: quem lê e quem grava, papel a papel (docs/GESTAO-BANCO.md), e uma organização nunca alcança a outra.
-- Organização A: administrador, operador, gestor e dois proprietários (P1 com a PU-ZZA inteira e 40% da PU-ZZB; P2 com
-- 60% da PU-ZZB e a PU-ZZC inteira) e uma conta sem papel. Organização B: o administrador e a PU-ZZD.
-- Roda dentro de uma transação desfeita no final: não deixa dados no banco.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(52);

insert into auth.users (id, email, created_at, updated_at) values
  ('00000000-0000-4000-a000-000000000101', 'administrador@gestao.autoescala.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000102', 'operador@gestao.autoescala.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000103', 'gestor@gestao.autoescala.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000104', 'p1@gestao.autoescala.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000105', 'p2@gestao.autoescala.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000106', 'sem-papel@gestao.autoescala.invalid', now(), now()),
  ('00000000-0000-4000-a000-000000000107', 'administrador-b@gestao.autoescala.invalid', now(), now());

insert into gestao.organizacoes (id, nome) values
  ('00000000-0000-4000-b000-000000000001', 'Organização A'),
  ('00000000-0000-4000-b000-000000000002', 'Organização B');
insert into gestao.proprietarios (id, organizacao_id, nome) values
  ('00000000-0000-4000-c000-000000000001', '00000000-0000-4000-b000-000000000001', 'Proprietário P1'),
  ('00000000-0000-4000-c000-000000000002', '00000000-0000-4000-b000-000000000001', 'Proprietário P2');
insert into gestao.membros (organizacao_id, usuario, papel, proprietario_id) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000101', 'administrador', null),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000102', 'operador', null),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000103', 'gestor', null),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000104', 'proprietario', '00000000-0000-4000-c000-000000000001'),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000105', 'proprietario', '00000000-0000-4000-c000-000000000002'),
  ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-a000-000000000107', 'administrador', null);

insert into gestao.aeronaves (id, organizacao_id, matricula, modelo, tripulacao_minima, base) values
  ('00000000-0000-4000-d000-000000000001', '00000000-0000-4000-b000-000000000001', 'PU-ZZA', 'phenom-300e', 2, 'SBVT'),
  ('00000000-0000-4000-d000-000000000002', '00000000-0000-4000-b000-000000000001', 'PU-ZZB', 'king-air-c90gtx', 1, 'SBVT'),
  ('00000000-0000-4000-d000-000000000003', '00000000-0000-4000-b000-000000000001', 'PU-ZZC', 'pc-12-ngx', 1, 'SBVT'),
  ('00000000-0000-4000-d000-000000000004', '00000000-0000-4000-b000-000000000002', 'PU-ZZD', 'baron-g58', 1, 'SBBH');
insert into gestao.cotas (organizacao_id, aeronave_id, proprietario_id, percentual, vale_de) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000001', '00000000-0000-4000-c000-000000000001', 100, '2026-01-01'),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000002', '00000000-0000-4000-c000-000000000001', 40, '2026-01-01'),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000002', '00000000-0000-4000-c000-000000000002', 60, '2026-01-01'),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000003', '00000000-0000-4000-c000-000000000002', 100, '2026-01-01');

insert into gestao.pilotos (id, organizacao_id, nome, nome_curto, base) values
  ('00000000-0000-4000-e000-000000000001', '00000000-0000-4000-b000-000000000001', 'Piloto Um', 'Um', 'SBVT'),
  ('00000000-0000-4000-e000-000000000002', '00000000-0000-4000-b000-000000000001', 'Piloto Dois', 'Dois', 'SBVT'),
  ('00000000-0000-4000-e000-000000000003', '00000000-0000-4000-b000-000000000002', 'Piloto Três', 'Três', 'SBBH');
insert into gestao.dados_pessoais_dos_pilotos (organizacao_id, piloto_id, canac) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-e000-000000000001', '000001');

insert into gestao.viagens (id, organizacao_id, aeronave_id, proprietario_id, tipo) values
  ('00000000-0000-4000-f000-000000000001', '00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000001', '00000000-0000-4000-c000-000000000001', 'proprietario'),
  ('00000000-0000-4000-f000-000000000002', '00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000003', null, 'translado');
insert into gestao.pernas (organizacao_id, viagem_id, ordem, origem, destino, partida_prevista, chegada_prevista) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-f000-000000000001', 1, 'SBVT', 'SBGR', '2026-12-10 10:00-03', '2026-12-10 11:30-03'),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-f000-000000000002', 1, 'SBVT', 'SBCF', '2026-12-10 09:00-03', '2026-12-10 10:00-03');
insert into gestao.tripulantes (organizacao_id, viagem_id, piloto_id, funcao) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-f000-000000000001', '00000000-0000-4000-e000-000000000001', 'comandante'),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-f000-000000000002', '00000000-0000-4000-e000-000000000002', 'comandante');

insert into gestao.fornecedores (id, organizacao_id, nome) values
  ('00000000-0000-4000-9000-000000000001', '00000000-0000-4000-b000-000000000001', 'Fornecedor F1'),
  ('00000000-0000-4000-9000-000000000002', '00000000-0000-4000-b000-000000000001', 'Fornecedor F2'),
  ('00000000-0000-4000-9000-000000000003', '00000000-0000-4000-b000-000000000001', 'Fornecedor F3');
insert into gestao.ordens_de_servico (organizacao_id, fornecedor_id, aeronave_id, descricao, de, ate, situacao) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-9000-000000000001', '00000000-0000-4000-d000-000000000001', 'Inspeção', '2026-12-20', '2026-12-22', 'prevista'),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-9000-000000000002', '00000000-0000-4000-d000-000000000003', 'Pneus', '2026-12-15', '2026-12-15', 'prevista');
insert into gestao.lancamentos (organizacao_id, aeronave_id, categoria, competencia, descricao, valor, vencimento) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000001', 'hangaragem', '2026-12-01', 'Hangar de dezembro', 9000, '2026-12-10'),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000003', 'combustivel', '2026-12-01', 'Abastecimento', 4200, '2026-12-15');
insert into gestao.documentos_da_aeronave (organizacao_id, aeronave_id, tipo, validade, fonte) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000001', 'seguro_reta', '2027-03-01', 'operador');

-- Quem chama, pelo id (o JWT que a API daria)
create function pg_temp.como(p_usuario uuid)
  returns void
  language sql
as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::text, true)
$$;
grant execute on function pg_temp.como(uuid) to authenticated;
create function pg_temp.quantas(p_tabela text)
  returns integer
  language plpgsql
as $$
declare
  n integer;
begin
  execute format('select count(*)::int from gestao.%I', p_tabela) into n;
  return n;
end;
$$;
grant execute on function pg_temp.quantas(text) to authenticated;

set local role authenticated;

-- O administrador: tudo da organização, também os dados pessoais e as finanças; nada da outra
select pg_temp.como('00000000-0000-4000-a000-000000000101');
select is(pg_temp.quantas('aeronaves'), 3, 'administrador: as aeronaves da organização, não as da outra');
select is(pg_temp.quantas('dados_pessoais_dos_pilotos'), 1, 'administrador: os dados pessoais dos pilotos');
select is(pg_temp.quantas('lancamentos'), 2, 'administrador: as finanças');
select is(pg_temp.quantas('membros'), 5, 'administrador: os membros da organização');
select is(pg_temp.quantas('pilotos'), 2, 'administrador: os pilotos da organização');
select lives_ok($$ insert into gestao.lancamentos (organizacao_id, aeronave_id, categoria, competencia, descricao, valor, vencimento)
  values ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000002', 'seguro', '2026-12-01', 'Seguro', 1500, '2026-12-05') $$,
  'administrador: lança um custo');

-- O operador: a operação, sem os dados pessoais e sem as finanças
select pg_temp.como('00000000-0000-4000-a000-000000000102');
select is(pg_temp.quantas('aeronaves'), 3, 'operador: as aeronaves');
select is(pg_temp.quantas('dados_pessoais_dos_pilotos'), 0, 'operador: nenhum dado pessoal');
select is(pg_temp.quantas('lancamentos'), 0, 'operador: nenhum lançamento');
select is(pg_temp.quantas('orcamentos'), 0, 'operador: nenhum orçamento');
select is(pg_temp.quantas('fornecedores'), 3, 'operador: os fornecedores');
select is(pg_temp.quantas('membros'), 1, 'operador: só a própria entrada');
select lives_ok($$ insert into gestao.aeronaves (organizacao_id, matricula, modelo, tripulacao_minima, base)
  values ('00000000-0000-4000-b000-000000000001', 'PU-ZZE', 'seneca-v', 1, 'SBVT') $$, 'operador: cadastra uma aeronave');
select lives_ok($$ insert into gestao.ausencias_do_piloto (organizacao_id, piloto_id, de, ate, motivo)
  values ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-e000-000000000002', '2026-12-24', '2026-12-26', 'folga') $$, 'operador: lança uma folga');
select throws_ok($$ insert into gestao.lancamentos (organizacao_id, aeronave_id, categoria, competencia, descricao, valor, vencimento)
  values ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000001', 'tarifas', '2026-12-01', 'Tarifa', 300, '2026-12-05') $$,
  '42501', null, 'operador: não lança custo');
select throws_ok($$ insert into gestao.cotas (organizacao_id, aeronave_id, proprietario_id, percentual, vale_de)
  values ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000001', '00000000-0000-4000-c000-000000000002', 10, '2026-12-01') $$,
  '42501', null, 'operador: não muda as cotas');
select throws_ok($$ insert into gestao.dados_pessoais_dos_pilotos (organizacao_id, piloto_id, canac)
  values ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-e000-000000000002', '000002') $$,
  '42501', null, 'operador: não grava dados pessoais');
select throws_ok($$ insert into gestao.tripulantes (organizacao_id, viagem_id, piloto_id, funcao)
  values ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-f000-000000000001', '00000000-0000-4000-e000-000000000002', 'copiloto') $$,
  '42501', null, 'a tripulação não se grava direto, só pela função');
select lives_ok($$ select gestao.escalar_tripulante('00000000-0000-4000-f000-000000000001', '00000000-0000-4000-e000-000000000002', 'copiloto', '  ') $$,
  'operador: escala o copiloto pela função');
select is((select row(funcao, escalado_por, fora_da_regra)::text from gestao.tripulantes
    where viagem_id = '00000000-0000-4000-f000-000000000001' and piloto_id = '00000000-0000-4000-e000-000000000002'),
  row('copiloto', '00000000-0000-4000-a000-000000000102'::uuid, null::text)::text, 'a escala anota quem escalou; o motivo em branco fica vazio');
select lives_ok($$ select gestao.escalar_tripulante('00000000-0000-4000-f000-000000000001', '00000000-0000-4000-e000-000000000002', 'copiloto', 'pediu para voar') $$,
  'operador: escala de novo, contra uma regra, com o motivo');
select is((select fora_da_regra from gestao.tripulantes where viagem_id = '00000000-0000-4000-f000-000000000001' and piloto_id = '00000000-0000-4000-e000-000000000002'),
  'pediu para voar', 'a escala de novo troca o motivo');
select lives_ok($$ select gestao.remover_tripulante('00000000-0000-4000-f000-000000000001', '00000000-0000-4000-e000-000000000002') $$,
  'operador: tira o copiloto');
select is(pg_temp.quantas('tripulantes'), 2, 'a tripulação volta ao que era');

-- O gestor: lê tudo, as finanças também, sem os dados pessoais; não grava
select pg_temp.como('00000000-0000-4000-a000-000000000103');
select is(pg_temp.quantas('aeronaves'), 4, 'gestor: as aeronaves (a do operador também)');
select is(pg_temp.quantas('lancamentos'), 3, 'gestor: as finanças');
select is(pg_temp.quantas('dados_pessoais_dos_pilotos'), 0, 'gestor: nenhum dado pessoal');
select throws_ok($$ insert into gestao.aeronaves (organizacao_id, matricula, modelo, tripulacao_minima, base)
  values ('00000000-0000-4000-b000-000000000001', 'PU-ZZF', 'seneca-v', 1, 'SBVT') $$, '42501', null, 'gestor: não cadastra aeronave');
select throws_ok($$ select gestao.escalar_tripulante('00000000-0000-4000-f000-000000000001', '00000000-0000-4000-e000-000000000002', 'copiloto') $$,
  '42501', null, 'gestor: não escala');
update gestao.viagens set observacao = 'mudou' where id = '00000000-0000-4000-f000-000000000001';
select is((select observacao from gestao.viagens where id = '00000000-0000-4000-f000-000000000001'), null, 'gestor: não muda a viagem');

-- O proprietário P1: só as aeronaves de que tem cota hoje (PU-ZZA e PU-ZZB), e o que é delas
select pg_temp.como('00000000-0000-4000-a000-000000000104');
select is((select array_agg(matricula order by matricula) from gestao.aeronaves), array['PU-ZZA', 'PU-ZZB'], 'P1: as aeronaves de que tem cota');
select is(pg_temp.quantas('cotas'), 2, 'P1: só as próprias cotas');
select is((select array_agg(nome) from gestao.proprietarios), array['Proprietário P1'], 'P1: não vê o outro proprietário');
select is(pg_temp.quantas('viagens'), 1, 'P1: as viagens das aeronaves dele');
select is((select array_agg(nome) from gestao.pilotos), array['Piloto Um'], 'P1: o nome dos pilotos das viagens dele');
select is(pg_temp.quantas('dados_pessoais_dos_pilotos'), 0, 'P1: nenhum dado pessoal');
select is(pg_temp.quantas('lancamentos'), 2, 'P1: os custos das aeronaves dele (PU-ZZA e PU-ZZB)');
select is((select array_agg(nome) from gestao.fornecedores), array['Fornecedor F1'], 'P1: os fornecedores das ordens de serviço das aeronaves dele');
select is(pg_temp.quantas('documentos_da_aeronave'), 1, 'P1: os documentos das aeronaves dele');
select is(pg_temp.quantas('membros'), 1, 'P1: só a própria entrada');
select throws_ok($$ insert into gestao.viagens (organizacao_id, aeronave_id, proprietario_id, tipo)
  values ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-d000-000000000001', '00000000-0000-4000-c000-000000000001', 'proprietario') $$,
  '42501', null, 'P1: não grava viagem');

-- O proprietário P2: PU-ZZB e PU-ZZC
select pg_temp.como('00000000-0000-4000-a000-000000000105');
select is((select array_agg(matricula order by matricula) from gestao.aeronaves), array['PU-ZZB', 'PU-ZZC'], 'P2: as aeronaves de que tem cota');
select is((select array_agg(nome) from gestao.pilotos), array['Piloto Dois'], 'P2: o piloto do translado da PU-ZZC');
select is((select array_agg(nome) from gestao.fornecedores), array['Fornecedor F2'], 'P2: o fornecedor da PU-ZZC');

-- A cota que terminou ontem não dá mais a aeronave
reset role;
update gestao.cotas set vale_ate = gestao.hoje() - 1
  where proprietario_id = '00000000-0000-4000-c000-000000000002' and aeronave_id = '00000000-0000-4000-d000-000000000003';
set local role authenticated;
select pg_temp.como('00000000-0000-4000-a000-000000000105');
select is((select array_agg(matricula order by matricula) from gestao.aeronaves), array['PU-ZZB'], 'P2: a cota que terminou ontem não dá mais a PU-ZZC');

-- Uma conta sem papel: as referências, nada da organização
select pg_temp.como('00000000-0000-4000-a000-000000000106');
select is(pg_temp.quantas('organizacoes') + pg_temp.quantas('aeronaves') + pg_temp.quantas('pilotos') + pg_temp.quantas('fornecedores'), 0,
  'sem papel: nada da organização');
select ok(pg_temp.quantas('aerodromos') > 0, 'sem papel: as referências');

-- O administrador da organização B: só a dele; não grava na A nem aponta para uma aeronave da A
select pg_temp.como('00000000-0000-4000-a000-000000000107');
select is((select array_agg(matricula) from gestao.aeronaves), array['PU-ZZD'], 'B: só as aeronaves de B');
select throws_ok($$ insert into gestao.pilotos (organizacao_id, nome, nome_curto, base)
  values ('00000000-0000-4000-b000-000000000001', 'Intruso', 'Intruso', 'SBVT') $$, '42501', null, 'B: não grava na organização A');
select throws_ok($$ insert into gestao.viagens (organizacao_id, aeronave_id, tipo)
  values ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-d000-000000000001', 'translado') $$, '23503', null,
  'B: uma viagem de B não aponta para uma aeronave de A');
select throws_ok($$ select gestao.escalar_tripulante('00000000-0000-4000-f000-000000000001', '00000000-0000-4000-e000-000000000003', 'copiloto') $$,
  '42501', null, 'B: não escala na viagem de A');

-- O anônimo: nem entra no esquema
reset role;
set local role anon;
select throws_ok($$ select count(*) from gestao.aeronaves $$, '42501', null, 'anônimo: não lê o esquema gestao');

select * from finish();
rollback;
