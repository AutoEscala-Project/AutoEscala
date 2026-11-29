// As restrições do operador na data aberta (H, #restricoes-da-data): o que ela pôs à mão, num lugar só. Nada é guardado: sai
// do estado e da escala da tela. Os horários fechados, os voos agendados, os instrutores escolhidos, as prioridades fora do
// padrão (com a funcionalidade ligada) e os tirados da escala; e, só como contagem, os voos fixos pelo status e pela
// aprovação (não são dela: doOperador não os soma, d36). "Soltar" só no voo agendado que está na escala, sem conflito (o do
// conflito é das Sugestões), numa data não aprovada (d34), sem um status que fixa em nenhum voo da turma, e nunca no Noturno
// (a volta do dia seguinte segue o pino). Quando não solta, travado diz por quê (a tela mostra o botão desligado com ele, como
// o "Soltar" das Sugestões). O que difere do pedido da agenda não está aqui. Puro
import { fechamentosDoEstado, rotuloDosFechamentos } from './fechamentos.js';
import { fixoPeloStatus } from './fixos.js';
import { PRIORIDADE_PADRAO, prioridadeNaTela } from './rules.js';
import { rotuloDoStatus } from './status.js';
import { chaveDoVoo, unidadeDoVoo } from './voo.js';

const pedidosDoAluno = aluno => [aluno, ...(Array.isArray(aluno.extra) ? aluno.extra : [])];

// Por que o voo agendado não solta, o primeiro que vale: fora da escala, a escala aprovada (o texto do js/views/reparo.js),
// o status que fixa (o de um voo da turma, com o nome da tela), o Noturno e o conflito (é das Sugestões); null, solta
function porQueNaoSolta({ voo, unidade, pino, aprovada, conflito, fStatus }) {
  if (!voo) return 'o voo não está na escala';
  if (aprovada) return 'reabra a escala para soltar o voo';
  const comStatus = unidade.find(o => fixoPeloStatus(o.fKey, fStatus));
  if (comStatus) return `com o status ${rotuloDoStatus(fStatus[comStatus.fKey], comStatus)}, o voo fica fixo`;
  if (pino.noturno) return 'o Noturno fica fixo: a volta do dia seguinte vai no mesmo avião';
  if (conflito) return 'em conflito: solte o voo pelas Sugestões';
  return null;
}

// estado: o da data; resultado: a escala da tela; prioridade: a funcionalidade está ligada
export function restricoesDoOperador(estado, resultado, { prioridade = false } = {}) {
  const out = ((resultado && resultado.out) || []).filter(o => !o.trecho);
  const porChave = new Map(out.map(o => [o.fKey, o]));
  const { fixos = {}, fStatus = {} } = estado;
  const guardadas = new Set(estado.importadas || []);
  const instrutores = new Map((estado.ins || []).map(x => [x.id, x.nm]));
  const agendados = [], escolhidos = [], prioridades = [], tirados = [], turmas = new Set();
  for (const aluno of estado.stu || []) {
    for (const p of pedidosDoAluno(aluno)) {
      const mid = p.mid || 0, fKey = chaveDoVoo(aluno.id, mid), pino = fixos[fKey];
      const base = { fKey, stuId: aluno.id, mid, nome: aluno.nm, mis: p.mis };
      const agendado = Boolean(pino && pino.agendado);
      if (!p.fly) {
        if (agendado || guardadas.has(p.solicitacao)) tirados.push(base);
        continue;
      }
      if (p.insId) escolhidos.push({ ...base, insId: p.insId, ins: instrutores.get(p.insId) ?? null });
      if (prioridade && Number.isInteger(p.pr) && p.pr !== PRIORIDADE_PADRAO) prioridades.push({ ...base, naTela: prioridadeNaTela(p.pr) });
      if (!agendado) continue;
      const voo = porChave.get(fKey);
      const unidade = voo ? out.filter(o => unidadeDoVoo(o) === unidadeDoVoo(voo)) : [];
      const turma = unidade.length > 1;
      if (turma && turmas.has(unidadeDoVoo(voo))) continue;
      if (turma) turmas.add(unidadeDoVoo(voo));
      const conflito = unidade.some(o => Boolean(o.conflito && o.conflito.length));
      const travado = porQueNaoSolta({ voo, unidade, pino, aprovada: Boolean(estado.aprovacao), conflito, fStatus });
      const { a, b, r } = voo || pino;
      agendados.push({ ...base, a, b, r, ins: voo ? voo.ins : null, turma, conflito, solta: !travado, travado });
    }
  }
  const fechamentos = rotuloDosFechamentos(fechamentosDoEstado(estado));
  const pelaAprovacao = o => fixos[o.fKey] && !fixos[o.fKey].agendado && !fixos[o.fKey].escolhido && !fixoPeloStatus(o.fKey, fStatus);
  return {
    fechamentos, agendados, escolhidos, prioridades, tirados,
    peloStatus: out.filter(o => fixos[o.fKey] && fixoPeloStatus(o.fKey, fStatus)).length,
    pelaAprovacao: estado.aprovacao ? out.filter(pelaAprovacao).length : 0,
    doOperador: fechamentos.length + agendados.length + escolhidos.length + prioridades.length + tirados.length
  };
}
