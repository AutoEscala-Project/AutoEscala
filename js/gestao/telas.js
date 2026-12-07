// As telas da gestão de aeronaves (gestao.html): o rótulo, quem vê cada uma e o endereço (#/<tela>, e #/<tela>/<item> nas
// de lista e detalhe). É o registro da gestão, à parte do da escola (js/telas.js): as palavras são as da gestão ("Pilotos",
// não "INVAs"), e uma tela da escola no endereço (#/alu, #/ins…) abre Voos. prototipo: a tela é um protótipo (a tela diz)
import { PAPEIS } from './perfis.js';

const TODOS = PAPEIS;
export const TELAS = Object.freeze({
  voo: { rotulo: 'Voos', perfis: TODOS },
  pil: { rotulo: 'Pilotos', perfis: ['administrador', 'operador', 'gestor'] },
  aer: { rotulo: 'Aeronaves', perfis: TODOS },
  doc: { rotulo: 'Documentos', perfis: TODOS },
  fin: { rotulo: 'Financeiro', perfis: ['administrador', 'gestor', 'proprietario'], prototipo: true },
  for: { rotulo: 'Fornecedores', perfis: ['administrador', 'operador', 'gestor'], prototipo: true },
  ana: { rotulo: 'Análise', perfis: TODOS }
});
const ABERTURA = 'voo';

const podeVer = (tela, papel) => Boolean(TELAS[tela]) && TELAS[tela].perfis.includes(papel);
export const telasDo = papel => Object.keys(TELAS).filter(t => podeVer(t, papel));

/** A tela e o item de um endereço (#/pil/<id>); outro endereço, ou uma tela que o papel não vê: Voos. */
export function destinoDoEndereco(hash, papel) {
  const m = /^#\/([a-z]+)(?:\/([^/]+))?$/.exec(hash || '');
  if (!m || !podeVer(m[1], papel)) return { tela: ABERTURA, item: null };
  return { tela: m[1], item: m[2] ? decodeURIComponent(m[2]) : null };
}
export const enderecoDoDestino = ({ tela, item = null }) => `#/${tela}${item ? `/${encodeURIComponent(item)}` : ''}`;
