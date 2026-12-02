// As origens do app que as funções do Supabase atendem (CORS): a produção e a prévia no Cloudflare, os endereços antigos
// no GitHub Pages enquanto existirem, e o localhost do desenvolvimento. Usado pela meteorologia e pela anac.
const ORIGENS = [
  // O subdomínio do Cloudflare passou a ser altiv (01/12). Os subdomínios que a conta deixou (autoescala-acpm, até 01/12, e autoescala, que ela não chegou a ter) não entram: qualquer um pode
  // registrá-los, e o Worker de outra pessoa ali não é o app
  'https://autoescala.altiv.workers.dev',
  'https://autoescala-previa.altiv.workers.dev',
  'https://gdruumond.github.io',
  'https://thephfernandes.github.io'
];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
export const origemPermitida = origem => typeof origem === 'string' && (ORIGENS.includes(origem) || LOCAL.test(origem));
