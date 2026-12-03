-- Esquema gestao: o que o banco confere. As cotas de uma aeronave somam 100 em toda data; as pernas de uma viagem em
-- ordem; uma aeronave em uma viagem por vez; um comandante por viagem; os estados e os formatos (check); um documento do
-- tipo certo; e a hora da última gravação. As conferências no fim da transação (cotas e pernas) são forçadas aqui por
-- pg_temp.tentar, que grava e confere na hora.
-- Roda dentro de uma transação desfeita no final: não deixa dados no banco.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(30);

insert into gestao.organizacoes (id, nome) values ('00000000-0000-4000-b000-000000000011', 'Organização R');
insert into gestao.proprietarios (id, organizacao_id, nome) values
  ('00000000-0000-4000-c000-000000000011', '00000000-0000-4000-b000-000000000011', 'Proprietário R1'),
  ('00000000-0000-4000-c000-000000000012', '00000000-0000-4000-b000-000000000011', 'Proprietário R2');
insert into gestao.aeronaves (id, organizacao_id, matricula, modelo, tripulacao_minima, base) values
  ('00000000-0000-4000-d000-000000000011', '00000000-0000-4000-b000-000000000011', 'PU-ZZR', 'phenom-100ev', 1, 'SBVT'),
  ('00000000-0000-4000-d000-000000000012', '00000000-0000-4000-b000-000000000011', 'PU-ZZS', 'king-air-250', 1, 'SBVT');
insert into gestao.pilotos (id, organizacao_id, nome, nome_curto, base) values
  ('00000000-0000-4000-e000-000000000011', '00000000-0000-4000-b000-000000000011', 'Piloto Onze', 'Onze', 'SBVT'),
  ('00000000-0000-4000-e000-000000000012', '00000000-0000-4000-b000-000000000011', 'Piloto Doze', 'Doze', 'SBVT');
insert into gestao.viagens (id, organizacao_id, aeronave_id, tipo) values
  ('00000000-0000-4000-f000-000000000011', '00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000011', 'translado'),
  ('00000000-0000-4000-f000-000000000012', '00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000011', 'treinamento');
insert into gestao.pernas (organizacao_id, viagem_id, ordem, origem, destino, partida_prevista, chegada_prevista) values
  ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-f000-000000000011', 1, 'SBVT', 'SBGR', '2026-12-10 10:00-03', '2026-12-10 11:30-03');

-- Grava e confere na hora as conferências do fim da transação (a falha desfaz só o que este comando gravou)
create function pg_temp.tentar(p_sql text)
  returns void
  language plpgsql
as $$
begin
  execute p_sql;
  set constraints all immediate;
  set constraints all deferred;
end;
$$;

