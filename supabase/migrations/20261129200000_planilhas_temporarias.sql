-- O Excel da escala aberto numa aba nova: o arquivo vai para um bucket privado e a aba o lê por um link assinado de 1 h.
-- Quem lê a escala (le_a_escala: operador/administrador, gestor, secretaria) envia; a TV e quem não tem perfil, não.
-- Cada conta só lê (lista e assina o link) as planilhas que ela enviou (owner_id, que a API do Storage põe no envio com o
-- sub do JWT), e só apaga as dela que passaram de 2 h: uma conta não vê, nem assina de novo, a planilha de outra.
-- O nome é o do app (js/planilha-temporaria.js: escala-acpm-AAAA-MM-DD-<uuid>.xlsx, sem pasta). Só toca o esquema storage:
-- a v1 não usa o Storage. A limpeza é do app de cada conta, a cada exportação, pela API do Storage (o DELETE em SQL
-- deixaria o arquivo órfão). O prazo do link (1 h) é o que o app pede ao assinar: a política não o limita, e quem envia
-- pode assinar de novo a própria planilha até ela ser apagada (o arquivo já é dela).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exportacoes', 'exportacoes', false, 1048576, array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "exportacoes: perfis da escala enviam" on storage.objects for insert to authenticated
  with check (bucket_id = 'exportacoes' and (select public.le_a_escala())
    and name ~ '^escala-acpm-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.xlsx$');
-- Ler (listar e assinar): só as da conta, de qualquer idade (a limpeza lista as antigas dela)
create policy "exportacoes: cada conta lê as suas" on storage.objects for select to authenticated
  using (bucket_id = 'exportacoes' and (select public.le_a_escala()) and owner_id = (select auth.uid())::text);
-- A limpeza (o app de cada conta, a cada exportação): só as da conta que passaram de 2 h (o link vale 1 h)
create policy "exportacoes: cada conta apaga as suas antigas" on storage.objects for delete to authenticated
  using (bucket_id = 'exportacoes' and (select public.le_a_escala()) and owner_id = (select auth.uid())::text
    and created_at < now() - interval '2 hours');
-- Sem política de update: um arquivo enviado não é trocado (upsert false)
