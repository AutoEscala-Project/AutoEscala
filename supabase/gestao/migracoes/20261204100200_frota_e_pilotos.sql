-- Gestão de aeronaves: a frota (aeronaves, cotas dos proprietários, a consulta ao RAB), os pilotos (habilitações,
-- ausências) e os documentos. Cada fato uma vez: o "vence em" de um documento, as horas de um piloto no mês e a parte de
-- cada proprietário num custo são calculados, nunca gravados. Do RAB (a rab-api) e da CIV (a civ-api) ficam só os campos
-- que o app usa, com a fonte e a hora da consulta (LGPD: o mínimo).

-- atualizado_em de quem grava
create function gestao.marcar_atualizacao()
  returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create table gestao.aeronaves (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  matricula text not null check (matricula ~ '^P[PRSTU]-[A-Z]{3}$'),
  modelo text not null references gestao.modelos_de_aeronave (codigo),
  -- Informados pelo operador (a rab-api não devolve o ano nem a tripulação mínima)
  ano_de_fabricacao smallint check (ano_de_fabricacao between 1940 and 2100),
  tripulacao_minima smallint not null check (tripulacao_minima in (1, 2)),
  base text not null references gestao.aerodromos (icao),
  ativa boolean not null default true,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (organizacao_id, id),
  unique (organizacao_id, matricula)
);
comment on table gestao.aeronaves is 'Aeronaves geridas pela organização. A matrícula com o hífen (PR-ABC). Ano e tripulação mínima: informados pelo operador.';

-- A parte de cada proprietário numa aeronave, com vigência (vale_ate vazio: em vigor). Em cada data, as cotas em vigor de
-- uma aeronave somam 100 (o gatilho no fim da transação)
create table gestao.cotas (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  aeronave_id uuid not null,
  proprietario_id uuid not null,
  percentual numeric(5, 2) not null check (percentual > 0 and percentual <= 100),
  vale_de date not null,
  vale_ate date,
  criado_em timestamptz not null default now(),
  unique (organizacao_id, id),
  foreign key (organizacao_id, aeronave_id) references gestao.aeronaves (organizacao_id, id) on delete cascade,
  foreign key (organizacao_id, proprietario_id) references gestao.proprietarios (organizacao_id, id) on delete cascade,
  check (vale_ate is null or vale_ate >= vale_de)
);
comment on table gestao.cotas is 'A parte (percentual) de cada proprietário numa aeronave, com vigência. Em cada data, as cotas em vigor de uma aeronave somam 100.';

-- As cotas da aeronave somam 100 em toda data em que alguma vale: confere em cada começo de vigência e no dia seguinte a
-- cada fim (as somas só mudam nessas datas). Security definer: a conferência vê todas as cotas, não só as que quem grava lê
create function gestao.conferir_cotas()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_aeronave uuid := coalesce(new.aeronave_id, old.aeronave_id);
  v_data date;
  v_soma numeric;
begin
  for v_data in
    select c.vale_de from gestao.cotas c where c.aeronave_id = v_aeronave
    union select c.vale_ate + 1 from gestao.cotas c where c.aeronave_id = v_aeronave and c.vale_ate is not null
  loop
    select sum(c.percentual) into v_soma from gestao.cotas c
    where c.aeronave_id = v_aeronave and c.vale_de <= v_data and (c.vale_ate is null or c.vale_ate >= v_data);
    if v_soma is not null and v_soma <> 100 then
      raise exception 'as cotas da aeronave somam % em % (devem somar 100)', v_soma, v_data using errcode = '23514', hint = 'percentual';
    end if;
  end loop;
  return null;
end;
$$;
create constraint trigger cotas_somam_100 after insert or update or delete on gestao.cotas
  deferrable initially deferred for each row execute function gestao.conferir_cotas();

