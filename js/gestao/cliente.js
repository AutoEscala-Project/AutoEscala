// O cliente do Supabase da gestão de aeronaves: o único createClient da página gestao.html, criado só no modo supabase
// (js/gestao/modo.js), depois de a página carregar o supabase-js (a mesma versão e a mesma integridade de index.html).
// O esquema é o gestao (db.schema), e a sessão fica numa chave própria: nunca é a do app da escola (acpm-<projeto>), e o
// app da escola nunca vê esta. O projeto da produção é recusado antes de qualquer coisa
import { PROJETOS } from '../config-supabase.js';

const SUPABASE_JS = Object.freeze({
  src: 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/dist/umd/supabase.js',
  integrity: 'sha384-uteMfOloLDGt042uDz+xHGF3ym63/WQ6rFq7murQRG8Ih7QrXGEGNtWd8688sb4O'
});
const chaveDaSessao = projeto => `autoescala-gestao-${projeto.nome}`;

function carregarSupabaseJs(documento) {
  return new Promise((resolver, rejeitar) => {
    const script = documento.createElement('script');
    script.src = SUPABASE_JS.src;
    script.integrity = SUPABASE_JS.integrity;
    script.crossOrigin = 'anonymous';
    script.referrerPolicy = 'no-referrer';
    script.addEventListener('load', resolver);
    script.addEventListener('error', () => rejeitar(new Error('Não foi possível carregar o acesso ao banco (supabase-js).')));
    documento.head.append(script);
  });
}

export async function criarCliente(projeto, janela = window) {
  if (projeto.nome === 'producao' || projeto.url === PROJETOS.producao.url) throw new Error('O banco da produção não é da gestão de aeronaves.');
  if (!janela.supabase) await carregarSupabaseJs(janela.document);
  return janela.supabase.createClient(projeto.url, projeto.chave, {
    db: { schema: 'gestao' },
    auth: { storageKey: chaveDaSessao(projeto), persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
}
