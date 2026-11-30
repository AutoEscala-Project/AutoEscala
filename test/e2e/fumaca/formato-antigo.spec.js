// Fumaça (13): dados de um formato antigo abrem certo e continuam a servir. No modo local, o documento único da v1 (acpm2:
// sete janelas, as missões com os nomes de antes, os níveis A01–A09 sem as habilitações, os simuladores com os nomes
// antigos); no compartilhado, os documentos por data sem a versão do formato (a primeira versão do banco), que o primeiro
// Operador regrava no formato de agora. Nos dois, a escala sai, as invariantes valem, e o dia de operação segue: um
// pedido novo entra (no compartilhado, o da Secretaria, com "Atualizar a escala" do Operador), e a data é aprovada
import {
  test, expect, irPara, abrir, appPronto, abrirEscala, registrarPedido, aprovar, atualizarAEscala, situacaoNoProcessamento, linhaDaLista
} from '../fixtures.js';
import { avisosDoApp, lerVoos } from '../telas/operacao.js';
import { criarSupabaseFalso, documentosFase3 } from '../supabase-falso.js';
import { DIA, CONTAS, mundo, abrirConta, fecharContas, fonteLocal, fonteDoServidor, comHistorico, conferirInvariantes, contarGravacoesLocais } from './mundo.js';
import { estadoSintetico, FROTA } from '../../helpers/estado.js';
import { aluno } from '../../helpers/montar.js';

// Os testes de fumaça percorrem um dia inteiro: o dobro do tempo padrão de cada teste
test.describe.configure({ timeout: 60_000 });

// O documento da v1: 40 INVAs com o nível (sem as habilitações) e a disponibilidade em sete janelas, 24 alunos com as
// missões de antes nas sete janelas (0 a 6), a frota com os simuladores de nomes antigos
const MISSOES_DA_V1 = [
  { mis: 'PP Local', eq: 'C152' }, { mis: 'PP Navegação (>27nm)', eq: 'C152', nb: 2 }, { mis: 'PC Visual', eq: 'C172' },
  { mis: 'Multi', eq: 'PA-34', nb: 2 }, { mis: 'Simulador', eq: 'Sim. Mono', nb: 2 }, { mis: 'TGL', eq: 'C152' }
];
function documentoDaV1() {
  const ins = estadoSintetico().ins.map(({ hab, ...x }) => ({ ...x, aw: Array(7).fill(true) }));
  const stu = Array.from({ length: 24 }, (_, i) => aluno(1000 + i, { ...MISSOES_DA_V1[i % MISSOES_DA_V1.length], p1: i % 6, p2: (i + 2) % 6, ss: 1 }, { kg: 55 + ((i * 13) % 41) }));
  const av = Object.fromEntries(FROTA.map(r => [r.replace('SIM-MONO-A', 'SIM-MONO-1').replace('SIM-MONO-C', 'SIM-MONO-2').replace('SIM-MLTE-E', 'SIM-MULTI-1').replace('SIM-MLTE-D', 'SIM-MULTI-2'), true]));
  return { win: Array(7).fill(true), lim: {}, av, nid: 1024, ins, stu, fStatus: {} };
}

