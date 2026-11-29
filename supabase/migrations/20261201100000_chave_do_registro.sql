-- A chave do registro (#125, o seguimento do D5 da fumaça): quando a resposta de registrar_solicitacao se perde, quem
-- registra não sabe se o pedido foi gravado, e o segundo clique o registraria de novo. O app gera uma chave por envio do
-- formulário e a manda de novo na nova tentativa; a chave que já registrou um pedido devolve o id dele.
-- - solicitacoes.chave_do_registro: vazia nos pedidos de antes e nos das abas abertas do app de antes; única.
-- - registrar_solicitacao com 17 argumentos (a de 16 com p_chave, sem valor padrão: o PostgREST escolhe a função pelos nomes
--   dos argumentos, e as cinco nunca se confundem). A de 16 fica como está, para as abas abertas do app de antes, e é ela
--   quem registra: as regras continuam num lugar só. Sem a chave (null), a de 17 é a de 16. Com ela, na ordem:
--   1. quem pode (42501), antes de olhar a chave: quem não registra pedidos não descobre nada por ela;
--   2. a trava da chave, até o fim da transação: a nova tentativa que chega com a primeira ainda em andamento espera por
--      ela, e vê o que ela gravou (cada comando da função lê o que foi confirmado até ali). A trava vem sempre antes da
--      dos voos locais (a da de 16): as duas nunca se cruzam. O índice único é a garantia de baixo;
--   3. a chave já registrada: o id do pedido, sem conferir de novo o prazo nem o limite de voos locais (o pedido já
--      passou por eles, e ele mesmo pode ter enchido o horário), se é o mesmo registro: desta conta, não cancelado, com os
--      mesmos dados e com a aprovação que este envio pede (a exceção nasce aprovada). Senão, PT409 com a dica chave, sem
--      dizer de quem é nem o id: o app diz que o pedido mudou, em vez de dizer que o registrou;
--   4. a chave nova: o registro pela de 16 (a recusa desfaz tudo: ela não gasta a chave) e a chave gravada no pedido.
-- Só acrescenta: nenhuma função sai nem muda. A regra de leitura e os direitos da tabela são os mesmos (a chave não abre
-- nada: só a conta que registrou o pedido a usa).
-- As mesmas regras estão em JavaScript (recusaDaChave, em js/agenda.js: o modo local, o servidor falso e o cliente falso dos
-- testes), com os casos de test/helpers/casos-da-agenda.js (CASOS_DA_CHAVE), que são verificações de
-- supabase/tests/database/agenda-chave.test.sql (test/unit/espelho-do-banco.test.js confere).

alter table public.solicitacoes
  add column chave_do_registro uuid,
  add constraint solicitacoes_chave_do_registro unique (chave_do_registro);
comment on column public.solicitacoes.chave_do_registro is 'A chave do envio que registrou o pedido (a nova tentativa manda a mesma); vazia: registrado sem ela.';

create function public.registrar_solicitacao(
  p_data date, p_aluno integer, p_aluno_nome text, p_missao text, p_janela text, p_horario text, p_horas numeric,
  p_registrado_por text, p_observacao text, p_excecao boolean,
  p_recurso text, p_missao_do_curso uuid, p_confirmar_limite boolean,
  p_horario2 text, p_aprovar boolean, p_esperar boolean,
  p_chave uuid
)
  returns bigint
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  quem text := public.perfil_atual()::text;
  v public.solicitacoes;
  nova bigint;
  -- as horas como a de 16 as grava (o Ground, sempre 1,5 h); num if, e não num case dentro da condição: o Supabase CLI
  -- corta o corpo da função num "case ... end" dentro de um if (DbPushApplyError na prévia, 29/11)
  horas_gravadas numeric;
begin
  if quem is null or quem not in ('secretaria', 'operador') then
    raise exception 'somente a secretaria e os operadores registram pedidos na agenda' using errcode = '42501';
  end if;
  if p_missao like 'Ground%' then
    horas_gravadas := 1.5;
  else
    horas_gravadas := round(p_horas, 1);
  end if;
  if p_chave is not null then
    perform pg_advisory_xact_lock(hashtextextended('agenda-chave:' || p_chave::text, 0));
    select * into v from public.solicitacoes s where s.chave_do_registro = p_chave;
    if found then
      if v.usuario is distinct from auth.uid()
        or v.cancelada_em is not null
        or (v.aprovada_em is not null) is distinct from (coalesce(p_aprovar, false) or v.excecao)
        or v.data is distinct from p_data
        or v.aluno is distinct from p_aluno
        or v.missao is distinct from p_missao
        or v.missao_do_curso is distinct from p_missao_do_curso
        or v.recurso is distinct from nullif(trim(p_recurso), '')
        or v.horario is distinct from p_horario
        or v.horario2 is distinct from p_horario2
        or v.horas is distinct from horas_gravadas
        or v.observacao is distinct from nullif(trim(p_observacao), '')
        or v.registrado_por is distinct from trim(p_registrado_por)
      then
        raise exception 'a chave já registrou um pedido, que não é este ou mudou depois' using errcode = 'PT409', hint = 'chave';
      end if;
      return v.id;
    end if;
  end if;
  nova := public.registrar_solicitacao(p_data, p_aluno, p_aluno_nome, p_missao, p_janela, p_horario, p_horas, p_registrado_por, p_observacao, p_excecao,
    p_recurso, p_missao_do_curso, p_confirmar_limite, p_horario2, p_aprovar, p_esperar);
  if p_chave is not null then
    update public.solicitacoes set chave_do_registro = p_chave where id = nova;
  end if;
  return nova;
end;
$$;
revoke execute on function public.registrar_solicitacao(date, integer, text, text, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean, boolean, uuid) from public, anon;
grant execute on function public.registrar_solicitacao(date, integer, text, text, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean, boolean, uuid) to authenticated;
