-- Os pedidos editáveis (Pedro, 30/11: "There is no easy way to change an unapproved pedido. Make pedidos editable."): a
-- secretaria e os operadores mudam um pedido da agenda no lugar, sem cancelar e registrar de novo. Depois das do
-- lançamento de 30/11 e da dos valores por hora (20261202100000): só acrescenta, nada sai nem muda.
-- - Três colunas, todas vazias nos pedidos de antes e nos que nunca foram editados: editada_em (a última edição),
--   editada_por (o nome digitado no formulário, como registrado_por) e editada_usuario (a conta). A próxima edição as
--   troca: a tabela guarda só a última.
-- - editar_solicitacao(id, ...) devolve editada_em. Muda a missão, a missão do curso, o recurso, o horário, a 2ª
--   preferência, a duração e a observação. Não muda o id, a data, o aluno, quem registrou (registrado_por, registrado_em,
--   usuario, conta), a chave do registro, a aprovação nem o cancelamento: mudar a data é cancelar e registrar de novo. O
--   id fica, e com ele o lugar do pedido na fila (a ordem de chegada é a dos ids). A janela passa a ser a do horário
--   específico (um pedido de antes de 14/11, num período, ganha o horário). As regras, as do registro
--   (registrar_solicitacao_interna, com as regras do recurso), nesta ordem:
--   1. quem pode: a secretaria e os operadores (o administrador conta como operador): 42501;
--   2. o pedido, travado até o fim da transação: o que não existe ou foi cancelado, P0002;
--   3. a data do pedido que já passou (a de São Paulo): PT403, passada. Nem a exceção da coordenação a abre;
--   4. quem editou (o nome digitado): de 1 a 80 letras, sem os espaços das pontas: 22023, editada_por. O registro deixa
--      a recusa de registrado_por para a regra da tabela (23514, sem dica); aqui a função recusa antes, com a dica do
--      campo, e a coluna tem a mesma regra da tabela;
--   5. o horário específico, HH:MM (22023, horario), e a duração: o Ground sempre 1,5 h; as outras, de 0,1 h a 5 h
--      (22023, horas);
--   6. o recurso (obrigatório, e um dos que a missão permite com as horas: 22023, recurso), os horários fixos (o Noturno
--      às 17:30 e o Voo Solo às 06:30: 22023, horario) e a missão do curso (existe, está no programa e é do tipo do
--      pedido: 22023, missao), como no registro;
--   7. a 2ª preferência: outro horário HH:MM, diferente do 1º, nunca no Noturno ou no Voo Solo (22023, horario2); a
--      confirmação do 7º voo local e a lista de espera juntas são recusadas (22023, esperar);
--   8. no máximo 6 voos locais no mesmo horário, com a trava do horário do registro: conta os outros pedidos não
--      cancelados da data e do horário numa missão local, sem este. Com 6 ou mais: a confirmação que o pedido já tem fica,
--      quando o horário e a missão não mudaram; senão, a confirmação nova (p_confirmar_limite) fica registrada (o nome da
--      conta e a hora); ou a lista de espera (p_esperar), sem confirmação; sem nenhuma das duas, PT422 (locais). Com
--      vaga, ou noutra missão, a confirmação de antes sai;
--   9. o prazo da data (PT403, prazo) e a exceção da coordenação, só dos operadores (42501, excecao), como no registro:
--      fora do prazo, a edição também é uma exceção. A coluna excecao continua dizendo como o pedido foi registrado.
-- - O app lê editada_em: o pedido editado depois de entrar no dia (o registro do pedido guarda a edição que recebeu)
--   atualiza o registro da escala daquela data.
-- - Desta mudança em diante, o app não lê nem grava a aprovação (aprovada_em e as outras colunas dela): todo pedido não
--   cancelado vai para a escala. As colunas e as funções da aprovação ficam no banco, sem uso pelo app; a edição não as
--   muda.
-- - cancelar_solicitacao (trocada): o pedido de uma data que já passou não é cancelado, aprovado ou não (PT403, passada).
--   Antes, a recusa era só do aprovado; sem a aprovação no app, todo pedido novo ficaria sem ela.
-- - Sem "case": o Supabase CLI corta o corpo de uma função num "case ... end" dentro de um if (DbPushApplyError na prévia,
--   29/11); aqui só if e else.
-- As mesmas regras estão em JavaScript (o modo local, js/backends/local.js, e o servidor falso dos testes,
-- test/e2e/falso/agenda.js), com os casos de test/helpers/casos-da-edicao.js, que são verificações de
-- supabase/tests/database/agenda-edicao.test.sql (test/unit/espelho-do-banco.test.js confere).

