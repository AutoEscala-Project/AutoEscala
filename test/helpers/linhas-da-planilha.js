// As linhas que a planilha do modelo do aeroclube deve ter num dia, tiradas por fora de js/planilha.js: em cada bloco, os
// horários da categoria (os do cadastro, como o motor os lê) abertos na data, mais a decolagem da escala de cada voo do
// bloco (o fixado fora da lista ou num horário fechado volta); o atraso nunca cria linha. O C172 só com os horários do dia
// (o Noturno tem a linha NOTURNO); os simuladores e o Ground dividem as linhas (a união dos dois). O PA-34 começa com os
// horários da lista dele abertos (na lista padrão, de 30 em 30 min, só os nove do modelo), e cada decolagem tem a linha
// dela. As linhas a mais que o modelo (7 por bloco; 9 no PA-34) entram antes da última linha de cada faixa, como
// cópias da linha de cima dela (inseridas, em linhas do modelo, para conferirEstrutura)
import { horariosDoTipo, HORARIO_DO_NOTURNO, DE_30_EM_30 } from '../../js/horarios.js';
import { horarioAberto } from '../../js/fechamentos.js';

const PA34_DO_MODELO = ['06:30', '07:30', '08:30', '10:00', '11:00', '12:00', '13:30', '14:30', '16:00'].map(h => +h.slice(0, 2) * 60 + +h.slice(3));
const CATEGORIA = { C152: 'C152', C172: 'C172', 'PA-34': 'PA-34', 'Sim. Mono': 'sim', 'Sim. Multi': 'sim' };
const emOrdem = lista => [...new Set(lista)].sort((x, y) => x - y);

// voos: [{ r, a, planejado?, ground, eqType? }]; horarios: os do cadastro (sem eles, os iniciais); fechamentos: os da data
export function linhasEsperadas(voos, { horarios, fechamentos = [], frota }) {
  const tipo = new Map(frota.map(f => [f.reg, f.tipo]));
  const categoria = v => (v.ground ? 'ground' : CATEGORIA[tipo.get(v.r) || v.eqType] || null);
  const decolagens = cat => voos.filter(v => categoria(v) === cat).map(v => v.planejado ?? v.a);
  const abertos = (t, cat) => horariosDoTipo(horarios, t).filter(m => horarioAberto(fechamentos, m, cat));
  const c152 = emOrdem([...abertos('C152', 'C152'), ...decolagens('C152')]);
  const c172 = emOrdem([...abertos('C172', 'C172'), ...decolagens('C172')]).filter(m => m < HORARIO_DO_NOTURNO);
  const simGround = emOrdem([...abertos('Sim. Mono', 'sim'), ...decolagens('sim'), ...abertos('Sala Ground', 'ground'), ...decolagens('ground')]);
  // A lista do PA-34: a padrão (de 30 em 30 min) fica nos nove horários do modelo; a editada vale inteira
  const listaDoPa34 = horariosDoTipo(horarios, 'PA-34');
  const padrao = JSON.stringify(listaDoPa34) === JSON.stringify(DE_30_EM_30);
  const abertosDoPa34 = listaDoPa34.filter(m => horarioAberto(fechamentos, m, 'PA-34'));
  const preenchimento = padrao ? PA34_DO_MODELO.filter(m => abertosDoPa34.includes(m)) : abertosDoPa34;
  const doPa34 = emOrdem(decolagens('PA-34'));
  // Cada decolagem que falta soma uma linha, até as linhas que a faixa já tem (9, mais as a mais do C172); depois, na lista
  // padrão, toma a de um horário do modelo sem decolagem, e só a decolagem que sobra ganha linha
  const uniao = emOrdem([...preenchimento, ...doPa34]).length;
  const vagas = 9 + Math.max(0, c172.length - 7);
  const n = !padrao || uniao <= vagas ? uniao : Math.max(vagas, doPa34.length);
  const inseridas = [
    { antesDe: 12, copiar: 11, n: Math.max(0, c152.length - 7) },
    { antesDe: 25, copiar: 24, n: Math.max(0, c172.length - 7, n - 9) },
    { antesDe: 40, copiar: 39, n: Math.max(0, simGround.length - 7) }
  ].filter(i => i.n > 0);
  return { c152, c172, simGround, pa34: { preenchimento, decolagens: doPa34, n }, inseridas };
}
