-- Gestão de aeronaves: a operação. Uma viagem é de uma aeronave (pedida por um proprietário, ou um translado, voo de
-- manutenção ou treinamento) e tem pernas, em ordem, e a tripulação. A Lei do Aeronauta e as regras da escala ficam no
-- app (js/gestao/regras/), uma implementação só para os dois modos (local e banco); aqui, só o que o banco confere barato:
-- a ordem e o horário das pernas, uma aeronave em uma viagem por vez, um comandante por viagem.
-- O tempo de voo da lei é calço a calço (Lei 13.475/2017, art. 30): cada perna guarda o previsto e, depois do voo, os
-- calços (a saída e a chegada), não a decolagem e o pouso.

create table gestao.viagens (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  aeronave_id uuid not null,
  -- Quem pediu: o proprietário (na viagem do proprietário); vazio nos outros tipos
  proprietario_id uuid,
  tipo text not null check (tipo in ('proprietario', 'translado', 'manutencao', 'treinamento')),
  situacao text not null default 'planejado' check (situacao in ('planejado', 'confirmado', 'realizado', 'cancelado')),
  motivo_do_cancelamento text check (motivo_do_cancelamento in ('proprietario', 'meteorologia', 'manutencao', 'tripulacao', 'outro')),
  observacao text check (char_length(observacao) <= 500),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (organizacao_id, id),
  foreign key (organizacao_id, aeronave_id) references gestao.aeronaves (organizacao_id, id) on delete cascade,
  foreign key (organizacao_id, proprietario_id) references gestao.proprietarios (organizacao_id, id),
  check ((tipo = 'proprietario') = (proprietario_id is not null)),
  check ((situacao = 'cancelado') = (motivo_do_cancelamento is not null))
);
comment on table gestao.viagens is 'Viagens de uma aeronave: tipo, situação (o motivo, se cancelada) e quem pediu. As pernas e a tripulação em tabelas próprias.';

create table gestao.pernas (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  viagem_id uuid not null,
  ordem smallint not null check (ordem between 1 and 20),
  origem text not null references gestao.aerodromos (icao),
  destino text not null references gestao.aerodromos (icao),
  partida_prevista timestamptz not null,
  chegada_prevista timestamptz not null,
  -- Os calços (o tempo de voo da lei), depois do voo
  calco_saida timestamptz,
  calco_chegada timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (organizacao_id, id),
  unique (viagem_id, ordem),
  foreign key (organizacao_id, viagem_id) references gestao.viagens (organizacao_id, id) on delete cascade,
  check (origem <> destino),
  check (chegada_prevista > partida_prevista),
  check ((calco_saida is null) = (calco_chegada is null)),
  check (calco_chegada > calco_saida)
);
comment on table gestao.pernas is 'As pernas de uma viagem, em ordem: origem, destino, o horário previsto e os calços (o tempo de voo, calço a calço).';

-- As pernas de uma viagem em ordem (cada uma parte depois da chegada da anterior), e uma aeronave em uma viagem por vez:
-- nenhuma perna de outra viagem não cancelada da mesma aeronave cruza com as desta. Sem exclusion constraint: a aeronave e
-- a situação ficam na viagem e o horário na perna (copiá-los para a perna repetiria o fato); o gatilho no fim da transação
-- confere a viagem inteira. Security definer: a conferência vê todas as viagens da aeronave, não só as que quem grava lê
create function gestao.conferir_pernas()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_viagem uuid;
  v_conflito record;
