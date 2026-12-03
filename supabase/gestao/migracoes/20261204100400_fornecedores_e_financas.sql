-- Gestão de aeronaves: os fornecedores (serviços, certificações, ordens de serviço, cotações e avaliações), as próximas
-- inspeções (como o parceiro de manutenção informa: não é o controle de manutenção) e as finanças (orçamento e
-- lançamentos por aeronave, categoria e competência). A situação de um lançamento (pago, a pagar, vencido, a reembolsar
-- pelo proprietário) e a parte de cada proprietário saem dos fatos, no app, com o dia de hoje em São Paulo: nunca gravadas.

create table gestao.fornecedores (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  base text references gestao.aerodromos (icao),
  criado_em timestamptz not null default now(),
  unique (organizacao_id, id),
  unique (organizacao_id, nome)
);
comment on table gestao.fornecedores is 'Fornecedores da organização: oficinas, FBOs, hangares, seguradoras, comissarias.';

create table gestao.servicos_do_fornecedor (
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  fornecedor_id uuid not null,
  servico text not null references gestao.servicos (codigo),
  primary key (fornecedor_id, servico),
  foreign key (organizacao_id, fornecedor_id) references gestao.fornecedores (organizacao_id, id) on delete cascade
);
comment on table gestao.servicos_do_fornecedor is 'Os serviços que cada fornecedor presta.';

create table gestao.certificacoes_do_fornecedor (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  fornecedor_id uuid not null,
  tipo text not null check (tipo in ('rbac_145', 'outra')),
  descricao text check (char_length(descricao) <= 120),
  numero text not null check (char_length(numero) between 1 and 40),
  validade date,
  unique (organizacao_id, id),
  foreign key (organizacao_id, fornecedor_id) references gestao.fornecedores (organizacao_id, id) on delete cascade
);
comment on table gestao.certificacoes_do_fornecedor is 'Certificações do fornecedor (a organização de manutenção do RBAC 145, por exemplo), com o número e a validade.';

create table gestao.cotacoes (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  aeronave_id uuid,
  servico text not null references gestao.servicos (codigo),
  descricao text not null check (char_length(descricao) between 1 and 200),
  pedida_em date not null,
  unique (organizacao_id, id),
  foreign key (organizacao_id, aeronave_id) references gestao.aeronaves (organizacao_id, id) on delete cascade
);
comment on table gestao.cotacoes is 'Um serviço cotado com mais de um fornecedor (as propostas).';

create table gestao.propostas (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  cotacao_id uuid not null,
  fornecedor_id uuid not null,
  valor numeric(12, 2) not null check (valor > 0),
  prazo_dias smallint not null check (prazo_dias between 0 and 365),
  escolhida boolean not null default false,
  unique (organizacao_id, id),
  unique (cotacao_id, fornecedor_id),
  foreign key (organizacao_id, cotacao_id) references gestao.cotacoes (organizacao_id, id) on delete cascade,
  foreign key (organizacao_id, fornecedor_id) references gestao.fornecedores (organizacao_id, id) on delete cascade
);
comment on table gestao.propostas is 'As propostas de uma cotação (uma por fornecedor; uma escolhida, no máximo).';
create unique index propostas_uma_escolhida on gestao.propostas (cotacao_id) where escolhida;