-- As cotas
select lives_ok($$ select pg_temp.tentar($q$insert into gestao.cotas (organizacao_id, aeronave_id, proprietario_id, percentual, vale_de) values
  ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000011', '00000000-0000-4000-c000-000000000011', 60, '2026-01-01'),
  ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000011', '00000000-0000-4000-c000-000000000012', 40, '2026-01-01')$q$) $$,
  'cotas de 60 e 40 somam 100');
select throws_ok($$ select pg_temp.tentar($q$insert into gestao.cotas (organizacao_id, aeronave_id, proprietario_id, percentual, vale_de) values
  ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000012', '00000000-0000-4000-c000-000000000011', 60, '2026-01-01'),
  ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000012', '00000000-0000-4000-c000-000000000012', 30, '2026-01-01')$q$) $$,
  '23514', 'as cotas da aeronave somam 90.00 em 2026-01-01 (devem somar 100)', 'cotas de 60 e 30 são recusadas');
select throws_ok($$ select pg_temp.tentar($q$insert into gestao.cotas (organizacao_id, aeronave_id, proprietario_id, percentual, vale_de) values
  ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000011', '00000000-0000-4000-c000-000000000012', 100, '2026-12-01')$q$) $$,
  '23514', null, 'uma cota nova sem fechar as antigas passa de 100');
select lives_ok($$ select pg_temp.tentar($q$
  update gestao.cotas set vale_ate = '2026-11-30' where aeronave_id = '00000000-0000-4000-d000-000000000011';
  insert into gestao.cotas (organizacao_id, aeronave_id, proprietario_id, percentual, vale_de) values
    ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000011', '00000000-0000-4000-c000-000000000012', 100, '2026-12-01')$q$) $$,
  'a venda da cota: fecha as antigas em 30/11 e a nova vale de 1º/12');
select throws_ok($$ select pg_temp.tentar($q$update gestao.cotas set vale_ate = '2026-11-29'
  where aeronave_id = '00000000-0000-4000-d000-000000000011' and proprietario_id = '00000000-0000-4000-c000-000000000011'$q$) $$,
  '23514', 'as cotas da aeronave somam 40.00 em 2026-11-30 (devem somar 100)', 'um dia com só 40% é recusado');

-- As pernas e a aeronave
select throws_ok($$ select pg_temp.tentar($q$insert into gestao.pernas (organizacao_id, viagem_id, ordem, origem, destino, partida_prevista, chegada_prevista)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-f000-000000000011', 2, 'SBGR', 'SBRJ', '2026-12-10 11:00-03', '2026-12-10 12:00-03')$q$) $$,
  '23514', 'as pernas da viagem se sobrepõem (cada uma parte depois da chegada da anterior)', 'a segunda perna não parte antes da chegada da primeira');
select lives_ok($$ select pg_temp.tentar($q$insert into gestao.pernas (organizacao_id, viagem_id, ordem, origem, destino, partida_prevista, chegada_prevista)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-f000-000000000011', 2, 'SBGR', 'SBRJ', '2026-12-10 12:15-03', '2026-12-10 13:15-03')$q$) $$,
  'a segunda perna parte depois da chegada da primeira');
select throws_ok($$ select pg_temp.tentar($q$insert into gestao.pernas (organizacao_id, viagem_id, ordem, origem, destino, partida_prevista, chegada_prevista)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-f000-000000000012', 1, 'SBVT', 'SBCF', '2026-12-10 13:00-03', '2026-12-10 14:00-03')$q$) $$,
  '23P01', 'a aeronave PU-ZZR já está em outra viagem nesse horário', 'a aeronave não está em duas viagens ao mesmo tempo');
select lives_ok($$ select pg_temp.tentar($q$insert into gestao.pernas (organizacao_id, viagem_id, ordem, origem, destino, partida_prevista, chegada_prevista)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-f000-000000000012', 1, 'SBVT', 'SBCF', '2026-12-10 13:15-03', '2026-12-10 14:00-03')$q$) $$,
  'a outra viagem começa quando a primeira termina');
select lives_ok($$ select pg_temp.tentar($q$
  update gestao.viagens set situacao = 'cancelado', motivo_do_cancelamento = 'meteorologia' where id = '00000000-0000-4000-f000-000000000012';
  update gestao.pernas set partida_prevista = '2026-12-10 12:30-03' where viagem_id = '00000000-0000-4000-f000-000000000012'$q$) $$,
  'a viagem cancelada não ocupa a aeronave');
select throws_ok($$ select pg_temp.tentar($q$update gestao.viagens set situacao = 'planejado', motivo_do_cancelamento = null
  where id = '00000000-0000-4000-f000-000000000012'$q$) $$,
  '23P01', null, 'reabrir a viagem cancelada no horário de outra é recusado');
select throws_ok($$ insert into gestao.pernas (organizacao_id, viagem_id, ordem, origem, destino, partida_prevista, chegada_prevista)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-f000-000000000011', 3, 'SBRJ', 'SBRJ', '2026-12-11 10:00-03', '2026-12-11 11:00-03') $$,
  '23514', null, 'a perna vai de um aeródromo a outro');
select throws_ok($$ insert into gestao.pernas (organizacao_id, viagem_id, ordem, origem, destino, partida_prevista, chegada_prevista, calco_saida)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-f000-000000000011', 3, 'SBRJ', 'SBVT', '2026-12-11 10:00-03', '2026-12-11 11:00-03', '2026-12-11 10:05-03') $$,
  '23514', null, 'os calços vêm juntos (a saída e a chegada)');
select throws_ok($$ insert into gestao.pernas (organizacao_id, viagem_id, ordem, origem, destino, partida_prevista, chegada_prevista, calco_saida, calco_chegada)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-f000-000000000011', 3, 'SBRJ', 'SBVT', '2026-12-11 10:00-03', '2026-12-11 11:00-03', '2026-12-11 11:05-03', '2026-12-11 10:05-03') $$,
  '23514', null, 'o calço da chegada depois o da saída');

-- A viagem
select throws_ok($$ insert into gestao.viagens (organizacao_id, aeronave_id, tipo)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000012', 'proprietario') $$,
  '23514', null, 'a viagem do proprietário diz qual proprietário');
select throws_ok($$ insert into gestao.viagens (organizacao_id, aeronave_id, tipo, situacao)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000012', 'translado', 'cancelado') $$,
  '23514', null, 'a viagem cancelada diz o motivo');
select throws_ok($$ insert into gestao.viagens (organizacao_id, aeronave_id, tipo, motivo_do_cancelamento)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000012', 'translado', 'outro') $$,
  '23514', null, 'só a viagem cancelada tem o motivo');

-- A tripulação
insert into gestao.tripulantes (organizacao_id, viagem_id, piloto_id, funcao) values
  ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-f000-000000000011', '00000000-0000-4000-e000-000000000011', 'comandante');
select throws_ok($$ insert into gestao.tripulantes (organizacao_id, viagem_id, piloto_id, funcao)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-f000-000000000011', '00000000-0000-4000-e000-000000000012', 'comandante') $$,
  '23505', null, 'um comandante por viagem');
select lives_ok($$ insert into gestao.tripulantes (organizacao_id, viagem_id, piloto_id, funcao)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-f000-000000000011', '00000000-0000-4000-e000-000000000012', 'copiloto') $$,
  'o copiloto com o comandante');

-- Os formatos e os documentos
select throws_ok($$ insert into gestao.aeronaves (organizacao_id, matricula, modelo, tripulacao_minima, base)
  values ('00000000-0000-4000-b000-000000000011', 'PUZZT', 'seneca-v', 1, 'SBVT') $$, '23514', null, 'a matrícula leva o hífen');
select throws_ok($$ insert into gestao.aeronaves (organizacao_id, matricula, modelo, tripulacao_minima, base)
  values ('00000000-0000-4000-b000-000000000011', 'PU-ZZR', 'seneca-v', 1, 'SBVT') $$, '23505', null, 'a matrícula não se repete na organização');
select throws_ok($$ insert into gestao.documentos_da_aeronave (organizacao_id, aeronave_id, tipo, fonte)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000011', 'cma', 'operador') $$,
  '23503', null, 'um documento de piloto (o CMA) não vai para a aeronave');
select throws_ok($$ insert into gestao.documentos_do_piloto (organizacao_id, piloto_id, tipo, validade, fonte)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-e000-000000000011', 'cma', '2027-06-01', 'operador') $$,
  '23514', null, 'o CMA diz a classe');
select throws_ok($$ insert into gestao.documentos_da_aeronave (organizacao_id, aeronave_id, tipo, validade, fonte)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000011', 'cva', '2027-06-01', 'rab') $$,
  '23514', null, 'o que veio do RAB diz quando foi consultado');
select throws_ok($$ insert into gestao.membros (organizacao_id, usuario, papel)
  values ('00000000-0000-4000-b000-000000000011', (select id from auth.users limit 1), 'proprietario') $$,
  '23514', null, 'o membro proprietário aponta para o cadastro dele');

-- As finanças
select throws_ok($$ insert into gestao.lancamentos (organizacao_id, aeronave_id, categoria, competencia, descricao, valor, vencimento)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000011', 'seguro', '2026-12-15', 'Seguro', 100, '2026-12-20') $$,
  '23514', null, 'a competência é o primeiro dia do mês');
select throws_ok($$ insert into gestao.lancamentos (organizacao_id, aeronave_id, categoria, competencia, descricao, valor, vencimento, reembolsado_em)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000011', 'seguro', '2026-12-01', 'Seguro', 100, '2026-12-20', '2026-12-21') $$,
  '23514', null, 'reembolsado só depois de pago');
select throws_ok($$ insert into gestao.proximas_inspecoes (organizacao_id, aeronave_id, descricao, informada_em)
  values ('00000000-0000-4000-b000-000000000011', '00000000-0000-4000-d000-000000000011', 'Fase 1', '2026-12-01') $$,
  '23514', null, 'a próxima inspeção diz a data ou as horas');

-- A hora da última gravação
update gestao.aeronaves set atualizado_em = '2020-01-01' where id = '00000000-0000-4000-d000-000000000012';
update gestao.aeronaves set ativa = false where id = '00000000-0000-4000-d000-000000000012';
select is((select atualizado_em from gestao.aeronaves where id = '00000000-0000-4000-d000-000000000012'), now(), 'a gravação anota a hora dela, mesmo que peça outra');

-- Uma organização apagada leva tudo dela junto
delete from gestao.organizacoes where id = '00000000-0000-4000-b000-000000000011';
select is((select count(*)::int from gestao.aeronaves where organizacao_id = '00000000-0000-4000-b000-000000000011')
  + (select count(*)::int from gestao.pernas where organizacao_id = '00000000-0000-4000-b000-000000000011'), 0,
  'apagar a organização apaga o que é dela');

select * from finish();
rollback;