begin
  if tg_table_name = 'viagens' then
    v_viagem := new.id;
  else
    v_viagem := coalesce(new.viagem_id, old.viagem_id);
  end if;
  if exists (
    select 1 from gestao.pernas a join gestao.pernas b on b.viagem_id = a.viagem_id and b.ordem > a.ordem
    where a.viagem_id = v_viagem and b.partida_prevista < a.chegada_prevista
  ) then
    raise exception 'as pernas da viagem se sobrepõem (cada uma parte depois da chegada da anterior)' using errcode = '23514', hint = 'partida_prevista';
  end if;
  select o.id, a.matricula into v_conflito
  from gestao.viagens v
  join gestao.pernas p on p.viagem_id = v.id
  join gestao.viagens o on o.aeronave_id = v.aeronave_id and o.id <> v.id and o.situacao <> 'cancelado'
  join gestao.pernas q on q.viagem_id = o.id
  join gestao.aeronaves a on a.id = v.aeronave_id
  where v.id = v_viagem and v.situacao <> 'cancelado'
    and tstzrange(p.partida_prevista, p.chegada_prevista) && tstzrange(q.partida_prevista, q.chegada_prevista)
  limit 1;
  if found then
    raise exception 'a aeronave % já está em outra viagem nesse horário', v_conflito.matricula using errcode = '23P01', hint = 'aeronave';
  end if;
  return null;
end;
$$;
create constraint trigger pernas_em_ordem_e_sem_sobrepor after insert or update or delete on gestao.pernas
  deferrable initially deferred for each row execute function gestao.conferir_pernas();
create constraint trigger viagens_sem_sobrepor after update of aeronave_id, situacao on gestao.viagens
  deferrable initially deferred for each row execute function gestao.conferir_pernas();

-- A tripulação de uma viagem. fora_da_regra: o motivo, quando alguém confirmou um piloto contra uma regra da escala (o
-- operador decide, o app avisa)
create table gestao.tripulantes (
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  viagem_id uuid not null,
  piloto_id uuid not null,
  funcao text not null check (funcao in ('comandante', 'copiloto')),
  escalado_por uuid default auth.uid(),
  escalado_em timestamptz not null default now(),
  fora_da_regra text check (char_length(fora_da_regra) between 1 and 300),
  primary key (viagem_id, piloto_id),
  foreign key (organizacao_id, viagem_id) references gestao.viagens (organizacao_id, id) on delete cascade,
  foreign key (organizacao_id, piloto_id) references gestao.pilotos (organizacao_id, id) on delete cascade
);
comment on table gestao.tripulantes is 'A tripulação de cada viagem (um comandante por viagem). fora_da_regra: o motivo de uma escala confirmada contra uma regra. Gravação por gestao.escalar_tripulante.';
create unique index tripulantes_um_comandante on gestao.tripulantes (viagem_id) where funcao = 'comandante';

-- Períodos em que a aeronave não voa por outro motivo que uma ordem de serviço (a ordem de serviço já bloqueia os dias
-- dela: o período fica numa tabela só)
create table gestao.indisponibilidades_da_aeronave (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  aeronave_id uuid not null,
  de timestamptz not null,
  ate timestamptz not null,
  motivo text not null check (char_length(motivo) between 1 and 200),
  unique (organizacao_id, id),
  foreign key (organizacao_id, aeronave_id) references gestao.aeronaves (organizacao_id, id) on delete cascade,
  check (ate > de)
);
comment on table gestao.indisponibilidades_da_aeronave is 'Períodos em que a aeronave não voa (fora das ordens de serviço, que bloqueiam os próprios dias).';

create trigger viagens_atualizadas before update on gestao.viagens for each row execute function gestao.marcar_atualizacao();
create trigger pernas_atualizadas before update on gestao.pernas for each row execute function gestao.marcar_atualizacao();

