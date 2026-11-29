// O leitor da planilha para a aba de conferência (planilha.html, js/visualizador.js): o .xlsx da escala (os arquivos do
// ZIP, lidos por js/zip.js) vira a tabela que a aba desenha, como o Excel mostra a primeira folha: os textos (do
// sharedStrings ou da própria célula), as mesclagens (colspan e rowspan), a largura de cada coluna e a altura de cada linha
// em pixels, e o estilo de cada célula (o fundo, a fonte, o alinhamento, a quebra e as bordas; as cores do tema com o tom).
// Só o que o modelo do aeroclube usa (modelos/escala-cavok.xlsx): sem fórmulas, sem formatos de número, sem imagens. Puro:
// devolve dados, e quem desenha põe tudo como texto (nunca como HTML)

const COLUNAS_POR_LETRA = c => [...c].reduce((t, l) => t * 26 + l.charCodeAt(0) - 64, 0);
const decodificar = bytes => (typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes));
const ENTIDADES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const desescapar = t => t.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-fA-F]+);/g, (_, e) =>
  ENTIDADES[e] ?? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)));
// As sequências "_xHHHH_" do Office são o caractere U+HHHH ("_x005F_" é o "_")
const doOffice = t => t.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const textoDe = xml => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => doOffice(desescapar(m[1]))).join('');
const atributo = (tag, nome) => (new RegExp(`\\s${nome}="([^"]*)"`).exec(tag) || [])[1];
const lista = (xml, nome, item) => ((new RegExp(`<${nome}\\b[^>]*>([\\s\\S]*?)</${nome}>`).exec(xml) || [])[1] || '')
  .match(new RegExp(`<${item}\\b[^>]*?(?:/>|>[\\s\\S]*?</${item}>)`, 'g')) || [];

// A paleta antiga do Excel (indexed), e 64/65: a cor do texto e do fundo do sistema
const PALETA = ('000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF ' +
  '800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF ' +
  '000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 ' +
  '3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333 000000 FFFFFF').split(' ');
// O tema: 0 lt1, 1 dk1, 2 lt2, 3 dk2, 4 a 9 accent1 a accent6, 10 hlink, 11 folHlink
const ORDEM_DO_TEMA = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
function coresDoTema(xml) {
  return ORDEM_DO_TEMA.map(nome => {
    const bloco = (new RegExp(`<a:${nome}>([\\s\\S]*?)</a:${nome}>`).exec(xml || '') || [])[1] || '';
    return (/lastClr="([0-9A-Fa-f]{6})"/.exec(bloco) || /srgbClr val="([0-9A-Fa-f]{6})"/.exec(bloco) || [])[1] || null;
  });
}

// O tom (tint) do Excel: a luminosidade (HSL) vai para o preto (tom negativo) ou para o branco (positivo)
function comTom(hex, tom) {
  if (!tom) return hex;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max !== min) {
    if (max === r) h = ((g - b) / (max - min)) % 6;
    else if (max === g) h = (b - r) / (max - min) + 2;
    else h = (r - g) / (max - min) + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  l = tom < 0 ? l * (1 + tom) : l * (1 - tom) + tom;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r1, g1, b1].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// Uma cor do Excel (<color rgb|theme|indexed|auto tint>) em "#RRGGBB"; auto (ou sem cor): null
function cor(tag, tema) {
  if (!tag || atributo(tag, 'auto') === '1') return null;
  const tom = +(atributo(tag, 'tint') || 0);
  let hex = null;
  const rgb = atributo(tag, 'rgb');
  if (rgb && /^[0-9A-Fa-f]{6,8}$/.test(rgb)) hex = rgb.slice(-6).toUpperCase();
  else if (atributo(tag, 'theme') !== undefined) hex = tema[+atributo(tag, 'theme')] || null;
  else if (atributo(tag, 'indexed') !== undefined) hex = PALETA[+atributo(tag, 'indexed')] || null;
  return hex ? `#${comTom(hex, tom)}` : null;
}

const LARGURA_DA_BORDA = { hair: 1, thin: 1, dotted: 1, dashed: 1, dashDot: 1, dashDotDot: 1, medium: 2, mediumDashed: 2, mediumDashDot: 2, mediumDashDotDot: 2, slantDashDot: 2, thick: 3, double: 3 };

