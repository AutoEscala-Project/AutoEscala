-- Os valores por hora da Análise (o issue #116; docs/ANALISE-VALOR.md, seção 5, a opção B): o custo por hora de cada
-- recurso e o valor por hora do INVA por atividade, numa tabela própria, com vigência, fora do cadastro (que o Operador e
-- a Secretaria leem). Depois do lançamento de 30/11 (depois da 20261201200000): só acrescenta, nada sai nem muda.
-- - valores_por_hora só cresce: o valor numa data é o da linha de maior vale_de até ela; no empate, o maior id (a correção
--   é outra linha). centavos vazio (null) encerra: daquela data em diante, sem valor. A própria tabela é a auditoria: um
--   valor em reais nunca vai para o Histórico (que todos os perfis da escala leem).
-- - tipo: 'recurso' (alvo: a matrícula, ou SALA-GROUND) e 'inva' (alvo: o id do INVA no cadastro, ou '*', o padrão da
--   escola; atividade: voo, simulador ou ground). A tabela já aceita 'receita' (por categoria), reservada para a margem
--   das horas escaladas; salvar_valores ainda a recusa (só o custo, por enquanto: a decisão 1 do Pedro, 29/11). Quando a
--   receita vier, muda só a função.
-- - Quem lê: o Administrador e o Gestor, por le_valores(). Quem grava: só o Administrador, por salvar_valores(jsonb),
--   tudo ou nada. Ninguém lê nem grava a tabela direto (nenhum direito, nenhuma política); o Operador, a Secretaria, a TV
--   da recepção (painel), a conta sem perfil e o anônimo são recusados (42501). perfil_atual() transforma o Administrador
--   em Operador: por isso administrador_atual().
-- - Nenhum valor é semeado: o Administrador digita os valores no painel "Valores por hora" da Análise.
-- - Sem "case": o Supabase CLI corta o corpo de uma função num "case ... end" dentro de um if (DbPushApplyError na prévia,
--   29/11); aqui só if e else.
-- As mesmas regras estão em JavaScript (recusaDosValores, em js/valor.js: o modo local e o servidor falso dos testes), com
-- os casos de test/helpers/casos-dos-valores.js, que são verificações de supabase/tests/database/valores.test.sql
-- (test/unit/espelho-do-banco.test.js confere).

create table public.valores_por_hora (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('recurso', 'inva', 'receita')),
  alvo text not null check (char_length(alvo) between 1 and 40),
  atividade text check (atividade in ('voo', 'simulador', 'ground')),
  centavos integer check (centavos between 0 and 10000000),
  vale_de date not null check (vale_de between date '2020-01-01' and date '2100-12-31'),
  registrado_em timestamptz not null default now(),
  registrado_por text,
  constraint valores_por_hora_atividade_do_inva check ((tipo = 'inva') = (atividade is not null))
);
comment on table public.valores_por_hora is 'Valores por hora da Análise (custo do recurso e do INVA; a receita, reservada), com vigência. Só cresce. Leitura por public.le_valores (Administrador e Gestor); gravação por public.salvar_valores (Administrador).';
create index valores_por_hora_alvo on public.valores_por_hora (tipo, alvo, atividade, vale_de);

alter table public.valores_por_hora enable row level security;
revoke all on public.valores_por_hora from public, anon, authenticated;

-- Os valores, todos (a vigência é decidida no navegador de quem lê), na ordem em que foram gravados
create function public.le_valores()
  returns table (id bigint, tipo text, alvo text, atividade text, centavos integer, vale_de date, registrado_em timestamptz, registrado_por text)
  language plpgsql
  stable
  security definer
  set search_path = ''
as $$
begin
  if not (public.administrador_atual() or coalesce(public.perfil_atual()::text = 'gestor', false)) then
    raise exception 'somente o Administrador e o Gestor leem os valores por hora' using errcode = '42501';
  end if;
  return query
    select v.id, v.tipo, v.alvo, v.atividade, v.centavos, v.vale_de, v.registrado_em, v.registrado_por
    from public.valores_por_hora v
    order by v.id;
end;
$$;
-- Também do service_role (como a registrar_solicitacao_interna): um script com a chave de serviço não chama estas
-- funções (42501; nem passaria, sem quem está conectado). Ele ainda lê e grava a tabela direto (os direitos padrão
-- do Supabase e o BYPASSRLS do service_role), o que nenhum script do app faz
revoke execute on function public.le_valores() from public, anon, service_role;
grant execute on function public.le_valores() to authenticated;