-- A ordem de serviço bloqueia os dias dela na aeronave enquanto prevista ou aberta
create table gestao.ordens_de_servico (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  fornecedor_id uuid not null,
  aeronave_id uuid not null,
  proposta_id uuid,
  descricao text not null check (char_length(descricao) between 1 and 200),
  de date not null,
  ate date not null,
  situacao text not null check (situacao in ('prevista', 'aberta', 'concluida', 'cancelada')),
  valor_previsto numeric(12, 2) check (valor_previsto > 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (organizacao_id, id),
  foreign key (organizacao_id, fornecedor_id) references gestao.fornecedores (organizacao_id, id),
  foreign key (organizacao_id, aeronave_id) references gestao.aeronaves (organizacao_id, id) on delete cascade,
  foreign key (organizacao_id, proposta_id) references gestao.propostas (organizacao_id, id),
  check (ate >= de)
);
comment on table gestao.ordens_de_servico is 'Ordens de serviço de um fornecedor numa aeronave. Prevista ou aberta, bloqueia os dias de "de" a "até" (inclusos).';

create table gestao.avaliacoes (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  fornecedor_id uuid not null,
  ordem_de_servico_id uuid,
  prazo smallint not null check (prazo between 1 and 5),
  qualidade smallint not null check (qualidade between 1 and 5),
  comunicacao smallint not null check (comunicacao between 1 and 5),
  avaliada_em date not null,
  avaliada_por uuid default auth.uid(),
  unique (organizacao_id, id),
  foreign key (organizacao_id, fornecedor_id) references gestao.fornecedores (organizacao_id, id) on delete cascade,
  foreign key (organizacao_id, ordem_de_servico_id) references gestao.ordens_de_servico (organizacao_id, id) on delete set null (ordem_de_servico_id)
);
comment on table gestao.avaliacoes is 'Avaliações de um fornecedor (prazo, qualidade e comunicação, de 1 a 5), de uma ordem de serviço ou geral.';

-- A próxima inspeção, como o parceiro de manutenção informa (por data, por horas ou pelas duas). As horas que faltam
-- hoje saem das informadas menos as voadas desde a informação, no app
create table gestao.proximas_inspecoes (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  aeronave_id uuid not null,
  fornecedor_id uuid,
  descricao text not null check (char_length(descricao) between 1 and 120),
  data_limite date,
  horas_restantes numeric(6, 1) check (horas_restantes >= 0),
  informada_em date not null,
  unique (organizacao_id, id),
  foreign key (organizacao_id, aeronave_id) references gestao.aeronaves (organizacao_id, id) on delete cascade,
  foreign key (organizacao_id, fornecedor_id) references gestao.fornecedores (organizacao_id, id),
  check (data_limite is not null or horas_restantes is not null)
);
comment on table gestao.proximas_inspecoes is 'A próxima inspeção da aeronave como o parceiro de manutenção informou (data limite e/ou horas que faltavam na data da informação).';

create table gestao.orcamentos (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  aeronave_id uuid not null,
  categoria text not null references gestao.categorias_de_custo (codigo),
  competencia date not null check (extract(day from competencia) = 1),
  valor numeric(12, 2) not null check (valor >= 0),
  unique (organizacao_id, id),
  unique (aeronave_id, categoria, competencia),
  foreign key (organizacao_id, aeronave_id) references gestao.aeronaves (organizacao_id, id) on delete cascade
);
comment on table gestao.orcamentos is 'O orçamento de cada aeronave por categoria de custo e competência (o primeiro dia do mês).';

-- Um custo de uma aeronave. pago_em: quando foi pago ao fornecedor; pago_pelo_proprietario: o proprietário pagou direto
-- (nada a reembolsar); reembolsado_em: quando o proprietário reembolsou o que a organização pagou
create table gestao.lancamentos (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  aeronave_id uuid not null,
  categoria text not null references gestao.categorias_de_custo (codigo),
  competencia date not null check (extract(day from competencia) = 1),
  descricao text not null check (char_length(descricao) between 1 and 200),
  valor numeric(12, 2) not null check (valor > 0),
  vencimento date not null,
  pago_em date,
  pago_pelo_proprietario boolean not null default false,
  reembolsado_em date,
  fornecedor_id uuid,
  ordem_de_servico_id uuid,
  viagem_id uuid,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (organizacao_id, id),
  foreign key (organizacao_id, aeronave_id) references gestao.aeronaves (organizacao_id, id) on delete cascade,
  foreign key (organizacao_id, fornecedor_id) references gestao.fornecedores (organizacao_id, id),
  foreign key (organizacao_id, ordem_de_servico_id) references gestao.ordens_de_servico (organizacao_id, id),
  foreign key (organizacao_id, viagem_id) references gestao.viagens (organizacao_id, id),
  check (not (pago_pelo_proprietario and reembolsado_em is not null)),
  check (reembolsado_em is null or pago_em is not null)
);
comment on table gestao.lancamentos is 'Custos por aeronave, categoria e competência, com o vencimento e o pagamento. A situação e a parte de cada proprietário saem dos fatos, no app.';

create trigger ordens_de_servico_atualizadas before update on gestao.ordens_de_servico for each row execute function gestao.marcar_atualizacao();
create trigger lancamentos_atualizados before update on gestao.lancamentos for each row execute function gestao.marcar_atualizacao();

-- Os fornecedores que o proprietário que chama vê: os das ordens de serviço das aeronaves dele
create function gestao.fornecedores_do_proprietario(p_organizacao uuid)
  returns setof uuid
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select distinct o.fornecedor_id from gestao.ordens_de_servico o
  where o.organizacao_id = p_organizacao and o.aeronave_id in (select gestao.aeronaves_do_proprietario(p_organizacao))
$$;
revoke execute on function gestao.fornecedores_do_proprietario(uuid) from public, anon;
grant execute on function gestao.fornecedores_do_proprietario(uuid) to authenticated;

-- As regras de acesso: os fornecedores, a operação lê e o administrador grava; as ordens de serviço e as inspeções, também
-- o proprietário da aeronave lê; as finanças, o administrador e o gestor (e o proprietário, as das aeronaves dele) leem e
-- o administrador grava
do $$
declare
  r record;
begin
  for r in select * from (values
    ('fornecedores', 'gestao.le_a_operacao(organizacao_id) or id in (select gestao.fornecedores_do_proprietario(organizacao_id))'),
    ('servicos_do_fornecedor', 'gestao.le_a_operacao(organizacao_id)'),
    ('certificacoes_do_fornecedor', 'gestao.le_a_operacao(organizacao_id)'),
    ('cotacoes', 'gestao.le_a_operacao(organizacao_id)'),
    ('propostas', 'gestao.le_a_operacao(organizacao_id)'),
    ('avaliacoes', 'gestao.le_a_operacao(organizacao_id)'),
    ('ordens_de_servico', 'gestao.ve_a_aeronave(organizacao_id, aeronave_id)'),
    ('proximas_inspecoes', 'gestao.ve_a_aeronave(organizacao_id, aeronave_id)'),
    ('orcamentos', 'gestao.le_as_financas(organizacao_id) or aeronave_id in (select gestao.aeronaves_do_proprietario(organizacao_id))'),
    ('lancamentos', 'gestao.le_as_financas(organizacao_id) or aeronave_id in (select gestao.aeronaves_do_proprietario(organizacao_id))')
  ) as t (tabela, leitura) loop
    execute format('alter table gestao.%I enable row level security', r.tabela);
    execute format('revoke all on gestao.%I from public, anon, authenticated', r.tabela);
    execute format('grant select, insert, update, delete on gestao.%I to authenticated', r.tabela);
    execute format('create policy "leitura" on gestao.%I for select to authenticated using (%s)', r.tabela, r.leitura);
    execute format('create policy "inclusão" on gestao.%I for insert to authenticated with check (gestao.administra(organizacao_id))', r.tabela);
    execute format('create policy "alteração" on gestao.%I for update to authenticated using (gestao.administra(organizacao_id)) with check (gestao.administra(organizacao_id))', r.tabela);
    execute format('create policy "exclusão" on gestao.%I for delete to authenticated using (gestao.administra(organizacao_id))', r.tabela);
  end loop;
end;
$$;
