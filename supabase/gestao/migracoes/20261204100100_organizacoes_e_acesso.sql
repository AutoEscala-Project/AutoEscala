-- Gestão de aeronaves: as organizações (cada empresa de gestão é uma), os proprietários e quem entra em cada uma
-- (membros, com o papel). Toda tabela de uma organização tem organizacao_id e unique (organizacao_id, id), e as chaves
-- estrangeiras levam o organizacao_id: uma linha nunca aponta para a de outra organização.
-- Quem entra, e com que papel, sai das funções abaixo (security definer, como public.perfil_atual): as regras de acesso de
-- cada tabela (RLS) as chamam.
--   administrador  tudo, também os dados pessoais
--   operador       lê tudo menos os dados pessoais e as finanças; grava a operação, as pessoas, as aeronaves e os documentos
--   gestor         lê tudo menos os dados pessoais; não grava nada
--   proprietario   lê só as aeronaves de que tem cota hoje (e as viagens, os documentos, as ordens de serviço e as
--                  finanças delas); nunca os outros proprietários nem os dados pessoais dos pilotos

create table gestao.organizacoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 80),
  -- A organização da demonstração: os dados são fictícios, e o que viria do RAB e da CIV é resposta simulada (a tela diz)
  demonstracao boolean not null default false,
  criado_em timestamptz not null default now()
);
comment on table gestao.organizacoes is 'Empresas de gestão de aeronaves. demonstracao: dados fictícios (as respostas do RAB e da CIV são simuladas).';

create table gestao.proprietarios (
  id uuid not null default gen_random_uuid() primary key,
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  criado_em timestamptz not null default now(),
  unique (organizacao_id, id),
  unique (organizacao_id, nome)
);
comment on table gestao.proprietarios is 'Proprietários (pessoa ou empresa) das aeronaves de uma organização. Os dados pessoais ficam em dados_pessoais_dos_proprietarios.';

create table gestao.membros (
  organizacao_id uuid not null references gestao.organizacoes (id) on delete cascade,
  usuario uuid not null references auth.users (id) on delete cascade,
  papel text not null check (papel in ('administrador', 'operador', 'gestor', 'proprietario')),
  proprietario_id uuid,
  criado_em timestamptz not null default now(),
  primary key (organizacao_id, usuario),
  foreign key (organizacao_id, proprietario_id) references gestao.proprietarios (organizacao_id, id) on delete cascade,
  constraint membros_proprietario_do_papel check ((papel = 'proprietario') = (proprietario_id is not null))
);
comment on table gestao.membros is 'Quem entra em cada organização, com o papel. O proprietário aponta para o cadastro dele. Gravação só pelos scripts (por enquanto).';

-- O papel de quem chama na organização (null: não é membro)
create function gestao.papel_em(p_organizacao uuid)
  returns text
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select papel from gestao.membros where organizacao_id = p_organizacao and usuario = (select auth.uid())
$$;

-- Quem chama lê tudo da organização menos os dados pessoais e as finanças (administrador, operador e gestor)
create function gestao.le_a_operacao(p_organizacao uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select coalesce(gestao.papel_em(p_organizacao) in ('administrador', 'operador', 'gestor'), false)
$$;

-- Quem chama lê as finanças (administrador e gestor)
create function gestao.le_as_financas(p_organizacao uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select coalesce(gestao.papel_em(p_organizacao) in ('administrador', 'gestor'), false)
$$;

-- Quem chama grava a operação, as pessoas, as aeronaves e os documentos (administrador e operador)
create function gestao.grava_a_operacao(p_organizacao uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select coalesce(gestao.papel_em(p_organizacao) in ('administrador', 'operador'), false)
$$;

create function gestao.administra(p_organizacao uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select coalesce(gestao.papel_em(p_organizacao) = 'administrador', false)
$$;

-- O cadastro de proprietário de quem chama na organização (null: não é proprietário nela)
create function gestao.proprietario_em(p_organizacao uuid)
  returns uuid
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select proprietario_id from gestao.membros
  where organizacao_id = p_organizacao and usuario = (select auth.uid()) and papel = 'proprietario'
$$;

alter table gestao.organizacoes enable row level security;
alter table gestao.proprietarios enable row level security;
alter table gestao.membros enable row level security;
revoke all on gestao.organizacoes, gestao.proprietarios, gestao.membros from public, anon, authenticated;
grant select on gestao.organizacoes, gestao.membros to authenticated;
grant select, insert, update, delete on gestao.proprietarios to authenticated;

create policy "membros leem a organização" on gestao.organizacoes
  for select to authenticated using (gestao.papel_em(id) is not null);
-- Cada conta vê as próprias entradas (as organizações em que entra); o administrador vê as da organização dele
create policy "cada conta lê as próprias entradas; o administrador, as da organização" on gestao.membros
  for select to authenticated using (usuario = (select auth.uid()) or gestao.administra(organizacao_id));
create policy "a operação lê os proprietários; o proprietário, só o próprio" on gestao.proprietarios
  for select to authenticated using (gestao.le_a_operacao(organizacao_id) or id = gestao.proprietario_em(organizacao_id));
create policy "a operação grava os proprietários" on gestao.proprietarios
  for all to authenticated using (gestao.grava_a_operacao(organizacao_id)) with check (gestao.grava_a_operacao(organizacao_id));

do $$
declare
  f text;
begin
  foreach f in array array['papel_em(uuid)', 'le_a_operacao(uuid)', 'le_as_financas(uuid)', 'grava_a_operacao(uuid)',
    'administra(uuid)', 'proprietario_em(uuid)'] loop
    execute format('revoke execute on function gestao.%s from public, anon', f);
    execute format('grant execute on function gestao.%s to authenticated', f);
  end loop;
end;
$$;