-- Grava uma lista de valores ([{ tipo, alvo, atividade, centavos, vale_de }], de 1 a 200), tudo ou nada: a primeira
-- recusa desfaz a gravação inteira. A mensagem de cada recusa diz o que está errado; a dica (hint), o campo. Devolve
-- quantos valores gravou
create function public.salvar_valores(p_valores jsonb)
  returns integer
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v jsonb;
  v_tipo text;
  v_alvo text;
  v_atividade text;
  v_centavos integer;
  v_numero numeric;
  v_vale_de date;
  v_quem text;
  gravados integer := 0;
begin
  if not public.administrador_atual() then
    raise exception 'somente o Administrador grava os valores por hora' using errcode = '42501';
  end if;
  if p_valores is null or jsonb_typeof(p_valores) <> 'array' or jsonb_array_length(p_valores) < 1 or jsonb_array_length(p_valores) > 200 then
    raise exception 'grave de 1 a 200 valores de cada vez' using errcode = '22023', hint = 'valores';
  end if;
  select coalesce(nullif(p.nome, ''), u.email) into v_quem
  from auth.users u left join public.perfis p on p.usuario = u.id
  where u.id = auth.uid();

  for v in select e.valor from jsonb_array_elements(p_valores) with ordinality as e(valor, ordem) order by e.ordem loop
    if jsonb_typeof(v) <> 'object' then
      raise exception 'grave de 1 a 200 valores de cada vez' using errcode = '22023', hint = 'valores';
    end if;

    if jsonb_typeof(v->'tipo') is distinct from 'string' or (v->>'tipo') not in ('recurso', 'inva') then
      raise exception 'tipo de valor inválido (recurso ou inva)' using errcode = '22023', hint = 'tipo';
    end if;
    v_tipo := v->>'tipo';

    v_alvo := null;
    if jsonb_typeof(v->'alvo') = 'string' then
      v_alvo := v->>'alvo';
    end if;
    if v_tipo = 'recurso' then
      if v_alvo is null or v_alvo !~ '^[A-Z0-9][A-Z0-9-]{1,14}$' then
        raise exception 'recurso ou INVA inválido' using errcode = '22023', hint = 'alvo';
      end if;
    else
      if v_alvo is null or (v_alvo <> '*' and v_alvo !~ '^[1-9][0-9]{0,8}$') then
        raise exception 'recurso ou INVA inválido' using errcode = '22023', hint = 'alvo';
      end if;
    end if;

    v_atividade := null;
    if v_tipo = 'inva' then
      if jsonb_typeof(v->'atividade') is distinct from 'string' or (v->>'atividade') not in ('voo', 'simulador', 'ground') then
        raise exception 'atividade inválida (voo, simulador ou ground só no INVA)' using errcode = '22023', hint = 'atividade';
      end if;
      v_atividade := v->>'atividade';
    else
      if jsonb_typeof(v->'atividade') is not null and jsonb_typeof(v->'atividade') <> 'null' then
        raise exception 'atividade inválida (voo, simulador ou ground só no INVA)' using errcode = '22023', hint = 'atividade';
      end if;
    end if;

    if not (v ? 'centavos') then
      raise exception 'o valor vai de 0 a 100.000,00 reais por hora (vazio encerra)' using errcode = '22023', hint = 'centavos';
    end if;
    v_centavos := null;
    if jsonb_typeof(v->'centavos') = 'number' then
      v_numero := (v->>'centavos')::numeric;
      if v_numero <> trunc(v_numero) or v_numero < 0 or v_numero > 10000000 then
        raise exception 'o valor vai de 0 a 100.000,00 reais por hora (vazio encerra)' using errcode = '22023', hint = 'centavos';
      end if;
      v_centavos := v_numero::integer;
    elsif jsonb_typeof(v->'centavos') <> 'null' then
      raise exception 'o valor vai de 0 a 100.000,00 reais por hora (vazio encerra)' using errcode = '22023', hint = 'centavos';
    end if;

    if jsonb_typeof(v->'vale_de') is distinct from 'string' or (v->>'vale_de') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'data de vigência inválida' using errcode = '22023', hint = 'vale_de';
    end if;
    begin
      v_vale_de := (v->>'vale_de')::date;
    exception when others then
      raise exception 'data de vigência inválida' using errcode = '22023', hint = 'vale_de';
    end;
    if v_vale_de < date '2020-01-01' or v_vale_de > date '2100-12-31' then
      raise exception 'data de vigência inválida' using errcode = '22023', hint = 'vale_de';
    end if;

    insert into public.valores_por_hora (tipo, alvo, atividade, centavos, vale_de, registrado_por)
    values (v_tipo, v_alvo, v_atividade, v_centavos, v_vale_de, v_quem);
    gravados := gravados + 1;
  end loop;
  return gravados;
end;
$$;
revoke execute on function public.salvar_valores(jsonb) from public, anon, service_role;
grant execute on function public.salvar_valores(jsonb) to authenticated;
