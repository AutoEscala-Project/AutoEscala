// Função rab (Supabase Edge Function, Deno): o RAB (Registro Aeronáutico Brasileiro, da ANAC) dos aviões da frota, pela
// rab-api (https://github.com/AutoEscala-Project/rab-api): situação de aeronavegabilidade, validades do CVA e do CA,
// autorizações e alertas. O atendimento fica em atendimento.js (JavaScript puro, testado também no Node:
// test/unit/rab-funcao.test.js). Segredos: RAB_API_URL e RAB_API_TOKEN (supabase secrets set). Publicar: supabase
// functions deploy rab (README, "Consulta ao RAB").
import { criarAtendimento } from './atendimento.js';

Deno.serve(criarAtendimento({
  rabApiUrl: Deno.env.get('RAB_API_URL') ?? '',
  rabApiToken: Deno.env.get('RAB_API_TOKEN') ?? ''
}));
