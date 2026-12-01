// A função anac do servidor falso (test/e2e/supabase-falso.js): o que a função de verdade (supabase/functions/anac)
// devolve, com dados inventados. Ela lê o pedido (tipo, id e, opcional, a CIV) e os parâmetros do endereço; quem não vê
// os dados pessoais recebe 403, como no banco. resposta: { status, corpo } (o corpo do POST /summary da civ-api com o
// consultado) que a função passa a devolver
import { veDadosPessoais } from './dados-pessoais.js';

// O /summary de uma aluna inventada: CMA válido, PP aprovado no teórico, PPA pendente de experiência
export const RESUMO_DA_ANAC = {
  resumo: ['CMA de 2ª classe válido até 10/03/2099.'],
  pessoa: { nome: 'FULANA DE TAL', dataNascimento: '1990-07-15', fonteDataNascimento: 'ANAC', idade: 36 },
  prontidao: [
    {
      id: 'PPA', jaPossui: false, pronta: false, pendencias: ['Voo solo diurno: faltam 10:00'], vooDeCheque: { encontrado: false, data: null, resultado: null },
      itens: [
        { item: 'experiencia', base: 'CIV', situacao: 'pendente', detalhe: 'Voo solo diurno: faltam 10:00; Instrução em voo noturno: faltam 3:00' },
        { item: 'idade', base: '61.73(a)(1)', situacao: 'ok', detalhe: '36 anos (mínimo 18).' },
        { item: 'exameTeorico', base: '61.77', situacao: 'ok', detalhe: 'Aprovado no exame teórico PP.' }
      ]
    },
    {
      id: 'PCA', jaPossui: false, pronta: false, pendencias: ['…'], vooDeCheque: { encontrado: false, data: null, resultado: null },
      itens: [{ item: 'licencaPrevia', base: '61.93(a)(3)', situacao: 'pendente', detalhe: 'Exige a licença de piloto privado.' }]
    }
  ],
  requisitos: {
    ok: true, resumo: 'Nenhuma licença com os requisitos de experiência atendidos; a mais perto é PPA (29%).', elegivelPara: [],
    licencas: [{ id: 'PPA', nome: 'Piloto Privado — Avião', atendida: false, progresso: 0.286, faltam: [] }, { id: 'PCA', nome: 'Piloto Comercial — Avião', atendida: false, progresso: 0.08, faltam: [] }],
    voosDeCheque: [], cursosCiacNaCiv: [], avisos: []
  },
  cma: { ok: true, resumo: '…', cma: { classe: 'Segunda', validade: '2099-03-10', vencido: false, diasRestantes: 26762, orgaoExpedidor: 'X', observacoes: '' }, cmas: [] },
  licencas: { ok: true, resumo: '…', licencas: [], habilitacoes: [] },
  exames: { ok: true, resumo: '…', aprovadoEm: { PP: true }, exames: [{ cct: 'PP', mes: '2026-07', aprovado: true, resultadoFinal: 'APR', materias: [{ sigla: 'MET', nome: 'Meteorologia', resultado: 'APR', aprovado: true }] }] },
  avisos: []
};

export function criarAnac({ dadosPessoais }) {
  // Cada chamada: { perfil, consulta (o ?… do endereço), tipo, id, arquivo (o nome) e o tamanho dela }
  const chamadas = [];
  let resposta = null;
  async function atender(req, url, conta) {
    if (!conta) return [401, { code: 401, message: 'Invalid JWT' }];
    const form = await new Response(req.postDataBuffer(), { headers: { 'content-type': req.headers()['content-type'] || '' } }).formData();
    const arquivo = form.get('arquivo');
    const tipo = form.get('tipo');
    const id = Number(form.get('id'));
    chamadas.push({ perfil: conta.perfil, consulta: url.search, tipo, id, arquivo: arquivo && typeof arquivo !== 'string' ? arquivo.name : null, tamanho: arquivo && typeof arquivo !== 'string' ? arquivo.size : 0 });
    if (!veDadosPessoais(conta)) return [403, { erro: 'Só operadores, administradores e a secretaria consultam a ANAC.' }];
    const d = dadosPessoais.get(`${tipo}:${id}`) || {};
    const consultado = { cpf: Boolean(d.cpf), canac: Boolean(d.canac), nascimento: Boolean(d.nascimento), civ: Boolean(arquivo && typeof arquivo !== 'string') };
    if (resposta) return [resposta.status, resposta.status === 200 ? { ...resposta.corpo, consultado } : resposta.corpo];
    if (!consultado.cpf && !consultado.canac && !consultado.nascimento && !consultado.civ) {
      return [422, { erro: 'Sem CPF, CANAC e nascimento em Dados pessoais, e sem a CIV: não há o que consultar.', consultado }];
    }
    return [200, { ...RESUMO_DA_ANAC, consultado }];
  }
  return { chamadas, atender, trocarResposta(r) { resposta = r; } };
}