// Os estilos das células (cellXfs), já resolvidos: { fundo, cor, negrito, italico, sublinhado, tamanho, alinhamento,
// vertical, quebra, bordas: { top, right, bottom, left } (cada uma { largura, cor } ou null) }
function estilosDe(stylesXml, tema) {
  const fontes = lista(stylesXml, 'fonts', 'font').map(f => ({
    negrito: /<b\/>|<b val="(?:1|true)"\/>/.test(f), italico: /<i\/>|<i val="(?:1|true)"\/>/.test(f), sublinhado: /<u\b/.test(f),
    tamanho: +(atributo((/<sz [^>]*>/.exec(f) || [''])[0], 'val') || 11), cor: cor((/<color [^>]*>/.exec(f) || [])[0], tema)
  }));
  const fundos = lista(stylesXml, 'fills', 'fill').map(f => {
    const padrao = /<patternFill\b[^>]*>/.exec(f);
    if (!padrao || !atributo(padrao[0], 'patternType') || atributo(padrao[0], 'patternType') === 'none') return null;
    return cor((/<fgColor [^>]*>/.exec(f) || [])[0], tema);
  });
  const bordas = lista(stylesXml, 'borders', 'border').map(b => Object.fromEntries(['top', 'right', 'bottom', 'left'].map(lado => {
    const parte = new RegExp(`<${lado}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${lado}>)`).exec(b);
    const estilo = parte && atributo(parte[0], 'style');
    if (!estilo || !LARGURA_DA_BORDA[estilo]) return [lado, null];
    return [lado, { largura: LARGURA_DA_BORDA[estilo], cor: cor((/<color [^>]*>/.exec(parte[2] || '') || [])[0], tema) || '#000000' }];
  })));
  return lista(stylesXml, 'cellXfs', 'xf').map(xf => {
    const tag = /^<xf\b[^>]*>/.exec(xf)[0];
    const alinhamento = (/<alignment\b[^>]*>/.exec(xf) || [''])[0];
    const fonte = fontes[+(atributo(tag, 'fontId') || 0)] || fontes[0] || {};
    const horizontal = atributo(alinhamento, 'horizontal');
    const vertical = atributo(alinhamento, 'vertical');
    return {
      fundo: fundos[+(atributo(tag, 'fillId') || 0)] || null,
      cor: fonte.cor || null, negrito: Boolean(fonte.negrito), italico: Boolean(fonte.italico), sublinhado: Boolean(fonte.sublinhado), tamanho: fonte.tamanho || 11,
      alinhamento: ['left', 'center', 'right', 'justify'].includes(horizontal) ? horizontal : horizontal === 'centerContinuous' ? 'center' : null,
      vertical: vertical === 'center' ? 'middle' : vertical === 'top' ? 'top' : 'bottom',
      quebra: atributo(alinhamento, 'wrapText') === '1',
      bordas: bordas[+(atributo(tag, 'borderId') || 0)] || { top: null, right: null, bottom: null, left: null }
    };
  });
}

// O maior tamanho que a aba desenha: a planilha do app tem até umas 170 linhas (o modelo, 65, e até 33 a mais em cada uma
// das três faixas) e 29 colunas (A:AC)
const MAXIMO_DE_LINHAS = 500, MAXIMO_DE_COLUNAS = 64;

const SEM_ESTILO = { fundo: null, cor: null, negrito: false, italico: false, sublinhado: false, tamanho: 11, alinhamento: null, vertical: 'bottom', quebra: false,
  bordas: { top: null, right: null, bottom: null, left: null } };
// Pontos em pixels (96 por polegada) e a largura do Excel em pixels: a largura guardada já tem os 5 px de margem, em
// caracteres do dígito "0" do Calibri 11 (7 px; ECMA-376, 18.3.1.13): a coluna A do modelo (13,29) tem 93 px
const pixels = pt => Math.round((pt * 4) / 3);
const larguraEmPixels = largura => Math.trunc(((256 * largura + Math.trunc(128 / 7)) / 256) * 7);