test.describe('Fumaça: os dados de um formato antigo', () => {
  test('(13) local: o documento da v1 (acpm2) abre com a escala dos 24 alunos, e o dia segue (um pedido novo, a aprovação)', async ({ page }) => {
    await page.addInitScript(json => { if (!localStorage.getItem('acpm2') && !localStorage.getItem('acpm4_cadastro')) localStorage.setItem('acpm2', json); }, JSON.stringify(documentoDaV1()));
    await contarGravacoesLocais(page);
    await abrir(page);
    await abrirEscala(page);
    const fonte = fonteLocal(page);
    const voos = await lerVoos(page);
    // Cada um dos 24 alunos voa a missão dele (uma linha cada); as missões de antes viram as de agora, nos aviões, e os
    // simuladores com os nomes novos
    expect(voos.map(v => v.aluno).sort()).toEqual(Array.from({ length: 24 }, (_, i) => `Aluno ${1000 + i}`));
    expect(new Set(voos.map(v => v.missao.split(' ')[0]))).toEqual(new Set(['Voo', 'Navegação', 'Multimotor', 'Simulador']));
    expect(voos.filter(v => v.missao === 'Simulador').every(v => /^SIM-MONO-[AC]$/.test(v.recurso))).toBe(true);
    // O cadastro foi regravado no formato de agora (as habilitações no lugar do nível)
    await expect.poll(async () => (await fonte.cadastro())?.ins?.[8]?.hab?.length || 0).toBeGreaterThan(0);
    // O dia segue: um pedido novo entra, e a data é aprovada
    await irPara(page, 'age');
    await comHistorico(fonte, () => registrarPedido(page, { aluno: 'Aluno 1023', missao: 'Voo Local', horario: '16:20' }));
    await expect(avisosDoApp(page)).toContainText('Pedido registrado');
    await abrirEscala(page);
    await comHistorico(fonte, () => aprovar(page));
    await conferirInvariantes(page, fonte);
    // Recarregada, a escala aprovada é a mesma
    const aprovados = (await lerVoos(page)).map(v => `${v.aluno} ${v.inicio} ${v.recurso} ${v.instrutor}`);
    await page.reload();
    await appPronto(page);
    expect((await lerVoos(page)).map(v => `${v.aluno} ${v.inicio} ${v.recurso} ${v.instrutor}`)).toEqual(aprovados);
  });

  test('(13) compartilhado: os documentos por data sem a versão do formato abrem; o Operador os regrava e o dia segue', async ({ browser }) => {
    // 30 alunos com a demanda no dia (a v1 não tinha a agenda), os 40 INVAs e a frota
    const estado = mundo({ alunos: 30, extra: e => e.stu.forEach((s, i) => Object.assign(s, { fly: i < 24, ...MISSOES_DA_V1[i % MISSOES_DA_V1.length], mis: ['Voo Local', 'Navegação', 'Voo Local', 'Multimotor', 'Simulador', 'Voo Local'][i % 6], p1: [390, 500, 610, 690, 760, 820][i % 6], p2: -1, nb: MISSOES_DA_V1[i % 6].nb || 1 })) });
    const servidor = criarSupabaseFalso(documentosFase3(estado, DIA));
    expect(servidor.banco.get('cadastro').conteudo.esquema).toBeUndefined();
    const fonte = fonteDoServidor(servidor);
    const operador = await abrirConta(browser, servidor, CONTAS.operador);
    const o = operador.page;
    // A escala dos 24 alunos com demanda (uma linha cada), sem os seis sem demanda
    const voos = await lerVoos(o);
    expect(voos.map(v => v.aluno).sort()).toEqual(Array.from({ length: 24 }, (_, i) => `Aluno ${1000 + i}`));
    // Regravados no formato de agora
    await expect.poll(() => typeof servidor.dias.get(DIA).conteudo.esquema).toBe('number');
    expect(typeof servidor.banco.get('cadastro').conteudo.esquema).toBe('number');
    await conferirInvariantes(o, fonte);
    // O dia segue: a Secretaria registra (sem aprovação: Pedro, 30/11), o Operador põe o pedido na escala e aprova a data
    const secretaria = await abrirConta(browser, servidor, CONTAS.secretaria);
    await registrarPedido(secretaria.page, { aluno: 'Aluno 1026', horario: '14:30' });
    await expect(avisosDoApp(secretaria.page)).toContainText('Pedido registrado');
    // O Operador vê o pedido novo em até um minuto (a vigia) e "Atualizar a escala" o põe na escala regravada
    await irPara(o, 'age');
    await o.clock.runFor(60_000);
    await expect(linhaDaLista(o, servidor.solicitacoes.at(-1).id)).toBeVisible();
    await comHistorico(fonte, () => atualizarAEscala(o));
    await expect(situacaoNoProcessamento(o, 'Aluno 1026')).toHaveText(/^Na escala 14:30/);
    expect(servidor.solicitacoes.at(-1).aprovada_por ?? null).toBeNull();
    await irPara(o, 'proc');
    await expect(situacaoNoProcessamento(o, 'Aluno 1026')).toHaveText(/^Na escala 14:30/);
    await abrirEscala(o);
    await comHistorico(fonte, () => aprovar(o));
    await conferirInvariantes(o, fonte);
    await fecharContas(secretaria, operador);
  });
});
