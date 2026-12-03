// O RAB de um avião em Recursos (js/rab.js): a etiqueta da linha e o que o detalhe mostra, a partir das seções que a
// rab-api devolve no POST /frota (o formato dela, com os textos reais dos alertas).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { alertaDoRab, camposDoRab, alertasDoRabHtml, textoDoErroDoRab, fonteDoRab } from '../../js/rab.js';

const validade = (iso, dias, anotacao = null) => ({ validade: iso, vencido: iso ? dias < 0 : null, diasRestantes: iso ? dias : null, anotacao });
const SEM_TAXI = { codigo: 'SEM_TAXI_AEREO', nivel: 'info', mensagem: 'Não pode operar táxi-aéreo (RBAC 135): nenhum operador autorizado, configurada para RBAC 91.' };

// O PR-BTB como a rab-api devolve (02/12/2026)
const PRBTB = {
  ok: true, matricula: 'PR-BTB', fabricante: 'CESSNA AIRCRAFT', modelo: '152', numeroDeSerie: '15282381', tipoIcao: 'C152',
  aeronavegavel: true,
  situacaoAeronavegabilidade: { codigo: 'N', descricao: 'SITUAÇÃO NORMAL', normal: true, motivos: [] },
  cva: validade('2027-04-06', 125),
  ca: { tipo: 'CA PADRAO', ...validade('2027-04-06', 125) },
  matriculaCancelada: null, configuradaPara: 'RBAC 91', tipoOperador: 'PRIVADO',
  autorizacoes: { taxiAereo: false, regular135: false, rbac121: false, regular121: false, sae: false, instrucao141: true },
  aptaTaxiAereo: false, conferenciaTaxiAereo: null, alertas: [SEM_TAXI]
};

const com = (mudancas) => ({ ...PRBTB, ...mudancas });

describe('RAB: a etiqueta da linha', () => {
  it('em dia: nada (o aviso de táxi-aéreo é informativo)', () => {
    assert.equal(alertaDoRab(PRBTB), null);
    assert.equal(alertaDoRab(undefined), null);
  });

  it('o primeiro alerta que pede ação, com a frase da rab-api no rótulo', () => {
    const vencendo = com({ cva: validade('2026-12-04', 2), alertas: [{ codigo: 'CVA_VENCENDO', nivel: 'atencao', mensagem: 'CVA vence em 04/12/2026 (faltam 2 dias).' }, SEM_TAXI] });
    assert.deepEqual(alertaDoRab(vencendo), { texto: 'CVA em 2 dias', rotulo: 'CVA vence em 04/12/2026 (faltam 2 dias).' });
    const hoje = com({ cva: validade('2026-12-02', 0), alertas: [{ codigo: 'CVA_VENCENDO', nivel: 'atencao', mensagem: 'CVA vence em 02/12/2026 (hoje).' }] });
    assert.equal(alertaDoRab(hoje).texto, 'CVA vence hoje');
    const suspenso = com({
      aeronavegavel: false,
      alertas: [
        { codigo: 'SITUACAO_IRREGULAR', nivel: 'critico', mensagem: 'Situação de aeronavegabilidade: CERTIFICADO DE AERONAVEGABILIDADE (C.A) SUSPENSO: CVA vencida.' },
        { codigo: 'CVA_VENCIDO', nivel: 'critico', mensagem: 'CVA vencido em 04/11/2026 (há 28 dias).' }
      ]
    });
    assert.equal(alertaDoRab(suspenso).texto, 'Situação na ANAC');
  });

  it('sem data no RAB: só a falta de data sem anotação vai para a linha', () => {
    assert.equal(alertaDoRab(com({ alertas: [{ codigo: 'CVA_SEM_DATA', nivel: 'atencao', mensagem: 'O RAB não tem a validade do CVA desta aeronave.' }] })).texto, 'Sem CVA no RAB');
    assert.equal(alertaDoRab(com({ alertas: [{ codigo: 'CVA_SEM_DATA', nivel: 'info', mensagem: 'O RAB não tem data de validade do CVA; anota "ABORDO".' }] })), null);
  });

  it('matrícula fora do RAB (404): "Fora do RAB"; matrícula inválida: nada', () => {
    assert.equal(alertaDoRab({ ok: false, matricula: 'PR-XYZ', erro: 'PR-XYZ não está no RAB.', status: 404 }).texto, 'Fora do RAB');
    assert.equal(alertaDoRab({ ok: false, matricula: 'SIM-1', erro: 'Matrícula inválida', status: 400 }), null);
  });
});

