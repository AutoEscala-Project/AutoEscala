// Os casos da gravação dos valores por hora (a migração 20261202100000_valores_por_hora, o issue #116), os mesmos no banco
// e nas cópias da regra dele em JavaScript:
// - no banco, cada caso é uma verificação de supabase/tests/database/valores.test.sql, com o nome do caso na descrição
//   (test/unit/espelho-do-banco.test.js confere);
// - no app, a regra pura (js/valor.js, recusaDosValores), o modo local (js/backends/local.js) e o servidor falso dos testes
//   de ponta a ponta (test/e2e/falso/valores.js) recebem os mesmos valores.
// Aceito: a lista é gravada inteira (uma linha por valor). Recusado: o código do erro e o campo (a dica do servidor), e
// nada é gravado (a recusa de um desfaz a gravação inteira).
// Os valores são todos inventados: nenhum custo de verdade entra nos testes.

const valor = (outros = {}) => ({ tipo: 'recurso', alvo: 'PR-ABC', atividade: null, centavos: 30000, vale_de: '2026-11-01', ...outros });
const inva = (outros = {}) => valor({ tipo: 'inva', alvo: '*', atividade: 'voo', centavos: 8000, ...outros });
const recusa = campo => ({ erro: { code: '22023', campo } });

export const CASOS_DOS_VALORES = [
  { nome: 'valores: grava o custo por hora de um recurso', valores: [valor()] },
  { nome: 'valores: grava o padrão do INVA por atividade e o valor próprio de um INVA', valores: [inva(), inva({ atividade: 'simulador', centavos: 6000 }), inva({ alvo: '7', atividade: 'ground', centavos: 5000 })] },
  { nome: 'valores: a Sala Ground é um recurso', valores: [valor({ alvo: 'SALA-GROUND', centavos: 2000 })] },
  { nome: 'valores: zero é um valor', valores: [valor({ centavos: 0 })] },
  { nome: 'valores: sem centavos (null) encerra o valor', valores: [valor({ centavos: null, vale_de: '2026-12-01' })] },
  { nome: 'valores: R$ 100.000,00 por hora é o limite', valores: [valor({ centavos: 10000000 })] },
  { nome: 'valores: a lista vazia é recusada', valores: [], ...recusa('valores') },
  { nome: 'valores: mais de 200 de uma vez é recusado', valores: Array.from({ length: 201 }, () => valor()), ...recusa('valores') },
  { nome: 'valores: um valor que não é um objeto é recusado', valores: ['PR-ABC'], ...recusa('valores') },
  { nome: 'valores: a receita ainda não é gravada', valores: [valor({ tipo: 'receita', alvo: 'C152' })], ...recusa('tipo') },
  { nome: 'valores: um tipo desconhecido é recusado', valores: [valor({ tipo: 'margem' })], ...recusa('tipo') },
  { nome: 'valores: uma matrícula inválida é recusada', valores: [valor({ alvo: 'pr abc' })], ...recusa('alvo') },
  { nome: 'valores: o INVA pelo nome, e não pelo id, é recusado', valores: [inva({ alvo: 'Instrutor 07' })], ...recusa('alvo') },
  { nome: 'valores: o INVA sem atividade é recusado', valores: [inva({ atividade: null })], ...recusa('atividade') },
  { nome: 'valores: uma atividade desconhecida é recusada', valores: [inva({ atividade: 'aula' })], ...recusa('atividade') },
  { nome: 'valores: o recurso com atividade é recusado', valores: [valor({ atividade: 'voo' })], ...recusa('atividade') },
  { nome: 'valores: sem a chave centavos é recusado', valores: [(({ centavos, ...resto }) => resto)(valor())], ...recusa('centavos') },
  { nome: 'valores: centavos negativos são recusados', valores: [valor({ centavos: -1 })], ...recusa('centavos') },
  { nome: 'valores: mais de R$ 100.000,00 por hora é recusado', valores: [valor({ centavos: 10000001 })], ...recusa('centavos') },
  { nome: 'valores: centavos com fração são recusados', valores: [valor({ centavos: 100.5 })], ...recusa('centavos') },
  { nome: 'valores: centavos em texto são recusados', valores: [valor({ centavos: '30000' })], ...recusa('centavos') },
  { nome: 'valores: uma data que não existe é recusada', valores: [valor({ vale_de: '2026-02-30' })], ...recusa('vale_de') },
  { nome: 'valores: a data fora do formato é recusada', valores: [valor({ vale_de: '01/11/2026' })], ...recusa('vale_de') },
  { nome: 'valores: a data antes de 2020 é recusada', valores: [valor({ vale_de: '2019-12-31' })], ...recusa('vale_de') },
  { nome: 'valores: a recusa de um desfaz a gravação inteira', valores: [valor(), valor({ alvo: 'pr abc' })], ...recusa('alvo') }
];

// Quem lê e quem grava: o Administrador lê e grava; o Gestor só lê; o Operador, a Secretaria, a TV da recepção (painel) e a
// conta sem perfil, nada
export const QUEM_LE_E_GRAVA_OS_VALORES = [
  { nome: 'valores: o Administrador lê e grava', perfil: 'administrador', le: true, grava: true },
  { nome: 'valores: o Gestor lê e não grava', perfil: 'gestor', le: true, grava: false },
  { nome: 'valores: o Operador não lê nem grava', perfil: 'operador', le: false, grava: false },
  { nome: 'valores: a Secretaria não lê nem grava', perfil: 'secretaria', le: false, grava: false },
  { nome: 'valores: a TV da recepção não lê nem grava', perfil: 'painel', le: false, grava: false },
  { nome: 'valores: a conta sem perfil não lê nem grava', perfil: null, le: false, grava: false }
];
