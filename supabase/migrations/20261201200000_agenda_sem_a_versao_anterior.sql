-- Passo I (a limpeza; docs/PLAN.md, a migração #5): a agenda sem a versão anterior do app. Só depois do lançamento, com a
-- v2 no ar e nenhuma aba da v1 aberta (docs/LANCAMENTO.md, "Depois do lançamento: a migração #5"), nunca no mesmo push
-- das migrações do lançamento.
-- - Saem as funções registrar_solicitacao de 13, 11 e 10 argumentos: os atalhos que a migração aprovacao_dos_pedidos (o
--   passo D1) deixou para as abas abertas do app de antes. O app chama só a de 16 argumentos, que fica, com a função
--   interna (registrar_solicitacao_interna) por baixo dela.
-- - Sai a conversão dos pedidos de antes da aprovação, aprovar_solicitacoes_de_antes_da_aprovacao(boolean), que a
--   migração do D1 e a do G2 (importados_ja_aprovados) já rodaram. O modo local continua com a conversão dele, para o
--   navegador que ainda guarda pedidos de antes.
-- Com "if exists" (a regra d do plano): rodar de novo, ou num banco que não as tem, não muda nada. As assinaturas são as
-- das migrações que as criaram.
drop function if exists public.registrar_solicitacao(date, integer, text, text, text, text, numeric, text, text, boolean, text, uuid, boolean);
drop function if exists public.registrar_solicitacao(date, integer, text, text, text, text, numeric, text, text, boolean, text);
drop function if exists public.registrar_solicitacao(date, integer, text, text, text, text, numeric, text, text, boolean);
drop function if exists public.aprovar_solicitacoes_de_antes_da_aprovacao(boolean);