alter table public.solicitacoes
  add column editada_em timestamptz,
  add column editada_por text check (char_length(editada_por) between 1 and 80),
  add column editada_usuario uuid references auth.users (id) on delete set null;
comment on table public.solicitacoes is 'Agenda de solicitações de voo (os pedidos). Gravação somente pelas funções registrar_solicitacao, editar_solicitacao, cancelar_solicitacao, aprovar_solicitacoes e retirar_aprovacao_da_solicitacao.';
comment on column public.solicitacoes.editada_em is 'A última edição do pedido (editar_solicitacao); vazia: nunca editado.';
comment on column public.solicitacoes.editada_por is 'Quem fez a última edição (o nome digitado no formulário); vazio: nunca editado.';
comment on column public.solicitacoes.editada_usuario is 'A conta que fez a última edição; vazia: nunca editado.';

create function public.editar_solicitacao(
  p_id bigint, p_missao text, p_horario text, p_horas numeric, p_editada_por text, p_observacao text, p_excecao boolean,
  p_recurso text, p_missao_do_curso uuid, p_confirmar_limite boolean, p_horario2 text, p_esperar boolean
)
  returns timestamptz
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  quem text := public.perfil_atual()::text;
  v public.solicitacoes;
  v_horas numeric := round(p_horas, 1);
  v_recurso text := nullif(trim(p_recurso), '');
  v_editada_por text := trim(p_editada_por);
  v_conta text;
  v_confirmado_por text;
  v_confirmado_em timestamptz;
  agora timestamptz := now();
