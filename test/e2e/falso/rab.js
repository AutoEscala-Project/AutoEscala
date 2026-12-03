// A função rab do servidor falso (test/e2e/supabase-falso.js): o que a função de verdade (supabase/functions/rab) devolve,
// o POST /frota da rab-api, com dados inventados. Cada matrícula pedida volta em dia no RAB (situação normal, CVA e CA
// válidos): nenhuma etiqueta aparece nas linhas de Recursos. Sem esta rota, o Recursos desenhado no modo compartilhado
// pedia a função e recebia 404 do servidor falso (um erro no console, que reprova o teste)
const DADOS_ABERTOS_DO_RAB = '2026-11-09';

const validade = { validade: '2027-06-30', vencido: false, diasRestantes: 232 };

// A seção de uma matrícula em dia no RAB, como a rab-api a devolve
const secaoEmDia = matricula => ({
  ok: true, matricula, fabricante: 'FABRICANTE DE EXEMPLO', modelo: 'MODELO', numeroDeSerie: '0000', tipoIcao: 'C172',
  aeronavegavel: true,
  situacaoAeronavegabilidade: { codigo: 'N', descricao: 'SITUAÇÃO NORMAL', normal: true, motivos: [] },
  cva: validade, ca: { tipo: 'CA PADRAO', ...validade },
  matriculaCancelada: null, configuradaPara: 'RBAC 91', tipoOperador: 'PRIVADO',
  autorizacoes: { taxiAereo: false, regular135: false, rbac121: false, regular121: false, sae: false, instrucao141: true },
  aptaTaxiAereo: false, conferenciaTaxiAereo: null, alertas: []
});

export function criarRab() {
  return {
    // Só com a sessão de uma conta (o gateway confere o JWT), um POST com { matriculas: [...] }
    async atender(req, conta) {
      if (!conta) return [401, { code: 401, message: 'Invalid JWT' }];
      if (req.method() !== 'POST') return [405, { erro: 'Use POST.' }];
      const matriculas = (req.postDataJSON() || {}).matriculas || [];
      return [200, { aeronaves: matriculas.map(secaoEmDia), fonte: { dadosAbertosRab: DADOS_ABERTOS_DO_RAB } }];
    }
  };
}
