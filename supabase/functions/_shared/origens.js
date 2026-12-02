// As origens do app que as funções do Supabase atendem (CORS): a produção e a prévia no Cloudflare, os endereços antigos
// no GitHub Pages enquanto existirem, e o localhost do desenvolvimento. Usado pela meteorologia e pela anac.
const ORIGENS = [
  // O subdomínio do Cloudflare passou a ser altiv (01/12): o endereço de agora; os de antes continuam valendo
  'https://autoescala.altiv.workers.dev',
  'https://autoescala-previa.altiv.workers.dev',
  'https://autoescala.autoescala-acpm.workers.dev',
  'https://autoescala-previa.autoescala-acpm.workers.dev',
  // O subdomínio do Cloudflare vai de autoescala-acpm para autoescala: os dois valem durante a troca
  'https://autoescala.autoescala.workers.dev',
  'https://autoescala-previa.autoescala.workers.dev',
  'https://gdruumond.github.io',
  'https://thephfernandes.github.io'
];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
export const origemPermitida = origem => typeof origem === 'string' && (ORIGENS.includes(origem) || LOCAL.test(origem));
