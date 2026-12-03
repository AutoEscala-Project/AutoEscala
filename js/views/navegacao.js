// O endereço que o componente de lista e detalhe (js/views/mestre-detalhe.js) usa: a tela aberta e o registro escolhido
// no endereço. Quem os dá é a casca da página: a da escola (js/views/telas.js) se liga ao carregar; a da gestão de
// aeronaves (js/gestao/casca.js), a dela. Assim o componente não importa a casca da escola, e a página da gestão
// (gestao.html) não carrega os módulos da escola
let casca = { telaAberta: () => null, itemNoEndereco: () => {} };

/** A casca da página: { telaAberta(), itemNoEndereco(id, item, opcoes) }. */
export function ligarCasca(nova) {
  casca = nova;
}

export const telaAberta = () => casca.telaAberta();
export const itemNoEndereco = (id, item, opcoes) => casca.itemNoEndereco(id, item, opcoes);
