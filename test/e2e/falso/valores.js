// Os valores por hora do servidor falso (test/e2e/supabase-falso.js): a tabela valores_por_hora e as funções le_valores e
// salvar_valores, com as regras do banco (a migração 20261202100000_valores_por_hora; a da gravação é a de js/valor.js, a
// mesma do modo local). O Administrador e o Gestor leem; só o Administrador grava, tudo ou nada; ninguém lê nem grava a
// tabela direto. Os valores são inventados (os dos testes)
import { recusaDosValores } from '../../../js/valor.js';

const PERFIS_QUE_LEEM = ['administrador', 'gestor'];
const le = conta => Boolean(conta && PERFIS_QUE_LEEM.includes(conta.perfil));
const grava = conta => Boolean(conta && conta.perfil === 'administrador');

// agora: o relógio do servidor; iniciais: as linhas já gravadas ({ tipo, alvo, atividade, centavos, vale_de, … }). ler e
// salvar devolvem [status, corpo]
export function criarValores({ agora, iniciais = [] }) {
  const valores = iniciais.map((v, i) => ({ id: i + 1, atividade: null, registrado_em: agora.toISOString(), registrado_por: 'Admin de Teste', ...v }));

  function ler(conta) {
    if (!le(conta)) return [403, { code: '42501', message: 'somente o Administrador e o Gestor leem os valores por hora' }];
    return [200, valores.map(v => ({ ...v }))];
  }

  function salvar(args, conta) {
    if (!grava(conta)) return [403, { code: '42501', message: 'somente o Administrador grava os valores por hora' }];
    const recusa = recusaDosValores(args.p_valores);
    if (recusa) return [400, { code: recusa.code, message: recusa.mensagem, hint: recusa.campo }];
    for (const v of args.p_valores) {
      valores.push({ id: valores.length + 1, tipo: v.tipo, alvo: v.alvo, atividade: v.atividade ?? null, centavos: v.centavos, vale_de: v.vale_de, registrado_em: agora.toISOString(), registrado_por: conta.nome });
    }
    return [200, args.p_valores.length];
  }

  return { valores, ler, salvar };
}
