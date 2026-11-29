// As entradas da Escala (H; a tela em js/views/restricoes-da-data.js): abrir e fechar os painéis, "Soltar" (só na escala não
// aprovada, d34) e "Automático". Na escala não aprovada, os dois perguntam antes (#dlg-refazer, R6); na aprovada, "Automático"
// tira só a escolha, sem o motor (F1g). A confirmação lê tudo de novo: a data ou a escala podem ter mudado com a pergunta
// aberta. O aviso de que deu certo espera a gravação (avisarSeGravou). Importado por js/eventos/escala.js (js/main.js é congelado)
import { aindaNaoAbriu, avisarSeGravou, fotoDaEscalaTravada, gravarNaEscala } from '../actions.js';
import { $, showToast } from '../dom.js';
import { fixarNoLugar } from '../fixos.js';
import { hm } from '../format.js';
import { aplicarReparo } from '../reparo.js';
import { escolhasDaUnidade, escolherInstrutor, escolherNosPedidos } from '../instrutor-escolhido.js';
import { S, RES, DATA } from '../state.js';
import { registrarDesenho, redesenharPorNome } from '../redesenho.js';
import { registrarTela } from '../views/telas.js';
import { perguntarAntesDeRefazer } from '../views/dialogo-refazer.js';
import { abrirPainel, mostrarRestricoesDaData, rEntradas, restricoesDaTela, vooDoEscolhidoDecolou } from '../views/restricoes-da-data.js';
import { MOTIVO_DO_PEDIDO_QUE_DECOLOU } from '../processamento.js';
import { aoAcionar } from './registro.js';

registrarDesenho('entradas', rEntradas, { em: ['dados', 'consulta', 'releitura', 'escala', 'perfil'], ordem: 80, comMomento: true });
// #/esc/restricoes-da-data (o aviso do trilho) e o endereço de antes, #/esc/fechamentos: o painel aberto
registrarTela('esc', { aoMostrar: item => (['restricoes-da-data', 'fechamentos'].includes(item) ? mostrarRestricoesDaData() : null) });

for (const id of ['#btn-restricoes-da-data', '#btn-criterios']) {
  $(id).onclick = e => abrirPainel(e.currentTarget, e.currentTarget.getAttribute('aria-expanded') !== 'true');
}

// O foco depois da ação: a linha saiu da lista, e o botão da fileira é o lugar dela
const focarNaFileira = () => $('#btn-restricoes-da-data').focus();
const focarEm = seletor => { const b = document.querySelector(`#restricoes-da-data ${seletor}`); if (b) b.focus(); else focarNaFileira(); };
const daLista = (campo, fKey) => restricoesDaTela()[campo].find(x => x.fKey === fKey);

aoAcionar('soltar-voo', b => {
  const { fkey } = b.dataset, data = DATA;
  const x = daLista('agendados', fkey);
  if (!x || !x.solta) return;
  const quem = x.turma ? `turma de ${x.mis}` : x.nome;
  const avisos = escolhasDaUnidade(S, RES, fkey).length ? [{ texto: 'O instrutor escolhido deste voo também volta a ser do app.' }] : [];
  perguntarAntesDeRefazer({
    resumo: `${quem}: soltar o voo`, avisos,
    aoDesistir: () => focarEm(`[data-act="soltar-voo"][data-fkey="${CSS.escape(fkey)}"]`),
    aoConfirmar: () => {
      const agora = daLista('agendados', fkey);
      if (DATA !== data || aindaNaoAbriu() || !agora || !agora.solta) { showToast('A escala mudou: nada foi solto.'); return; }
      soltar(fkey, quem);
    }
  });
});
// Como o "Soltar" das Sugestões: o voo (a turma inteira) sai dos fixos, e o instrutor escolhido volta a ser do app
function soltar(fKey, quem) {
  const voo = RES.out.find(o => o.fKey === fKey && !o.trecho);
  const antes = S.fixos || {}, escolhas = escolhasDaUnidade(S, RES, fKey);
  escolherNosPedidos(S, escolhas, null);
  S.fixos = aplicarReparo(antes, RES, fKey, { soltar: true });
  const sairam = Object.keys(antes).filter(k => !Object.hasOwn(S.fixos, k));
  if (!gravarNaEscala(null, 'mod', `Voo solto: ${quem} (${hm(voo.a)}–${hm(voo.b)}): o app escolhe de novo o horário, o recurso e o instrutor`, {
    kind: 'restaurarFixos', fixos: Object.fromEntries(sairam.map(k => [k, antes[k]])), ...(escolhas.length ? { pedidos: escolhas } : {}), label: '↶ Reverter'
  })) return;
  if (escolhas.length) redesenharPorNome('pedidos-do-dia');
  focarNaFileira();
  avisarSeGravou('Voo solto: o app escalou de novo.');
}

aoAcionar('instrutor-automatico', (b, { id, mid }) => {
  const data = DATA;
  const doPedido = x => x.stuId === id && x.mid === mid;
  const x = restricoesDaTela().escolhidos.find(doPedido);
  if (!x) return;
  // O pedido cujo voo já decolou (B1) não muda: o botão está desligado, e o que chegasse mesmo assim só diz por quê
  const decolou = () => { if (!vooDoEscolhidoDecolou(x)) return false; showToast(MOTIVO_DO_PEDIDO_QUE_DECOLOU); return true; };
  if (decolou()) return;
  const fazer = () => {
    if (DATA !== data || aindaNaoAbriu() || !restricoesDaTela().escolhidos.some(doPedido)) { showToast('A escala mudou: a escolha ficou como estava.'); return; }
    if (decolou()) return;
    automatico(x);
  };
  if (S.aprovacao) { fazer(); return; }
  perguntarAntesDeRefazer({
    resumo: `${x.nome}: ${x.ins || 'instrutor escolhido'} → Automático`, aoConfirmar: fazer,
    aoDesistir: () => focarEm(`[data-act="instrutor-automatico"][data-id="${id}"][data-mid="${mid}"]`)
  });
});
// Como o "Automático" da lista do instrutor, na Escala (F1g: na aprovada, o voo fica fixo onde está, com o instrutor dele)
function automatico({ stuId, mid, nome }) {
  const foto = fotoDaEscalaTravada();
  const voo = RES.out.find(o => o.stuId === stuId && (o.mid || 0) === mid && !o.trecho) || null;
  if (foto && voo) S.fixos = fixarNoLugar(S.fixos, RES, RES.out.filter(o => o.fKey === voo.fKey || (voo.classKey && o.classKey === voo.classKey)).map(o => o.fKey));
  const { antes, alunos } = escolherInstrutor(S, RES, { stuId, mid }, null, { noLugar: true });
  const quem = alunos > 1 ? `turma de ${voo.mis}` : nome;
  if (!gravarNaEscala(foto, 'mod', `Instrutor de ${quem}${voo ? ` (${hm(voo.a)}–${hm(voo.b)})` : ''}: automático`, { kind: 'restaurarEscolha', ...antes, label: '↶ Reverter' })) return;
  redesenharPorNome('pedidos-do-dia');
  focarNaFileira();
  avisarSeGravou(foto ? 'A escolha do instrutor saiu do pedido; o voo continua com ele (a escala está aprovada).' : 'O app volta a escolher o instrutor deste voo.');
}
