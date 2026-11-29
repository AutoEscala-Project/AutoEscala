// As telas do app, sem DOM: o nome de cada uma (o mesmo na navegação e no título), a etapa da linha ou o grupo dela, quem a
// vê, a tela e a data da abertura, o endereço (#/<tela>[/<item>]) e as preferências do trilho e da linha
import { ehDomingo } from './agenda.js';
import { dataIsoValida, somarDias } from './format.js';

const TODOS = ['operador', 'administrador', 'gestor', 'secretaria'];
const SEM_SECRETARIA = ['operador', 'administrador', 'gestor'];

// rotulo: a palavra da navegação, igual ao título da tela. secao: a <section> da tela, quando não é 's-<id>'; item: o lugar
// que a tela abre sem item no endereço (Aprovar mostra a aprovação na Escala até ter a tela dela). grupo: 'escala' (as
// etapas, embaixo do topo), 'navegacao' (um link da navegação do topo), 'topo' e 'conta' (as ferramentas do topo)
export const TELAS = {
  age: { rotulo: 'Pedidos', estagio: 'pedidos', grupo: 'escala', perfis: TODOS },
  proc: { rotulo: 'Processamento', estagio: 'processamento', grupo: 'escala', perfis: SEM_SECRETARIA },
  esc: { rotulo: 'Escala', estagio: 'escala', grupo: 'escala', perfis: TODOS },
  apr: { rotulo: 'Aprovar', estagio: 'aprovar', grupo: 'escala', perfis: TODOS, secao: 's-esc', item: 'aprovacao' },
  alu: { rotulo: 'Alunos', grupo: 'navegacao', perfis: TODOS },
  ins: { rotulo: 'INVAs', grupo: 'navegacao', perfis: TODOS },
  rec: { rotulo: 'Recursos', grupo: 'navegacao', perfis: SEM_SECRETARIA },
  cur: { rotulo: 'Cursos', grupo: 'navegacao', perfis: TODOS },
  rod: { rotulo: 'Rodízio', grupo: 'navegacao', perfis: SEM_SECRETARIA },
  analise: { rotulo: 'Análise', grupo: 'navegacao', perfis: SEM_SECRETARIA },
  manual: { rotulo: 'Manual', grupo: 'topo', perfis: TODOS },
  conta: { rotulo: 'Minha conta', grupo: 'conta', perfis: TODOS, soCompartilhado: true }
};

// Os endereços de antes que continuam abrindo a tela de hoje: o #/bi (o BI virou a Análise, linha-fix-polimento-da-tela)
const ENDERECOS_DE_ANTES = { bi: 'analise' };

// As quatro etapas da linha, na ordem ("etapa" já é a missão do curso)
export const ESTAGIOS = ['pedidos', 'processamento', 'escala', 'aprovar'];

// A Escala da navegação do topo: as telas das quatro etapas (a linha de produção aparece só nelas)
export const ehDaEscala = tela => Object.hasOwn(TELAS, tela) && TELAS[tela].grupo === 'escala';

// O perfil da conta; null no modo local, que vê todas as telas menos a conta (que só existe com o servidor)
export function podeVer(tela, perfil) {
  const t = Object.hasOwn(TELAS, tela) ? TELAS[tela] : null;
  if (!t) return false;
  if (perfil === null || perfil === undefined) return !t.soCompartilhado;
  return t.perfis.includes(perfil);
}

export const telaDeAbertura = perfil => (perfil === 'secretaria' ? 'age' : 'esc');

// A data da abertura: a do link vale para todos (um domingo abre a segunda; uma data que não existe, amanhã, com o aviso);
// sem link, a Secretaria abre na primeira data que ainda aceita pedidos e os outros amanhã
export function dataDeAbertura({ pedida, perfil, amanha, primeiraAberta }) {
  if (pedida !== null && pedida !== undefined && pedida !== '') {
    if (!dataIsoValida(pedida)) return { data: amanha, aviso: 'invalida' };
    return ehDomingo(pedida) ? { data: somarDias(pedida, 1), aviso: 'domingo' } : { data: pedida, aviso: null };
  }
  return { data: perfil === 'secretaria' && primeiraAberta ? primeiraAberta : amanha, aviso: null };
}

// O item do endereço: um id, uma matrícula, um lugar da tela; nunca um nome (sem espaço nem acento), até 40 caracteres
const ITEM = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,39}$/;

// '#/alu/1012' → { tela: 'alu', item: '1012' }; '#/apr' → { tela: 'apr', item: null }; o que não é uma tela → null (a volta
// do login do Supabase, por exemplo, nunca começa com '#/')
export function destinoDoEndereco(hash) {
  if (typeof hash !== 'string' || !hash.startsWith('#/')) return null;
  const partes = hash.slice(2).split('/');
  if (partes.length > 2) return null;
  const [pedida, item = null] = partes;
  const tela = Object.hasOwn(ENDERECOS_DE_ANTES, pedida) ? ENDERECOS_DE_ANTES[pedida] : pedida;
  if (!Object.hasOwn(TELAS, tela)) return null;
  if (item !== null && !ITEM.test(item)) return null;
  return { tela, item };
}

export const enderecoDoDestino = ({ tela, item = null }) => `#/${tela}${item ? `/${item}` : ''}`;

// A linha abre com as tarefas só quando cabe numa fileira e a janela é alta o bastante
export const linhaAbertaPorPadrao = (larguraDaLinha, alturaDaJanela) => larguraDaLinha >= 1540 && alturaDaJanela >= 760;

// O que está guardado em acpm_trilho (linha-fix-escala-sem-caixas): { calendario?: 'aberto' | 'recolhido', avisos?:
// 'abertos' | 'recolhidos' }; qualquer outra coisa (também o "Fixar ao lado" de antes, por largura) é nada
const VALORES_DO_TRILHO = { calendario: ['aberto', 'recolhido'], avisos: ['abertos', 'recolhidos'] };
export function lerPreferencias(texto) {
  try {
    const valor = JSON.parse(texto);
    if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return {};
    const lidas = {};
    for (const [campo, aceitos] of Object.entries(VALORES_DO_TRILHO)) {
      if (valor[campo] === undefined) continue;
      if (!aceitos.includes(valor[campo])) return {};
      lidas[campo] = valor[campo];
    }
    return lidas;
  } catch {
    return {};
  }
}
