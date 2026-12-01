// As origens do app que as funções do Supabase atendem (CORS): a produção e a prévia no Cloudflare, os endereços antigos
// no GitHub Pages enquanto existirem, e o localhost do desenvolvimento. Usado pela meteorologia e pela anac.
const ORIGENS = [
  'https://autoescala.autoescala-acpm.workers.dev',
  'https://autoescala-previa.autoescala-acpm.workers.dev',
  'https://gdruumond.github.io',
  'https://thephfernandes.github.io'
];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
export const origemPermitida = origem => typeof origem === 'string' && (ORIGENS.includes(origem) || LOCAL.test(origem));
