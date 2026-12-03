// Os papéis de quem entra numa organização da gestão de aeronaves (gestao.membros) e o que cada um faz na tela. O banco
// confere tudo de novo (as regras de acesso do esquema gestao: docs/GESTAO-BANCO.md); isto só decide o que a tela mostra.
export const ROTULOS = Object.freeze({ administrador: 'Administrador', operador: 'Operador', gestor: 'Gestor', proprietario: 'Proprietário' });
export const PAPEIS = Object.freeze(Object.keys(ROTULOS));
// Quem grava a operação (a escala da tripulação): o administrador e o operador (gestao.grava_a_operacao, no banco)
export const gravaAOperacao = papel => papel === 'administrador' || papel === 'operador';