-- O que a rab-api devolveu na última consulta da aeronave (só os campos que o app usa). A situação fica só no código (a
-- letra e os dígitos do RAB): a descrição, o "normal" e os motivos saem dele, no app (a mesma tabela da rab-api). As
-- validades do CA e do CVA ficam em documentos_da_aeronave, com a fonte 'rab'
create table gestao.consultas_rab (
  aeronave_id uuid not null primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  fabricante text,
  modelo text,
  numero_de_serie text,
  tipo_icao text,
  situacao_codigo text not null check (situacao_codigo ~ '^[A-Z][0-9]*$'),
  ca_tipo text,
  configurada_para text,
  tipo_operador text,
  dados_abertos_de date not null,
  consultado_em timestamptz not null,
  foreign key (organizacao_id, aeronave_id) references gestao.aeronaves (organizacao_id, id) on delete cascade
);
comment on table gestao.consultas_rab is 'A última consulta ao RAB (rab-api) de cada aeronave: só os campos que o app usa, com a data dos dados abertos e a hora da consulta.';

create table gestao.pilotos (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  nome_curto text not null check (char_length(nome_curto) between 1 and 30),
  base text not null references gestao.aerodromos (icao),
  ativo boolean not null default true,
  usuario uuid references auth.users (id) on delete set null,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (organizacao_id, id),
  unique (organizacao_id, nome_curto)
);
comment on table gestao.pilotos is 'Pilotos da organização. Os dados pessoais ficam em dados_pessoais_dos_pilotos (só o administrador lê).';

