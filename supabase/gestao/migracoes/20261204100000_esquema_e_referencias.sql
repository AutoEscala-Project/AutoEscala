-- Gestão de aeronaves (o perfil "gestão" do AutoEscala, docs/GESTAO-BANCO.md): o esquema gestao, fora do public da escala
-- da escola. Estas migrações ficam em supabase/gestao/migracoes, e não em supabase/migrations, para que o
-- `supabase db push` da produção (que aplica tudo o que está em supabase/migrations) nunca as leve ao banco do ACPM. Quem
-- as aplica é scripts/aplicar-gestao.mjs, só na prévia (ou num projeto que não seja o da produção, com --ref), cada
-- arquivo numa transação, anotado em gestao.migracoes_aplicadas.
-- Esta primeira: o esquema, o registro das migrações e os dados de referência, comuns a todas as organizações (lidos por
-- quem entrou; mudam só por migração). As listas que crescem são tabelas com um código estável como chave (o mesmo em
-- todo projeto); os estados fixos são check.

create schema gestao;
comment on schema gestao is 'Gestão de aeronaves: organizações, frota, pilotos, viagens, fornecedores e finanças. Acesso por RLS, organização a organização.';
revoke all on schema gestao from public, anon;
grant usage on schema gestao to authenticated;
-- O service_role (os scripts com a chave de serviço, que passam por cima do RLS) alcança tudo, como no esquema public
grant usage on schema gestao to service_role;
alter default privileges in schema gestao grant all on tables to service_role;
alter default privileges in schema gestao grant all on sequences to service_role;
alter default privileges in schema gestao grant execute on functions to service_role;

-- As migrações aplicadas por scripts/aplicar-gestao.mjs: um arquivo que mudou depois de aplicado é recusado
create table gestao.migracoes_aplicadas (
  versao text primary key check (versao ~ '^[0-9]{14}$'),
  nome text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  aplicada_em timestamptz not null default now()
);
comment on table gestao.migracoes_aplicadas is 'As migrações de supabase/gestao/migracoes já aplicadas (scripts/aplicar-gestao.mjs). Ninguém pela API.';
alter table gestao.migracoes_aplicadas enable row level security;

-- O dia de hoje em São Paulo (o current_date do servidor é o de UTC: à noite, já seria amanhã)
create function gestao.hoje()
  returns date
  language sql
  stable
  set search_path = ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

-- Referências --------------------------------------------------------------------------------------------------------

