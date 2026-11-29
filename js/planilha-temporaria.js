// O Excel aberto numa aba nova (Aprovar › Excel): no modo compartilhado, o arquivo vai para o bucket privado exportacoes do
// Supabase (supabase/migrations/20261129200000_planilhas_temporarias.sql, que espelha estas constantes:
// test/unit/espelho-do-banco.test.js) e a aba o lê por um link assinado. O link vale 1 h: a operadora confere e baixa em
// minutos, ou abre o link no computador do CAVOK; o arquivo tem os nomes dos alunos e dos INVAs, e quem tiver o link
// (um WhatsApp, o histórico sincronizado) abre sem entrar, então a vida curta limita um vazamento, e exportar de novo é um
// clique. O arquivo é apagado depois de 2 h (o link já venceu e nada o assina de novo; a hora a mais e o relógio do
// servidor na política não apagam um arquivo ainda em uso), na exportação seguinte de um operador. Puro
export const BUCKET = 'exportacoes';
export const VALIDADE_DO_LINK_S = 3600;
export const LIMPEZA_DEPOIS_DE_H = 2;
// O limite do bucket: a planilha do dia tem uns 40 KB
export const LIMITE_BYTES = 1048576;
export const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
// O nome do arquivo que a operadora baixa (o mesmo do Excel baixado antes da aba nova) e o nome no bucket, sem pasta: a data
// da escala e um uuid
export const nomeDaPlanilha = data => `escala-acpm-${data}.xlsx`;
export const caminhoDaPlanilha = (data, uuid) => `escala-acpm-${data}-${uuid}.xlsx`;