-- Dados pessoais, fora do cadastro (como public.dados_pessoais): só o administrador lê e grava
create table gestao.dados_pessoais_dos_pilotos (
  piloto_id uuid not null primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  canac text check (canac ~ '^[0-9]{6}$'),
  cpf text check (cpf ~ '^[0-9]{11}$'),
  celular text check (celular ~ '^[1-9]{2}9[0-9]{8}$'),
  email text check (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  atualizado_em timestamptz not null default now(),
  foreign key (organizacao_id, piloto_id) references gestao.pilotos (organizacao_id, id) on delete cascade,
  unique (organizacao_id, canac),
  unique (organizacao_id, cpf)
);
comment on table gestao.dados_pessoais_dos_pilotos is 'CANAC, CPF e contatos dos pilotos. Só o administrador lê e grava.';

create table gestao.dados_pessoais_dos_proprietarios (
  proprietario_id uuid not null primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  cpf_ou_cnpj text check (cpf_ou_cnpj ~ '^([0-9]{11}|[0-9]{14})$'),
  celular text check (celular ~ '^[1-9]{2}9[0-9]{8}$'),
  email text check (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  atualizado_em timestamptz not null default now(),
  foreign key (organizacao_id, proprietario_id) references gestao.proprietarios (organizacao_id, id) on delete cascade
);
comment on table gestao.dados_pessoais_dos_proprietarios is 'CPF ou CNPJ e contatos dos proprietários. Só o administrador lê e grava.';

-- A fonte de um dado: a consulta à ANAC (rab ou civ, com a hora dela) ou o que o operador informou
create table gestao.habilitacoes_do_piloto (
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  piloto_id uuid not null,
  habilitacao text not null references gestao.habilitacoes (codigo),
  validade date,
  fonte text not null check (fonte in ('civ', 'operador')),
  consultado_em timestamptz,
  primary key (piloto_id, habilitacao),
  foreign key (organizacao_id, piloto_id) references gestao.pilotos (organizacao_id, id) on delete cascade,
  check ((fonte = 'civ') = (consultado_em is not null))
);
comment on table gestao.habilitacoes_do_piloto is 'As habilitações de cada piloto, com a validade e a fonte (civ: a consulta à CIV; operador: informada).';

-- Além das do modelo: as que a organização (ou o seguro) exige naquela aeronave
create table gestao.habilitacoes_exigidas_da_aeronave (
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  aeronave_id uuid not null,
  habilitacao text not null references gestao.habilitacoes (codigo),
  motivo text check (char_length(motivo) <= 120),
  primary key (aeronave_id, habilitacao),
  foreign key (organizacao_id, aeronave_id) references gestao.aeronaves (organizacao_id, id) on delete cascade
);
comment on table gestao.habilitacoes_exigidas_da_aeronave is 'Habilitações exigidas numa aeronave além das do modelo (a do seguro, por exemplo).';

create table gestao.ausencias_do_piloto (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  piloto_id uuid not null,
  de date not null,
  ate date not null,
  motivo text not null check (motivo in ('folga', 'ferias', 'afastamento', 'indisponivel')),
  unique (organizacao_id, id),
  foreign key (organizacao_id, piloto_id) references gestao.pilotos (organizacao_id, id) on delete cascade,
  check (ate >= de)
);
comment on table gestao.ausencias_do_piloto is 'Folgas, férias, afastamentos e indisponibilidades dos pilotos, por dia (de e até inclusos).';

-- Duas tabelas de documentos (a da aeronave e a do piloto), não uma polimórfica. O tipo leva o aplica_a na chave: um
-- documento de piloto nunca vai para uma aeronave
create table gestao.documentos_da_aeronave (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  aeronave_id uuid not null,
  tipo text not null,
  aplica_a text not null generated always as ('aeronave') stored,
  numero text check (char_length(numero) <= 40),
  emissao date,
  validade date,
  fonte text not null check (fonte in ('rab', 'operador')),
  consultado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (organizacao_id, id),
  unique (aeronave_id, tipo),
  foreign key (organizacao_id, aeronave_id) references gestao.aeronaves (organizacao_id, id) on delete cascade,
  foreign key (tipo, aplica_a) references gestao.tipos_de_documento (codigo, aplica_a),
  check ((fonte = 'rab') = (consultado_em is not null)),
  check (validade is null or emissao is null or validade >= emissao)
);
comment on table gestao.documentos_da_aeronave is 'Documentos da aeronave (CA, CVA, seguro, licença de estação), com a validade e a fonte (rab: a consulta ao RAB).';

create table gestao.documentos_do_piloto (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  piloto_id uuid not null,
  tipo text not null,
  aplica_a text not null generated always as ('piloto') stored,
  numero text check (char_length(numero) <= 40),
  -- A classe do CMA (1ª ou 2ª), só nele
  classe smallint check (classe in (1, 2, 4)),
  emissao date,
  validade date,
  fonte text not null check (fonte in ('civ', 'operador')),
  consultado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (organizacao_id, id),
  unique (piloto_id, tipo),
  foreign key (organizacao_id, piloto_id) references gestao.pilotos (organizacao_id, id) on delete cascade,
  foreign key (tipo, aplica_a) references gestao.tipos_de_documento (codigo, aplica_a),
  check ((fonte = 'civ') = (consultado_em is not null)),
  check ((tipo = 'cma') = (classe is not null)),
  check (validade is null or emissao is null or validade >= emissao)
);
comment on table gestao.documentos_do_piloto is 'Documentos do piloto (CMA com a classe, licença, passaporte), com a validade e a fonte (civ: a consulta à CIV).';

create trigger aeronaves_atualizadas before update on gestao.aeronaves for each row execute function gestao.marcar_atualizacao();
create trigger pilotos_atualizados before update on gestao.pilotos for each row execute function gestao.marcar_atualizacao();
create trigger documentos_da_aeronave_atualizados before update on gestao.documentos_da_aeronave for each row execute function gestao.marcar_atualizacao();
create trigger documentos_do_piloto_atualizados before update on gestao.documentos_do_piloto for each row execute function gestao.marcar_atualizacao();
create trigger dados_dos_pilotos_atualizados before update on gestao.dados_pessoais_dos_pilotos for each row execute function gestao.marcar_atualizacao();
create trigger dados_dos_proprietarios_atualizados before update on gestao.dados_pessoais_dos_proprietarios for each row execute function gestao.marcar_atualizacao();

-- As aeronaves em que o proprietário que chama tem cota hoje (em São Paulo)
create function gestao.aeronaves_do_proprietario(p_organizacao uuid)
  returns setof uuid
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select c.aeronave_id from gestao.cotas c
  where c.organizacao_id = p_organizacao and c.proprietario_id = gestao.proprietario_em(p_organizacao)
    and c.vale_de <= gestao.hoje() and (c.vale_ate is null or c.vale_ate >= gestao.hoje())
$$;

-- Quem chama vê a aeronave: a operação da organização, ou o proprietário com cota nela hoje
create function gestao.ve_a_aeronave(p_organizacao uuid, p_aeronave uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select gestao.le_a_operacao(p_organizacao) or p_aeronave in (select gestao.aeronaves_do_proprietario(p_organizacao))
$$;

-- As regras de acesso. leitura: 'operacao' (administrador, operador e gestor), 'aeronave' (a operação ou o proprietário da
-- aeronave), 'cota' (a operação ou o próprio proprietário), 'administrador'. escrita: 'operacao' (administrador e
-- operador) ou 'administrador'
do $$
declare
  r record;
  leitura text;
  escrita text;
begin
  for r in select * from (values
    ('aeronaves', 'a_propria_aeronave', 'operacao'),
    ('cotas', 'cota', 'administrador'),
    ('consultas_rab', 'aeronave', 'operacao'),
    ('pilotos', 'operacao', 'operacao'),
    ('dados_pessoais_dos_pilotos', 'administrador', 'administrador'),
    ('dados_pessoais_dos_proprietarios', 'administrador', 'administrador'),
    ('habilitacoes_do_piloto', 'operacao', 'operacao'),
    ('habilitacoes_exigidas_da_aeronave', 'operacao', 'operacao'),
    ('ausencias_do_piloto', 'operacao', 'operacao'),
    ('documentos_da_aeronave', 'aeronave', 'operacao'),
    ('documentos_do_piloto', 'operacao', 'operacao')
  ) as t (tabela, leitura, escrita) loop
    leitura := case r.leitura
      when 'operacao' then 'gestao.le_a_operacao(organizacao_id)'
      when 'administrador' then 'gestao.administra(organizacao_id)'
      when 'aeronave' then 'gestao.ve_a_aeronave(organizacao_id, aeronave_id)'
      when 'a_propria_aeronave' then 'gestao.ve_a_aeronave(organizacao_id, id)'
      when 'cota' then 'gestao.le_a_operacao(organizacao_id) or proprietario_id = gestao.proprietario_em(organizacao_id)'
    end;
    escrita := case r.escrita
      when 'operacao' then 'gestao.grava_a_operacao(organizacao_id)'
      when 'administrador' then 'gestao.administra(organizacao_id)'
    end;
    execute format('alter table gestao.%I enable row level security', r.tabela);
    execute format('revoke all on gestao.%I from public, anon, authenticated', r.tabela);
    execute format('grant select, insert, update, delete on gestao.%I to authenticated', r.tabela);
    execute format('create policy "leitura" on gestao.%I for select to authenticated using (%s)', r.tabela, leitura);
    execute format('create policy "inclusão" on gestao.%I for insert to authenticated with check (%s)', r.tabela, escrita);
    execute format('create policy "alteração" on gestao.%I for update to authenticated using (%s) with check (%s)', r.tabela, escrita, escrita);
    execute format('create policy "exclusão" on gestao.%I for delete to authenticated using (%s)', r.tabela, escrita);
  end loop;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['aeronaves_do_proprietario(uuid)', 've_a_aeronave(uuid, uuid)'] loop
    execute format('revoke execute on function gestao.%s from public, anon', f);
    execute format('grant execute on function gestao.%s to authenticated', f);
  end loop;
end;
$$;
revoke execute on function gestao.conferir_cotas() from public, anon, authenticated;
revoke execute on function gestao.marcar_atualizacao() from public, anon, authenticated;