describe('RAB: o detalhe', () => {
  it('as linhas do PR-BTB', () => {
    assert.deepEqual(camposDoRab(PRBTB), [
      ['rab-aeronavegavel', 'Aeronavegável', 'Sim'],
      ['rab-situacao', 'Situação', 'SITUAÇÃO NORMAL'],
      ['rab-cva', 'CVA', 'válido até 06/04/2027 (faltam 125 dias)'],
      ['rab-ca', 'CA', 'CA PADRAO · válido até 06/04/2027 (faltam 125 dias)'],
      ['rab-instrucao', 'Instrução (RBAC 141)', 'operador autorizado'],
      ['rab-taxi', 'Táxi-aéreo', 'não (configurado para RBAC 91)'],
      ['rab-modelo', 'No RAB', 'CESSNA AIRCRAFT 152 · nº de série 15282381']
    ]);
  });

  it('vencido, sem data (com e sem anotação), situação com motivos e sem dados', () => {
    const campos = Object.fromEntries(camposDoRab(com({
      aeronavegavel: false,
      situacaoAeronavegabilidade: { codigo: 'S8', descricao: 'CERTIFICADO DE AERONAVEGABILIDADE (C.A) SUSPENSO', normal: false, motivos: ['CVA vencida'] },
      cva: validade('2026-11-04', -28),
      ca: { tipo: null, ...validade(null, null, 'RESRAB') },
      fabricante: null, modelo: null, numeroDeSerie: null
    })).map(([, rotulo, texto]) => [rotulo, texto]));
    assert.equal(campos['Aeronavegável'], 'Não');
    assert.equal(campos['Situação'], 'CERTIFICADO DE AERONAVEGABILIDADE (C.A) SUSPENSO: CVA vencida');
    assert.equal(campos.CVA, 'vencido em 04/11/2026 (há 28 dias)');
    assert.equal(campos.CA, 'sem data no RAB (anota “RESRAB”)');
    assert.equal(campos['No RAB'], 'sem dados da aeronave');
    assert.equal(camposDoRab(com({ situacaoAeronavegabilidade: { codigo: 'R', descricao: null, normal: false, motivos: [] }, cva: validade(null) }))[2][2], 'sem data no RAB');
    assert.equal(camposDoRab(com({ situacaoAeronavegabilidade: { codigo: 'R', descricao: null, normal: false, motivos: [] } }))[1][2], 'sem situação publicada (código “R”)');
  });

  it('os alertas, do mais grave ao informativo, escapados e sem o do táxi-aéreo', () => {
    assert.equal(alertasDoRabHtml(PRBTB), '');
    const html = alertasDoRabHtml(com({
      alertas: [
        { codigo: 'CVA_SEM_DATA', nivel: 'info', mensagem: 'anota "ABORDO"' },
        { codigo: 'CVA_VENCENDO', nivel: 'atencao', mensagem: 'CVA <logo>' },
        { codigo: 'CVA_VENCIDO', nivel: 'critico', mensagem: 'CVA vencido' },
        SEM_TAXI
      ]
    }));
    assert.equal(html, '<ul class="rab-alertas"><li class="critico">CVA vencido</li><li class="atencao">CVA &lt;logo&gt;</li><li class="info">anota &quot;ABORDO&quot;</li></ul>');
  });

  it('o erro da consulta e a fonte', () => {
    assert.match(textoDoErroDoRab({ code: 'tempo' }), /não respondeu a tempo/);
    assert.match(textoDoErroDoRab({ code: 'conexao' }), /Sem conexão/);
    assert.equal(textoDoErroDoRab({ code: '503', status: 503, texto: 'A base do RAB ainda não foi carregada.' }), 'A base do RAB ainda não foi carregada.');
    assert.equal(textoDoErroDoRab({ code: '500', status: 500, texto: '' }), 'O RAB está indisponível agora (500). Tente de novo em instantes.');
    assert.equal(fonteDoRab('2026-12-02'), 'Dados abertos do RAB de 02/12/2026');
    assert.equal(fonteDoRab(''), 'Dados abertos do RAB');
  });
});
