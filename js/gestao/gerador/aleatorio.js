// O acaso do gerador da demonstração, sempre o mesmo para a mesma semente: nada de Math.random nem Date.now (a mesma data
// gera as mesmas linhas). E os uuids, que saem do nome da linha (a mesma aeronave tem o mesmo id em todo dia)

// O FNV-1a de 32 bits de um texto
function fnv(texto, base = 0x811c9dc5) {
  let h = base;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** Um gerador de números em [0, 1) (mulberry32), pela semente (um texto). */
export function sorteador(semente) {
  let a = fnv(semente);
  const proximo = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    numero: proximo,
    // Um inteiro de min a max (inclusos)
    inteiro: (min, max) => min + Math.floor(proximo() * (max - min + 1)),
    escolher: lista => lista[Math.floor(proximo() * lista.length)],
    chance: p => proximo() < p
  };
}

// A mistura final do murmur3: nomes parecidos dão números bem diferentes
function misturar(h) {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** O uuid (versão 4 no formato) de um nome: o mesmo nome, o mesmo uuid. */
export function uuidDe(nome) {
  const hex = [0x811c9dc5, 0x01000193, 0x2545f491, 0x9e3779b9].map(base => misturar(fnv(nome, base)).toString(16).padStart(8, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${'89ab'[parseInt(hex[16], 16) % 4]}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