// A planilha para ver: { aba, larguras: [px], linhas: [{ altura: px, celulas: [{ texto, colspan, rowspan, estilo } | null] }] }
// (null: a célula coberta por uma mesclagem). arquivos: { caminho: bytes ou texto } (os do ZIP)
export function paraVer(arquivos) {
  const ler = nome => (arquivos[nome] === undefined ? null : decodificar(arquivos[nome]));
  const workbook = ler('xl/workbook.xml'), folha = ler('xl/worksheets/sheet1.xml');
  if (!workbook || !folha) throw new Error('O arquivo não é uma planilha do Excel.');
  const aba = doOffice(desescapar(atributo((/<sheet\b[^>]*>/.exec(workbook) || [''])[0], 'name') || ''));
  const tema = coresDoTema(ler('xl/theme/theme1.xml'));
  const estilos = ler('xl/styles.xml') ? estilosDe(ler('xl/styles.xml'), tema) : [];
  const compartilhados = ler('xl/sharedStrings.xml') ? [...ler('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textoDe(m[1])) : [];

  // O tamanho: o dimension (A1:AC65); sem ele, até a última célula. Maior que o que o app monta, o arquivo não é dele (e a
  // grade travaria a aba)
  const celulas = [...folha.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)];
  const dimensao = /<dimension ref="[A-Z]+\d+:([A-Z]+)(\d+)"/.exec(folha);
  const nColunas = dimensao ? COLUNAS_POR_LETRA(dimensao[1]) : celulas.reduce((n, m) => Math.max(n, COLUNAS_POR_LETRA(m[1])), 1);
  const nLinhas = dimensao ? +dimensao[2] : celulas.reduce((n, m) => Math.max(n, +m[2]), 1);
  if (nLinhas > MAXIMO_DE_LINHAS || nColunas > MAXIMO_DE_COLUNAS) throw new Error(`A planilha é grande demais para a aba (${nLinhas} linhas, ${nColunas} colunas).`);

  const formato = /<sheetFormatPr\b[^>]*>/.exec(folha);
  const larguraPadrao = +(formato && atributo(formato[0], 'defaultColWidth')) || 8.43;
  const alturaPadrao = +(formato && atributo(formato[0], 'defaultRowHeight')) || 15;
  const larguras = Array.from({ length: nColunas }, () => larguraEmPixels(larguraPadrao));
  for (const [tag] of folha.matchAll(/<col\b[^>]*>/g)) {
    for (let c = +atributo(tag, 'min'); c <= Math.min(+atributo(tag, 'max'), nColunas); c++) {
      larguras[c - 1] = atributo(tag, 'hidden') === '1' ? 0 : larguraEmPixels(+atributo(tag, 'width') || larguraPadrao);
    }
  }
  const alturas = Array.from({ length: nLinhas }, () => pixels(alturaPadrao));
  for (const [tag] of folha.matchAll(/<row\b[^>]*>/g)) {
    const r = +atributo(tag, 'r');
    if (r >= 1 && r <= nLinhas && atributo(tag, 'ht')) alturas[r - 1] = atributo(tag, 'hidden') === '1' ? 0 : pixels(+atributo(tag, 'ht'));
  }

  const grade = Array.from({ length: nLinhas }, () => Array.from({ length: nColunas }, () => ({ texto: '', colspan: 1, rowspan: 1, estilo: SEM_ESTILO })));
  for (const [, letra, linha, atributos, corpo = ''] of celulas) {
    const r = +linha, c = COLUNAS_POR_LETRA(letra);
    if (r > nLinhas || c > nColunas) continue;
    const tipo = atributo(atributos, 't');
    const valor = (/<v>([\s\S]*?)<\/v>/.exec(corpo) || [])[1];
    const texto = tipo === 's' ? compartilhados[+valor] ?? '' : tipo === 'inlineStr' ? textoDe(corpo) : valor === undefined ? '' : doOffice(desescapar(valor));
    grade[r - 1][c - 1] = { texto, colspan: 1, rowspan: 1, estilo: estilos[+(atributo(atributos, 's') || 0)] || SEM_ESTILO };
  }
  // As mesclagens: a primeira célula leva o tamanho e as bordas da direita e de baixo das células da beirada; as outras saem
  for (const [, c1, l1, c2, l2] of folha.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)) {
    const [r1, r2, k1, k2] = [+l1, Math.min(+l2, nLinhas), COLUNAS_POR_LETRA(c1), Math.min(COLUNAS_POR_LETRA(c2), nColunas)];
    if (r1 > nLinhas || k1 > nColunas) continue;
    const primeira = grade[r1 - 1][k1 - 1];
    const direita = grade[r1 - 1][k2 - 1], embaixo = grade[r2 - 1][k1 - 1];
    const bordas = { ...primeira.estilo.bordas, right: (direita && direita.estilo.bordas.right) || primeira.estilo.bordas.right, bottom: (embaixo && embaixo.estilo.bordas.bottom) || primeira.estilo.bordas.bottom };
    grade[r1 - 1][k1 - 1] = { ...primeira, colspan: k2 - k1 + 1, rowspan: r2 - r1 + 1, estilo: { ...primeira.estilo, bordas } };
    for (let r = r1; r <= r2; r++) for (let c = k1; c <= k2; c++) if (r !== r1 || c !== k1) grade[r - 1][c - 1] = null;
  }
  return { aba, larguras, linhas: grade.map((celulasDaLinha, i) => ({ altura: alturas[i], celulas: celulasDaLinha })) };
}
