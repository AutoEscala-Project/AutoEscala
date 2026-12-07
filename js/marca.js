// A marca do app nos textos que o JavaScript escreve: o título da aba, o PDF da escala, a aba da planilha e o logo do
// painel. Este arquivo é o da produção (o ACPM); a prévia e o localhost recebem outro, com a marca neutra, montado por
// scripts/marcas.mjs (a pasta da prévia e o servidor local). Os dois saem da mesma tabela: test/unit/marcas.test.js
// confere que este arquivo é o da marca do ACPM, byte a byte
export const MARCA = Object.freeze({
  nome: 'AutoEscala - ACPM',
  sigla: 'ACPM',
  escalaDeVoo: 'Escala de Voo - ACPM',
  logo: 'img/acpm-aguia.png',
  textoDoLogo: 'ACPM'
});
