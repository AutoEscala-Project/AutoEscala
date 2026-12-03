// As duas marcas do app e o que muda de uma para a outra. A produção é a do ACPM, a dos arquivos do repositório: a pasta
// dela (scripts/pasta-publicada.mjs) é uma cópia, byte a byte. A prévia e o localhost (scripts/serve.mjs, o
// desenvolvimento e os testes E2E) mostram a marca neutra, "AutoEscala", sem a águia, sem "ACPM" e sem "Pará de Minas":
// as páginas passam pelas trocas abaixo e js/marca.js é trocado pelo da marca neutra. Só as marcas mudam: o texto da
// escola (o aeroclube, o Manual, os trechos do Noturno) fica como está.
// Cada troca acha o texto exatamente uma vez, ou a montagem para (uma página mudou e a troca ficou para trás: arrume a
// tabela, nunca a pule)

export const MARCAS = Object.freeze({
  acpm: Object.freeze({ nome: 'AutoEscala - ACPM', sigla: 'ACPM', escalaDeVoo: 'Escala de Voo - ACPM', logo: 'img/acpm-aguia.png', textoDoLogo: 'ACPM' }),
  neutra: Object.freeze({ nome: 'AutoEscala', sigla: 'AutoEscala', escalaDeVoo: 'Escala de Voo', logo: 'img/autoescala.svg', textoDoLogo: 'AutoEscala' })
});

// O módulo js/marca.js de uma marca (o do repositório é o do ACPM: test/unit/marcas.test.js)
export const moduloDaMarca = marca => `// A marca do app nos textos que o JavaScript escreve: o título da aba, o PDF da escala, a aba da planilha e o logo do
// painel. Este arquivo é o da produção (o ACPM); a prévia e o localhost recebem outro, com a marca neutra, montado por
// scripts/marcas.mjs (a pasta da prévia e o servidor local). Os dois saem da mesma tabela: test/unit/marcas.test.js
// confere que este arquivo é o da marca do ACPM, byte a byte
export const MARCA = Object.freeze({
${Object.entries(marca).map(([chave, valor]) => `  ${chave}: '${valor}'`).join(',\n')}
});
`;

const ICONE = '<link rel="icon" type="image/png" sizes="32x32" href="img/favicon-32.png">';
const ICONE_NEUTRO = '<link rel="icon" type="image/png" sizes="32x32" href="img/autoescala-32.png">';
const NOME = '<meta name="application-name" content="AutoEscala - ACPM">';
const NOME_NEUTRO = '<meta name="application-name" content="AutoEscala">';

// [antes, depois] por página
export const TROCAS = Object.freeze({
  'index.html': [
    ['<title>AutoEscala - ACPM</title>', '<title>AutoEscala</title>'],
    [NOME, NOME_NEUTRO],
    ['<meta name="description" content="AutoEscala - ACPM: a escala diária de voos do Aeroclube de Pará de Minas, montada automaticamente.">',
      '<meta name="description" content="AutoEscala: a escala diária de voos, montada automaticamente.">'],
    [ICONE, ICONE_NEUTRO],
    ['<link rel="apple-touch-icon" href="img/apple-touch-icon.png">', '<link rel="apple-touch-icon" href="img/autoescala-180.png">'],
    ['<img class="topo-logo" src="img/acpm-aguia.png" alt="" width="64" height="24">', '<img class="topo-logo" src="img/autoescala.svg" alt="" width="24" height="24">']
  ],
  'painel.html': [
    ['<title>Painel - AutoEscala - ACPM</title>', '<title>Painel - AutoEscala</title>'],
    [NOME, NOME_NEUTRO],
    ['<meta name="description" content="Painel das missões do dia do Aeroclube de Pará de Minas, para a TV da recepção.">',
      '<meta name="description" content="Painel das missões do dia, para a TV da recepção.">'],
    [ICONE, ICONE_NEUTRO],
    ['<img class="login-logo" src="img/acpm-aguia.png" alt="ACPM">', '<img class="login-logo" src="img/autoescala.svg" alt="AutoEscala">'],
    ['<img class="aviso-da-tv-logo" src="img/acpm-aguia.png" alt="">', '<img class="aviso-da-tv-logo" src="img/autoescala.svg" alt="">']
  ],
  'planilha.html': [
    ['<title>Planilha da escala - AutoEscala - ACPM</title>', '<title>Planilha da escala - AutoEscala</title>'],
    [NOME, NOME_NEUTRO],
    ['<meta name="description" content="A planilha da escala do Aeroclube de Pará de Minas no modelo do CAVOK, para conferir e baixar.">',
      '<meta name="description" content="A planilha da escala no modelo do CAVOK, para conferir e baixar.">'],
    [ICONE, ICONE_NEUTRO]
  ]
});

// Os arquivos (e as pastas) de um ambiente só: a pasta do outro fica sem eles. Na prévia, além da marca neutra, a gestão
// de aeronaves inteira (gestao.html e o que só ela carrega: js/gestao, css/gestao, as fontes e o jsPDF servidos do próprio
// endereço). A produção nunca recebe nada dela
export const SO_NA_PRODUCAO = Object.freeze(['img/acpm-aguia.png', 'img/favicon-32.png', 'img/apple-touch-icon.png']);
export const GESTAO = Object.freeze(['gestao.html', 'js/gestao', 'css/gestao', 'fontes', 'bibliotecas']);
export const SO_NA_PREVIA = Object.freeze(['img/autoescala.svg', 'img/autoescala-32.png', 'img/autoescala-180.png', ...GESTAO]);

const vezes = (texto, trecho) => texto.split(trecho).length - 1;

// O conteúdo de um arquivo (caminho relativo à raiz, com '/') na marca neutra: a página com as trocas, o js/marca.js
// neutro, ou null quando o arquivo é o mesmo nas duas marcas
export function naMarcaNeutra(caminho, texto) {
  if (caminho === 'js/marca.js') return moduloDaMarca(MARCAS.neutra);
  const trocas = Object.hasOwn(TROCAS, caminho) ? TROCAS[caminho] : null;
  if (!trocas) return null;
  return trocas.reduce((atual, [antes, depois]) => {
    const n = vezes(atual, antes);
    if (n !== 1) throw new Error(`${caminho}: a troca da marca acha "${antes}" ${n} vezes (era para ser 1)`);
    return atual.replace(antes, () => depois);
  }, texto);
}
