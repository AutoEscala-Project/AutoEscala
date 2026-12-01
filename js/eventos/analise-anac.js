// "ANAC e CIV" no detalhe de um aluno (js/views/analise-anac.js): a CIV arrastada para a seção ou escolhida em "Escolher
// arquivo" (o campo #anac-arquivo, fora do detalhe: o redesenho com a janela do sistema aberta não perde a escolha), o ✕ que
// a tira, o curso homologado, a licença mostrada e "Analisar" (o envio do formulário). Os ouvintes ficam no documento, para qualquer formulário
// [data-anac]. Um arquivo solto fora da seção não abre no navegador (a página com o que se fazia não se perde). Importado
// uma vez, por js/main.js
import { stuBy } from '../state.js';
import { escolherArquivo, tirarArquivo, escolherCurso, escolherLicenca, analisar } from '../views/analise-anac.js';

const daAnalise = el => {
  const form = el instanceof Element && el.closest('form[data-anac]');
  if (!form) return null;
  const [tipo, id] = form.dataset.anac.split(':');
  return { tipo, id: +id, form };
};
const comArquivos = e => Boolean(e.dataTransfer && [...e.dataTransfer.types].includes('Files'));

// O campo do arquivo: a escolha vai para o aluno que o abriu (data-para), e o campo fica vazio (a mesma CIV escolhida de
// novo também conta)
document.addEventListener('change', e => {
  const alvo = e.target;
  if (!(alvo instanceof Element)) return;
  if (alvo.id === 'anac-arquivo') {
    const [tipo, id] = (alvo.dataset.para || '').split(':');
    const [arquivo] = alvo.files || [];
    alvo.value = '';
    if (tipo && id) escolherArquivo(tipo, +id, arquivo);
    return;
  }
  if (alvo.matches('[data-anac-licenca]')) {
    const quem = daAnalise(alvo);
    if (quem) escolherLicenca(quem.tipo, quem.id, alvo.value);
    return;
  }
  if (!alvo.matches('[data-anac-curso]')) return;
  const quem = daAnalise(alvo);
  if (quem) escolherCurso(quem.tipo, quem.id, alvo.value);
});

document.addEventListener('click', e => {
  if (!(e.target instanceof Element)) return;
  // "Escolher arquivo", "Trocar" ou um clique na área de soltar: abre o campo do arquivo, marcado com o aluno
  const escolher = e.target.closest('[data-anac-escolher], [data-anac-soltar]');
  if (escolher) {
    const quem = daAnalise(escolher);
    const campo = document.getElementById('anac-arquivo');
    if (!quem || !campo || quem.form.querySelector('[data-anac-escolher]:disabled')) return;
    campo.dataset.para = quem.form.dataset.anac;
    campo.click();
    return;
  }
  const botao = e.target.closest('[data-anac-tirar]');
  if (!botao) return;
  const quem = daAnalise(botao);
  if (!quem) return;
  const lugar = quem.form.dataset.anac;
  tirarArquivo(quem.tipo, quem.id);
  // O ✕ sumiu: o foco vai para "Escolher arquivo"
  const escolherDeNovo = document.querySelector(`form[data-anac="${lugar}"] [data-anac-escolher]`);
  if (escolherDeNovo) escolherDeNovo.focus();
});

document.addEventListener('submit', e => {
  if (!(e.target instanceof Element) || !e.target.matches('form[data-anac]')) return;
  e.preventDefault();
  const quem = daAnalise(e.target);
  if (!quem) return;
  const aluno = quem.tipo === 'aluno' ? stuBy(quem.id) : null;
  analisar(quem.tipo, quem.id, aluno && aluno.curso ? aluno.curso : '');
});

// Arrastar: a seção inteira recebe o arquivo (e se acende enquanto ele está em cima); fora dela, o arquivo solto é ignorado
const acender = (form, sim) => form.classList.toggle('arrastando', sim);
document.addEventListener('dragover', e => {
  if (!comArquivos(e)) return;
  e.preventDefault();
  const quem = daAnalise(e.target);
  const desligado = quem && quem.form.querySelector('[data-anac-escolher]:disabled');
  e.dataTransfer.dropEffect = quem && !desligado ? 'copy' : 'none';
  if (quem && !desligado) acender(quem.form, true);
});
document.addEventListener('dragleave', e => {
  const quem = daAnalise(e.target);
  if (quem && !(e.relatedTarget instanceof Node && quem.form.contains(e.relatedTarget))) acender(quem.form, false);
});
document.addEventListener('drop', e => {
  if (!comArquivos(e)) return;
  e.preventDefault();
  const quem = daAnalise(e.target);
  if (!quem) return;
  acender(quem.form, false);
  if (quem.form.querySelector('[data-anac-escolher]:disabled')) return;
  const [arquivo] = e.dataTransfer.files || [];
  escolherArquivo(quem.tipo, quem.id, arquivo);
});