-- O modelo da aeronave. A propulsão é a categoria do limite de horas da Lei 13.475/2017, art. 33 (I jato, II turbo-hélice,
-- III convencional, IV helicóptero)
create table gestao.modelos_de_aeronave (
  codigo text primary key check (codigo ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  fabricante text not null check (char_length(fabricante) between 1 and 60),
  modelo text not null check (char_length(modelo) between 1 and 60),
  designador_icao text not null check (designador_icao ~ '^[A-Z][A-Z0-9]{1,3}$'),
  propulsao text not null check (propulsao in ('jato', 'turbo_helice', 'convencional', 'helicoptero')),
  unique (fabricante, modelo)
);
comment on table gestao.modelos_de_aeronave is 'Modelos de aeronave. propulsao: a categoria do art. 33 da Lei 13.475/2017.';

create table gestao.aerodromos (
  icao text primary key check (icao ~ '^[A-Z]{4}$'),
  nome text not null check (char_length(nome) between 1 and 80),
  municipio text not null check (char_length(municipio) between 1 and 60),
  uf text not null check (uf ~ '^[A-Z]{2}$'),
  latitude numeric(8, 5) not null check (latitude between -90 and 90),
  longitude numeric(8, 5) not null check (longitude between -180 and 180)
);
comment on table gestao.aerodromos is 'Aeródromos pelo indicador ICAO, com a posição (a distância entre dois sai dela).';

create table gestao.habilitacoes (
  codigo text primary key check (codigo ~ '^[a-z0-9][a-z0-9_]{1,39}$'),
  nome text not null unique check (char_length(nome) between 1 and 60),
  tipo text not null check (tipo in ('tipo', 'classe', 'ifr', 'outra'))
);
comment on table gestao.habilitacoes is 'Habilitações de piloto: de tipo, de classe, IFR e outras.';

create table gestao.habilitacoes_exigidas_por_modelo (
  modelo text not null references gestao.modelos_de_aeronave (codigo),
  habilitacao text not null references gestao.habilitacoes (codigo),
  primary key (modelo, habilitacao)
);
comment on table gestao.habilitacoes_exigidas_por_modelo is 'As habilitações que o modelo exige do piloto (ilustrativas até a conferência do Gabriel).';

create table gestao.tipos_de_documento (
  codigo text primary key check (codigo ~ '^[a-z0-9][a-z0-9_]{1,39}$'),
  nome text not null check (char_length(nome) between 1 and 60),
  aplica_a text not null check (aplica_a in ('aeronave', 'piloto')),
  unique (codigo, aplica_a)
);
comment on table gestao.tipos_de_documento is 'Tipos de documento, da aeronave ou do piloto (a chave com aplica_a impede o de um no outro).';

create table gestao.categorias_de_custo (
  codigo text primary key check (codigo ~ '^[a-z0-9][a-z0-9_]{1,39}$'),
  nome text not null unique check (char_length(nome) between 1 and 40),
  ordem smallint not null unique
);
comment on table gestao.categorias_de_custo is 'Categorias dos custos de uma aeronave (orçamento e lançamentos).';

create table gestao.servicos (
  codigo text primary key check (codigo ~ '^[a-z0-9][a-z0-9_]{1,39}$'),
  nome text not null unique check (char_length(nome) between 1 and 60)
);
comment on table gestao.servicos is 'Serviços que um fornecedor presta.';

insert into gestao.modelos_de_aeronave (codigo, fabricante, modelo, designador_icao, propulsao) values
  ('phenom-100ev', 'Embraer', 'Phenom 100EV', 'E50P', 'jato'),
  ('phenom-300e', 'Embraer', 'Phenom 300E', 'E55P', 'jato'),
  ('citation-cj3-plus', 'Cessna', 'Citation CJ3+', 'C25B', 'jato'),
  ('king-air-c90gtx', 'Beechcraft', 'King Air C90GTx', 'BE9L', 'turbo_helice'),
  ('king-air-250', 'Beechcraft', 'King Air 250', 'BE20', 'turbo_helice'),
  ('pc-12-ngx', 'Pilatus', 'PC-12 NGX', 'PC12', 'turbo_helice'),
  ('caravan-208b', 'Cessna', 'Grand Caravan EX', 'C208', 'turbo_helice'),
  ('baron-g58', 'Beechcraft', 'Baron G58', 'BE58', 'convencional'),
  ('seneca-v', 'Piper', 'Seneca V', 'PA34', 'convencional');

insert into gestao.aerodromos (icao, nome, municipio, uf, latitude, longitude) values
  ('SBVT', 'Eurico de Aguiar Salles', 'Vitória', 'ES', -20.25806, -40.28639),
  ('SBGR', 'Guarulhos', 'Guarulhos', 'SP', -23.43556, -46.47306),
  ('SBSP', 'Congonhas', 'São Paulo', 'SP', -23.62611, -46.65639),
  ('SBMT', 'Campo de Marte', 'São Paulo', 'SP', -23.50917, -46.63778),
  ('SBRJ', 'Santos Dumont', 'Rio de Janeiro', 'RJ', -22.91028, -43.16306),
  ('SBJR', 'Jacarepaguá', 'Rio de Janeiro', 'RJ', -22.98750, -43.37000),
  ('SBCF', 'Confins', 'Confins', 'MG', -19.62444, -43.97194),
  ('SBBH', 'Pampulha', 'Belo Horizonte', 'MG', -19.85194, -43.95056),
  ('SBBR', 'Brasília', 'Brasília', 'DF', -15.87111, -47.91861),
  ('SBSV', 'Salvador', 'Salvador', 'BA', -12.91083, -38.33111),
  ('SBPS', 'Porto Seguro', 'Porto Seguro', 'BA', -16.43861, -39.08083),
  ('SBFL', 'Florianópolis', 'Florianópolis', 'SC', -27.67028, -48.55250),
  ('SBKP', 'Viracopos', 'Campinas', 'SP', -23.00694, -47.13444),
  ('SBGO', 'Goiânia', 'Goiânia', 'GO', -16.63194, -49.22111),
  ('SBCB', 'Cabo Frio', 'Cabo Frio', 'RJ', -22.92167, -42.07417),
  ('SBME', 'Macaé', 'Macaé', 'RJ', -22.34306, -41.76583),
  ('SNLN', 'Linhares', 'Linhares', 'ES', -19.35528, -40.07000),
  ('SBRP', 'Ribeirão Preto', 'Ribeirão Preto', 'SP', -21.13417, -47.77417),
  ('SBUL', 'Uberlândia', 'Uberlândia', 'MG', -18.88361, -48.22528);

insert into gestao.habilitacoes (codigo, nome, tipo) values
  ('tipo_e50p', 'Tipo Phenom 100', 'tipo'),
  ('tipo_e55p', 'Tipo Phenom 300', 'tipo'),
  ('tipo_c25b', 'Tipo Citation CJ3', 'tipo'),
  ('tipo_be20', 'Tipo King Air (BE20/BE9L)', 'tipo'),
  ('tipo_pc12', 'Tipo PC-12', 'tipo'),
  ('mlte', 'Multimotor terrestre (MLTE)', 'classe'),
  ('mnte', 'Monomotor terrestre (MNTE)', 'classe'),
  ('ifr', 'Voo por instrumentos (IFR)', 'ifr');

insert into gestao.habilitacoes_exigidas_por_modelo (modelo, habilitacao) values
  ('phenom-100ev', 'tipo_e50p'), ('phenom-100ev', 'ifr'),
  ('phenom-300e', 'tipo_e55p'), ('phenom-300e', 'ifr'),
  ('citation-cj3-plus', 'tipo_c25b'), ('citation-cj3-plus', 'ifr'),
  ('king-air-c90gtx', 'tipo_be20'), ('king-air-c90gtx', 'mlte'), ('king-air-c90gtx', 'ifr'),
  ('king-air-250', 'tipo_be20'), ('king-air-250', 'mlte'), ('king-air-250', 'ifr'),
  ('pc-12-ngx', 'tipo_pc12'), ('pc-12-ngx', 'ifr'),
  ('caravan-208b', 'mnte'), ('caravan-208b', 'ifr'),
  ('baron-g58', 'mlte'), ('baron-g58', 'ifr'),
  ('seneca-v', 'mlte'), ('seneca-v', 'ifr');

insert into gestao.tipos_de_documento (codigo, nome, aplica_a) values
  ('ca', 'Certificado de Aeronavegabilidade (CA)', 'aeronave'),
  ('cva', 'Certificado de Verificação de Aeronavegabilidade (CVA)', 'aeronave'),
  ('seguro_reta', 'Seguro RETA', 'aeronave'),
  ('licenca_de_estacao', 'Licença de estação', 'aeronave'),
  ('cma', 'Certificado Médico Aeronáutico (CMA)', 'piloto'),
  ('licenca', 'Licença de piloto', 'piloto'),
  ('passaporte', 'Passaporte', 'piloto');

insert into gestao.categorias_de_custo (codigo, nome, ordem) values
  ('combustivel', 'Combustível', 1), ('hangaragem', 'Hangaragem', 2), ('manutencao', 'Manutenção', 3),
  ('tripulacao', 'Tripulação', 4), ('seguro', 'Seguro', 5), ('tarifas', 'Tarifas', 6), ('comissaria', 'Comissaria', 7),
  ('gestao', 'Gestão', 8);

insert into gestao.servicos (codigo, nome) values
  ('manutencao', 'Manutenção (RBAC 145)'), ('fbo', 'FBO e atendimento em solo'), ('hangaragem', 'Hangaragem'),
  ('combustivel', 'Combustível'), ('seguro', 'Seguro aeronáutico'), ('comissaria', 'Comissaria de bordo');

-- Referências: lidas por quem entrou, nunca alteradas pela API
do $$
declare
  t text;
begin
  foreach t in array array['modelos_de_aeronave', 'aerodromos', 'habilitacoes', 'habilitacoes_exigidas_por_modelo',
    'tipos_de_documento', 'categorias_de_custo', 'servicos'] loop
    execute format('alter table gestao.%I enable row level security', t);
    execute format('revoke all on gestao.%I from public, anon, authenticated', t);
    execute format('grant select on gestao.%I to authenticated', t);
    execute format('create policy "quem entrou lê" on gestao.%I for select to authenticated using (true)', t);
  end loop;
end;
$$;
revoke all on gestao.migracoes_aplicadas from public, anon, authenticated;
revoke execute on function gestao.hoje() from public, anon;
grant execute on function gestao.hoje() to authenticated;
