// O Excel aberto numa aba nova (Aprovar › Excel): no modo compartilhado, o arquivo vai para o bucket privado exportacoes do
// Supabase (supabase/migrations/20261129200000_planilhas_temporarias.sql, que espelha estas constantes:
// test/unit/espelho-do-banco.test.js) e a aba o lê por um link assinado. O link vale 1 h: a operadora confere e baixa em
// minutos, ou abre o link no computador do CAVOK; o arquivo tem os nomes dos alunos e dos INVAs, e quem tiver o link
// (um WhatsApp, o histórico sincronizado) abre sem entrar, então a vida curta limita um vazamento, e exportar de novo é um
// clique. Cada conta só vê e assina as planilhas que ela enviou (a política de leitura é a do dono), e a validade do link é
// a que o app pede: o servidor não a limita, e a própria conta poderia assinar de novo o arquivo dela até ele ser apagado.
// O arquivo é apagado depois de 2 h (o link já venceu; a hora a mais e o relógio do servidor na política não apagam um
// arquivo ainda em uso), na exportação seguinte da mesma conta. Puro
export const BUCKET = 'exportacoes';
export const VALIDADE_DO_LINK_S = 3600;
export const LIMPEZA_DEPOIS_DE_H = 2;
// O envio e a assinatura juntos: sem resposta nesse prazo (sinal fraco, portal cativo), a aba recebe o arquivo direto
// (o mesmo prazo do modelo da planilha)
export const PRAZO_DO_ARMAZENAMENTO_MS = 20000;
// O limite do bucket: a planilha do dia tem uns 40 KB
export const LIMITE_BYTES = 1048576;
export const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
// O nome do arquivo que a operadora baixa (o mesmo do Excel baixado antes da aba nova) e o nome no bucket, sem pasta: a data
// da escala e um uuid
export const nomeDaPlanilha = data => `escala-acpm-${data}.xlsx`;
export const caminhoDaPlanilha = (data, uuid) => `escala-acpm-${data}-${uuid}.xlsx`;