begin
  if quem is null or quem not in ('secretaria', 'operador') then
    raise exception 'somente a secretaria e os operadores editam pedidos da agenda' using errcode = '42501';
  end if;
  select * into v from public.solicitacoes where id = p_id for update;
  if not found or v.cancelada_em is not null then
    raise exception 'pedido % não encontrado ou cancelado', p_id using errcode = 'P0002';
  end if;
  -- A data que já passou (São Paulo): nem a exceção da coordenação a abre
  if v.data < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'a data do pedido já passou' using errcode = 'PT403', hint = 'passada';
  end if;
  if v_editada_por is null or char_length(v_editada_por) < 1 or char_length(v_editada_por) > 80 then
    raise exception 'informe quem editou o pedido (até 80 letras)' using errcode = '22023', hint = 'editada_por';
  end if;
  if p_horario is null or p_horario !~ '^[0-2][0-9]:[0-5][0-9]$' then
    raise exception 'o pedido é num horário específico' using errcode = '22023', hint = 'horario';
  end if;
  if p_missao like 'Ground%' then
    v_horas := 1.5;
  elsif v_horas is null or v_horas <= 0 or v_horas > 5 then
    raise exception 'a duração vai de 0,1 h a 5 h' using errcode = '22023', hint = 'horas';
  end if;
  -- O recurso: obrigatório e um dos que a missão permite, com as horas
  if v_recurso is null then
    raise exception 'o pedido precisa do recurso' using errcode = '22023', hint = 'recurso';
  end if;
  if public.missao_e_recurso_validos(p_missao, v_recurso, v_horas) is not true then
    raise exception 'a missão % não é feita no % com essas horas', p_missao, v_recurso using errcode = '22023', hint = 'recurso';
  end if;
  -- Os horários fixos (os do app: js/horarios.js, horariosDaMissao)
  if p_missao = 'Noturno' and p_horario is distinct from '17:30' then
    raise exception 'o Noturno sai sempre às 17:30' using errcode = '22023', hint = 'horario';
  end if;
  if p_missao = 'Voo Solo' and p_horario is distinct from '06:30' then
    raise exception 'o Voo Solo sai sempre às 06:30' using errcode = '22023', hint = 'horario';
  end if;
  -- A missão do curso: existe, está no programa (nem ela nem a fase dela foram retiradas) e é do tipo do pedido
  if p_missao_do_curso is not null and not exists (
    select 1 from public.missoes_do_curso m join public.fases_do_curso f on f.id = m.fase
    where m.id = p_missao_do_curso and not m.removida and not f.removida and m.tipo_de_missao = p_missao
  ) then
    raise exception 'a missão do curso não existe, saiu do programa ou é de outro tipo' using errcode = '22023', hint = 'missao';
  end if;
  -- A 2ª preferência: outro horário exato; o Noturno e o Voo Solo têm um horário só
  if p_horario2 is not null and (p_horario2 !~ '^[0-2][0-9]:[0-5][0-9]$' or p_horario2 = p_horario or p_missao in ('Noturno', 'Voo Solo')) then
    raise exception 'a 2ª preferência é outro horário específico (o Noturno e o Voo Solo têm um horário só)' using errcode = '22023', hint = 'horario2';
  end if;
  if coalesce(p_confirmar_limite, false) and coalesce(p_esperar, false) then
    raise exception 'o 7º voo local é confirmado ou vai para a lista de espera, não os dois' using errcode = '22023', hint = 'esperar';
  end if;
  -- No máximo 6 voos locais (Voo Local, Voo Solo e TGL) no mesmo horário, sem contar este pedido; a trava é a do registro
  -- (a mesma chave): o registro e a edição no mesmo horário esperam um pelo outro
  if p_missao in ('Voo Local', 'Voo Solo', 'TGL (TMA)') then
    perform pg_advisory_xact_lock(hashtext('agenda-locais:' || v.data::text || ':' || p_horario));
    if (select count(*) from public.solicitacoes s
        where s.data = v.data and s.janela = 'horario' and s.horario = p_horario and s.cancelada_em is null and s.id <> v.id
          and s.missao in ('Voo Local', 'Voo Solo', 'TGL (TMA)')) >= 6 then
      if v.limite_confirmado_em is not null and v.horario = p_horario and v.missao = p_missao then
        v_confirmado_por := v.limite_confirmado_por;
        v_confirmado_em := v.limite_confirmado_em;
      elsif coalesce(p_confirmar_limite, false) then
        v_conta := (select coalesce(nullif(p.nome, ''), u.email) from auth.users u left join public.perfis p on p.usuario = u.id where u.id = auth.uid());
        v_confirmado_por := coalesce(v_conta, '');
        v_confirmado_em := agora;
      elsif not coalesce(p_esperar, false) then
        raise exception 'já há 6 voos locais (Voo Local, Voo Solo e TGL) às %, o máximo no mesmo horário', p_horario
          using errcode = 'PT422', hint = 'locais';
      end if;
    end if;
  end if;
  -- O prazo da data e a exceção da coordenação, como no registro
  if not public.prazo_da_agenda_permite(v.data, now()) then
    if not coalesce(p_excecao, false) then
      raise exception 'prazo encerrado: pedido para o dia seguinte só até as 13:00' using errcode = 'PT403', hint = 'prazo';
    end if;
    if quem <> 'operador' then
      raise exception 'a exceção da coordenação é só para operadores' using errcode = '42501', hint = 'excecao';
    end if;
  end if;

  update public.solicitacoes
  set missao = p_missao, missao_do_curso = p_missao_do_curso, recurso = v_recurso, janela = 'horario', horario = p_horario,
      horario2 = p_horario2, horas = v_horas, observacao = nullif(trim(p_observacao), ''),
      limite_confirmado_por = v_confirmado_por, limite_confirmado_em = v_confirmado_em,
      editada_em = agora, editada_por = v_editada_por, editada_usuario = auth.uid()
  where id = v.id;
  return agora;
end;
$$;
revoke execute on function public.editar_solicitacao(bigint, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean) from public, anon;
grant execute on function public.editar_solicitacao(bigint, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean) to authenticated;

-- Cancelar: o pedido de uma data que já passou não é cancelado, aprovado ou não (a escala dessa data já voou). Antes, só
-- o aprovado tinha a recusa; sem a aprovação no app, todo pedido novo ficaria sem ela
create or replace function public.cancelar_solicitacao(p_id bigint, p_cancelada_por text)
  returns void
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v public.solicitacoes;
begin
  if public.perfil_atual()::text is null or public.perfil_atual()::text not in ('secretaria', 'operador') then
    raise exception 'somente a secretaria e os operadores cancelam pedidos da agenda' using errcode = '42501';
  end if;
  select * into v from public.solicitacoes where id = p_id for update;
  if not found or v.cancelada_em is not null then
    raise exception 'pedido % não encontrado ou já cancelado', p_id using errcode = 'P0002';
  end if;
  if v.data < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'o pedido de uma data que já passou não é cancelado' using errcode = 'PT403', hint = 'passada';
  end if;
  update public.solicitacoes
  set cancelada_em = now(), cancelada_por = trim(p_cancelada_por), cancelada_usuario = auth.uid()
  where id = p_id;
end;
$$;
revoke execute on function public.cancelar_solicitacao(bigint, text) from public, anon;
grant execute on function public.cancelar_solicitacao(bigint, text) to authenticated;