-- A viagem é de uma aeronave que quem chama vê
create function gestao.ve_a_viagem(p_organizacao uuid, p_viagem uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select exists (select 1 from gestao.viagens v where v.id = p_viagem and v.organizacao_id = p_organizacao
    and gestao.ve_a_aeronave(p_organizacao, v.aeronave_id))
$$;

-- Os pilotos que o proprietário que chama vê: os das viagens das aeronaves dele (o nome, não os dados pessoais)
create function gestao.pilotos_do_proprietario(p_organizacao uuid)
  returns setof uuid
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select distinct t.piloto_id from gestao.tripulantes t join gestao.viagens v on v.id = t.viagem_id
  where t.organizacao_id = p_organizacao and v.aeronave_id in (select gestao.aeronaves_do_proprietario(p_organizacao))
$$;

do $$
declare
  r record;
begin
  for r in select * from (values
    ('viagens', 'gestao.ve_a_aeronave(organizacao_id, aeronave_id)', 'gestao.grava_a_operacao(organizacao_id)'),
    ('pernas', 'gestao.ve_a_viagem(organizacao_id, viagem_id)', 'gestao.grava_a_operacao(organizacao_id)'),
    ('indisponibilidades_da_aeronave', 'gestao.ve_a_aeronave(organizacao_id, aeronave_id)', 'gestao.grava_a_operacao(organizacao_id)'),
    -- A tripulação: leitura pela regra; a gravação só pelas funções abaixo
    ('tripulantes', 'gestao.ve_a_viagem(organizacao_id, viagem_id)', null)
  ) as t (tabela, leitura, escrita) loop
    execute format('alter table gestao.%I enable row level security', r.tabela);
    execute format('revoke all on gestao.%I from public, anon, authenticated', r.tabela);
    execute format('create policy "leitura" on gestao.%I for select to authenticated using (%s)', r.tabela, r.leitura);
    if r.escrita is null then
      execute format('grant select on gestao.%I to authenticated', r.tabela);
    else
      execute format('grant select, insert, update, delete on gestao.%I to authenticated', r.tabela);
      execute format('create policy "inclusão" on gestao.%I for insert to authenticated with check (%s)', r.tabela, r.escrita);
      execute format('create policy "alteração" on gestao.%I for update to authenticated using (%s) with check (%s)', r.tabela, r.escrita, r.escrita);
      execute format('create policy "exclusão" on gestao.%I for delete to authenticated using (%s)', r.tabela, r.escrita);
    end if;
  end loop;
end;
$$;

-- O proprietário vê o nome dos pilotos das viagens das aeronaves dele
create policy "o proprietário lê os pilotos das viagens dele" on gestao.pilotos
  for select to authenticated using (id in (select gestao.pilotos_do_proprietario(organizacao_id)));

-- Escalar um piloto numa viagem (ou mudar a função dele nela): o administrador e o operador da organização da viagem.
-- fora_da_regra: o motivo, quando a escala vai contra uma regra (a tela pediu a confirmação). Quem e quando ficam na linha
create function gestao.escalar_tripulante(p_viagem uuid, p_piloto uuid, p_funcao text, p_fora_da_regra text default null)
  returns void
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_organizacao uuid;
begin
  select organizacao_id into v_organizacao from gestao.viagens where id = p_viagem;
  if v_organizacao is null or not gestao.grava_a_operacao(v_organizacao) then
    raise exception 'só o administrador e o operador da organização escalam a tripulação' using errcode = '42501';
  end if;
  insert into gestao.tripulantes (organizacao_id, viagem_id, piloto_id, funcao, escalado_por, escalado_em, fora_da_regra)
  values (v_organizacao, p_viagem, p_piloto, p_funcao, auth.uid(), now(), nullif(btrim(p_fora_da_regra), ''))
  on conflict (viagem_id, piloto_id) do update
    set funcao = excluded.funcao, escalado_por = excluded.escalado_por, escalado_em = excluded.escalado_em,
        fora_da_regra = excluded.fora_da_regra;
end;
$$;

create function gestao.remover_tripulante(p_viagem uuid, p_piloto uuid)
  returns void
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_organizacao uuid;
begin
  select organizacao_id into v_organizacao from gestao.viagens where id = p_viagem;
  if v_organizacao is null or not gestao.grava_a_operacao(v_organizacao) then
    raise exception 'só o administrador e o operador da organização escalam a tripulação' using errcode = '42501';
  end if;
  delete from gestao.tripulantes where viagem_id = p_viagem and piloto_id = p_piloto;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['ve_a_viagem(uuid, uuid)', 'pilotos_do_proprietario(uuid)',
    'escalar_tripulante(uuid, uuid, text, text)', 'remover_tripulante(uuid, uuid)'] loop
    execute format('revoke execute on function gestao.%s from public, anon', f);
    execute format('grant execute on function gestao.%s to authenticated', f);
  end loop;
end;
$$;
revoke execute on function gestao.conferir_pernas() from public, anon, authenticated;
