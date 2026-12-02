// Função anac (Supabase Edge Function, Deno): a situação de um aluno ou instrutor na ANAC (CMA, licenças, habilitações,
// exames teóricos) e, com a CIV do SACI, o que falta para cada licença pelo RBAC 61, pela civ-api
// (https://github.com/AutoEscala-Project/civ-api). O navegador manda só tipo e id do cadastro; o CPF, o CANAC e o
// nascimento a função lê de dados_pessoais com a sessão de quem chama. O atendimento fica em atendimento.js (JavaScript
// puro, testado também no Node: test/unit/anac-funcao.test.js). Segredos: CIV_API_URL e CIV_API_TOKEN (supabase secrets
// set). Publicar: supabase functions deploy anac (README, "Consulta à ANAC").
import { criarAtendimento } from './atendimento.js';

Deno.serve(criarAtendimento({
  urlDoProjeto: Deno.env.get('SUPABASE_URL') ?? '',
  chavePadrao: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
  civApiUrl: Deno.env.get('CIV_API_URL') ?? '',
  civApiToken: Deno.env.get('CIV_API_TOKEN') ?? ''
}));
