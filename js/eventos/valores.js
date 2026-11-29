// O dinheiro da Análise (js/views/valores.js, com a funcionalidade 'valores'): o mês da conta (anterior e seguinte), o
// painel "Valores por hora" (digitar, acrescentar um valor próprio de INVA, salvar, ver os anteriores) e a leitura ao abrir
// a Análise. Importado por
// js/eventos/bi.js, o módulo da tela (js/main.js é congelado). Os eventos ficam no documento: com a funcionalidade
// desligada, o bloco #valores sai da página e nada daqui acontece
import { acrescentarValorProprio, alternarAnteriores, carregarValores, digitarValor, mudarMesDaConta, podeVerValores, salvarValores } from '../views/valores.js';

const doPainel = e => e.target instanceof Element && e.target.closest('#valores-painel');

// O mês da conta: o anterior e o seguinte (o seguinte, até o de hoje)
document.addEventListener('click', e => {
  const botao = e.target instanceof Element && e.target.closest('#valor-mes-anterior, #valor-mes-seguinte');
  if (botao && !botao.disabled) mudarMesDaConta(botao.id === 'valor-mes-anterior' ? -1 : 1, botao.id);
});

// O que é digitado fica guardado até salvar (o campo de reais e a data; o Encerrar trava o campo de reais da linha)
document.addEventListener('input', e => {
  if (!doPainel(e) || !e.target.dataset.campo || e.target.type === 'checkbox') return;
  digitarValor(e.target.closest('tr').dataset.valor, e.target.dataset.campo, e.target.value);
});
document.addEventListener('change', e => {
  if (!doPainel(e) || e.target.dataset.campo !== 'encerrar') return;
  digitarValor(e.target.closest('tr').dataset.valor, 'encerrar', e.target.checked);
  const reais = e.target.closest('tr').querySelector('[data-campo="reais"]');
  if (reais) reais.disabled = e.target.checked;
});
document.addEventListener('click', e => {
  if (!doPainel(e)) return;
  const botao = e.target.closest('button');
  if (!botao) return;
  if (botao.id === 'valores-salvar') salvarValores();
  else if (botao.id === 'valores-ver-anteriores') alternarAnteriores();
  else if (botao.id === 'valores-acrescentar') acrescentarValorProprio(Number(document.getElementById('valores-inva').value), document.getElementById('valores-atividade').value);
});
// Enter num campo do painel salva (como num formulário)
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && doPainel(e) && e.target.matches('input.valor-campo')) {
    e.preventDefault();
    salvarValores();
  }
});

// Ao abrir a Análise: só quem vê o dinheiro lê os valores (os outros, nenhuma chamada)
export function aoMostrarValores() {
  if (podeVerValores()) carregarValores();
}
