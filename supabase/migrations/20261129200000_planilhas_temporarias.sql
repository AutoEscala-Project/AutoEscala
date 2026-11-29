-- O Excel da escala aberto numa aba nova: o arquivo vai para um bucket privado e a aba o lê por um link assinado de 1 h.
-- Quem lê a escala (le_a_escala: operador/administrador, gestor, secretaria) envia e lê; a TV e quem não tem perfil, não.
-- O nome é o do app (js/planilha-temporaria.js: escala-acpm-AAAA-MM-DD-<uuid>.xlsx, sem pasta). Só toca o esquema storage:
-- a v1 não usa o Storage. A limpeza é do app do operador, pela API do Storage (o DELETE em SQL deixaria o arquivo órfão).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exportacoes', 'exportacoes', false, 1048576, array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "exportacoes: perfis da escala enviam" on storage.objects for insert to authenticated
  with check (bucket_id = 'exportacoes' and (select public.le_a_escala())
    and name ~ '^escala-acpm-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.xlsx$');
create policy "exportacoes: perfis da escala leem" on storage.objects for select to authenticated
  using (bucket_id = 'exportacoes' and (select public.le_a_escala()));
-- A limpeza (o app do operador, a cada exportação): só o que passou de 2 h (o link vale 1 h)
create policy "exportacoes: operador apaga as antigas" on storage.objects for delete to authenticated
  using (bucket_id = 'exportacoes' and (select public.perfil_atual()) = 'operador' and created_at < now() - interval '2 hours');
-- Sem política de update: um arquivo enviado não é trocado (upsert false)
