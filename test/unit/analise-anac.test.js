// A análise da CIV e a consulta à ANAC de um aluno (js/analise-anac.js): o arquivo aceito, o curso homologado de partida,
// o texto das recusas e o HTML da resposta da civ-api (o POST /summary). Dados fictícios
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TAMANHO_MAXIMO_DA_CIV, erroDoArquivo, cursoHomologadoDe, textoDoErro, resultadoHtml, LICENCAS, TODAS, licencasDaResposta, licencaMostrada } from '../../js/analise-anac.js';

// Uma resposta do /summary no formato da civ-api, com dados inventados
const RESPOSTA = {
  resumo: ['…'],
  pessoa: { nome: 'FULANA DE TAL', dataNascimento: '1990-07-15', fonteDataNascimento: 'ANAC', idade: 36 },
  prontidao: [
    {
      id: 'PPA', jaPossui: false, pronta: false, pendencias: ['…'], vooDeCheque: { encontrado: true, data: '2026-04-20', resultado: null },
      itens: [
        { item: 'experiencia', base: 'CIV', situacao: 'pendente', detalhe: 'Voo solo diurno: faltam 10:00; Instrução em voo noturno: faltam 3:00' },
        { item: 'idade', base: '61.73(a)(1)', situacao: 'ok', detalhe: '36 anos (mínimo 18).' },
        { item: 'exameTeorico', base: '61.77', situacao: 'ok', detalhe: 'Aprovado no exame teórico PP.' }
      ]
    },
    {
      id: 'PCA', jaPossui: false, pronta: null, pendencias: [], vooDeCheque: { encontrado: false, data: null, resultado: null },
      itens: [{ item: 'licencaPrevia', base: '61.93(a)(3)', situacao: 'desconhecido', detalhe: 'Sem a consulta à ANAC.' }]
    },
    { id: 'MLTE', jaPossui: true, pronta: false, pendencias: [], vooDeCheque: null, itens: [] }
  ],
  requisitos: {
    ok: true, resumo: 'Nenhuma licença com os requisitos de experiência atendidos; a mais perto é PPA (29%).', elegivelPara: [],
    licencas: [{ id: 'PPA', nome: 'Piloto Privado — Avião', atendida: false, progresso: 0.286, faltam: [] }],
    voosDeCheque: [{ data: '2026-04-20', habilitacao: 'MNTE', matricula: 'PRXYZ', simulador: false, alvos: ['PPR'], resultado: 'APROVADO' }],
    cursosCiacNaCiv: ['PPA'], avisos: []
  },
  cma: { ok: true, resumo: '…', cma: { classe: 'Segunda', validade: '2026-12-20', vencido: false, diasRestantes: 19, orgaoExpedidor: 'X', observacoes: '' }, cmas: [] },
  licencas: {
    ok: true, resumo: '…',
    licencas: [{ licenca: 'PILOTO PRIVADO - AVIAO', sigla: 'PPR', expedicao: '2026-08-31', numero: '1', situacao: '' }],
    habilitacoes: [
      { tipo: 'MNTE', validade: '2028-11-30', vencido: false, diasRestantes: 730, funcao: '', situacao: '', emTolerancia: false },
      { tipo: 'IFRA', validade: '2026-11-20', vencido: true, diasRestantes: -11, funcao: '', situacao: '', emTolerancia: true }
    ]
  },
  exames: {
    ok: true, resumo: '…', aprovadoEm: { PP: true },
    exames: [{ cct: 'PP', mes: '2026-07', aprovado: true, resultadoFinal: 'APR', materias: [{ sigla: 'MET', nome: 'Meteorologia', resultado: 'APR', aprovado: true }, { sigla: 'NAV', nome: 'Navegação', resultado: 'REP', aprovado: false }] }]
  },
  avisos: ['A data de nascimento informada não confere com a da ANAC; vale a da ANAC.']
};

describe('ANAC e CIV: o arquivo e o curso', () => {
  it('aceita a CIV do SACI (.xls, .xlt, .htm, .html) até 5 MB; recusa outro formato, o vazio e o grande', () => {
    assert.equal(erroDoArquivo({ name: 'LANCAMENTO_CIV_ANAC_FULANA.xlt.xls', size: 1200 }), '');
    assert.equal(erroDoArquivo({ name: 'civ.HTML', size: 1 }), '');
    assert.equal(erroDoArquivo({ name: 'civ.xls', size: TAMANHO_MAXIMO_DA_CIV }), '');
    assert.match(erroDoArquivo({ name: 'civ.pdf', size: 10 }), /exportada do SACI/);
    assert.match(erroDoArquivo({ name: 'civ.xls', size: 0 }), /vazio/);
    assert.match(erroDoArquivo({ name: 'civ.xls', size: TAMANHO_MAXIMO_DA_CIV + 1 }), /5 MB/);
  });

  it('o curso homologado de partida vem do curso do aluno: PP → PPA, PC → PCA; os outros, nenhum', () => {
    assert.equal(cursoHomologadoDe('PP'), 'PPA');
    assert.equal(cursoHomologadoDe('PC'), 'PCA');
    assert.equal(cursoHomologadoDe('INVA'), '');
    assert.equal(cursoHomologadoDe(''), '');
  });

  it('o texto da recusa: o da função quando ela diz; senão, pelo status, o código local e o tempo', () => {
    assert.equal(textoDoErro({ status: 422, texto: 'Sem CPF, CANAC e nascimento em Dados pessoais, e sem a CIV: não há o que consultar.' }), 'Sem CPF, CANAC e nascimento em Dados pessoais, e sem a CIV: não há o que consultar.');
    assert.match(textoDoErro({ status: 404 }), /não foi publicada/);
    assert.match(textoDoErro({ status: 401 }), /sessão expirou/);
    assert.match(textoDoErro({ status: 403 }), /não consulta/);
    assert.match(textoDoErro({ status: 503 }), /indisponível/);
    assert.match(textoDoErro({ code: 'local' }), /app publicado/);
    assert.match(textoDoErro({ code: 'tempo', status: 0 }), /demorou/);
    assert.match(textoDoErro(new TypeError('x')), /conexão/);
  });
});

describe('ANAC e CIV: a resposta', () => {
  const html = resultadoHtml(RESPOSTA, { alvo: 'PCA', nomeDaCiv: 'civ.xls', quando: new Date(2026, 11, 1, 10, 42) });

  it('quem é (o nome e a idade da ANAC), quando foi consultado e os avisos', () => {
    assert.match(html, /FULANA DE TAL/);
    assert.match(html, /36 anos · nascimento 15\/07\/1990 \(ANAC\)/);
    assert.match(html, /Consultado às 10:42 · CIV civ\.xls/);
    assert.match(html, /class="anac-avisos"[^]*não confere com a da ANAC/);
  });

  it('um cartão por licença, o do curso do aluno primeiro, com a situação, a barra e as faltas uma por linha', () => {
    const ordem = [...html.matchAll(/<article class="anac-cartao ([a-z ]+)"[^>]*>.*?anac-sigla">([A-Z]+)</g)].map(m => [m[2], m[1]]);
    assert.deepEqual(ordem, [['PCA', 'incerta alvo'], ['PPA', 'pendente'], ['MLTE', 'possui']]);
    assert.match(html, /o curso do aluno/);
    assert.match(html, /aria-valuenow="29"[^]*width:29%/);
    assert.match(html, /<ul class="anac-faltas"><li>Voo solo diurno: faltam 10:00<\/li><li>Instrução em voo noturno: faltam 3:00<\/li><\/ul>/);
    assert.match(html, /Voo de cheque na CIV em 20\/04\/2026/);
    // A base "CIV" não se repete ao lado de "Experiência na CIV"; a do RBAC aparece
    assert.doesNotMatch(html, /anac-base">CIV</);
    assert.match(html, /anac-base">61\.73\(a\)\(1\)</);
    assert.match(html, /tag fb">Pendente/);
    assert.match(html, /tag">Já possui/);
    assert.match(html, /tag">Sem dados para conferir/);
  });

  it('o CMA (2ª classe, vencendo em 19 dias), as licenças, a habilitação em tolerância e os exames com as matérias', () => {
    assert.match(html, /<strong>2ª classe<\/strong> <span class="tag fb">Vence em 19 dias/);
    assert.match(html, /Válido até <strong>20\/12\/2026<\/strong> · faltam 19 dias/);
    assert.match(html, /PPR<\/span> PILOTO PRIVADO - AVIAO <small>desde 31\/08\/2026/);
    assert.match(html, /IFRA<\/span> até 20\/11\/2026 <span class="tag fb">Em tolerância \(61\.33\)/);
    assert.match(html, /PP<\/span> <small>07\/2026<\/small> <span class="tag grp">Aprovado/);
    assert.match(html, /class="anac-materia rep" title="Navegação: REP">NAV/);
    assert.match(html, /Curso CIAC citado na CIV: PPA\./);
    assert.match(html, /tag grp">aprovado/);
  });

  it('a seção que falhou na civ-api mostra o motivo; sem a CIV, o painel dela diz como ver a experiência', () => {
    const semCiv = resultadoHtml({ ...RESPOSTA, cma: { ok: false, erro: 'A ANAC não respondeu.', status: 502 }, requisitos: { ok: false, erro: 'Envie o arquivo.', status: 400 } });
    assert.match(semCiv, /anac-falha">A ANAC não respondeu\./);
    assert.match(semCiv, /Sem a CIV: só a situação na ANAC/);
    assert.doesNotMatch(semCiv, /Envie o arquivo/);
    // Sem a CIV, a barra da experiência não aparece
    assert.doesNotMatch(semCiv, /role="progressbar"/);
  });

  it('todo texto da resposta é escapado', () => {
    const maliciosa = resultadoHtml({ ...RESPOSTA, pessoa: { nome: '<img src=x onerror=alert(1)>' }, avisos: ['<b>x</b>'], licencas: { ok: true, licencas: [{ sigla: '"><script>', licenca: '<i>' }], habilitacoes: [] } });
    assert.doesNotMatch(maliciosa, /<img|<script|<b>|<i>/);
    assert.match(maliciosa, /&lt;img src=x onerror=alert\(1\)&gt;/);
  });

  it('sem resposta, nada', () => {
    assert.equal(resultadoHtml(null), '');
  });
});

describe('ANAC e CIV: o filtro "Licença" (uma só)', () => {
  it('as licenças da resposta, na ordem dela; sem resposta, nenhuma', () => {
    assert.deepEqual(licencasDaResposta(RESPOSTA), ['PPA', 'PCA', 'MLTE']);
    assert.deepEqual(licencasDaResposta(null), []);
    assert.deepEqual(LICENCAS.map(([id]) => id), ['PPA', 'PCA', 'PLA', 'IFRA', 'MLTE']);
  });

  it('mostra a escolhida, se a resposta tem; senão a do curso homologado; senão a primeira', () => {
    assert.equal(licencaMostrada('PCA', 'PPA', ['PPA', 'PCA']), 'PCA');
    assert.equal(licencaMostrada(null, 'PPA', ['PPA', 'PCA']), 'PPA');
    assert.equal(licencaMostrada('PLA', 'PCA', ['PPA', 'PCA']), 'PCA');
    assert.equal(licencaMostrada(null, '', ['PCA', 'MLTE']), 'PCA');
    // Antes da resposta, todas as licenças valem
    assert.equal(licencaMostrada('IFRA', 'PPA', []), 'IFRA');
    assert.equal(licencaMostrada(null, '', []), 'PPA');
    assert.equal(licencaMostrada(TODAS, 'PPA', ['PPA', 'PCA']), TODAS);
  });

  it('com a licença, só o cartão dela; os painéis continuam', () => {
    const so = resultadoHtml(RESPOSTA, { alvo: 'PPA', licenca: 'PCA' });
    const cartoes = [...so.matchAll(/<article class="anac-cartao[^"]*"[^>]*>.*?anac-sigla">([A-Z]+)</g)].map(m => m[1]);
    assert.deepEqual(cartoes, ['PCA']);
    assert.match(so, /Prontidão por licença/);
    assert.match(so, /Situação na ANAC e na CIV/);
    const todas = resultadoHtml(RESPOSTA, { alvo: 'PPA', licenca: TODAS });
    assert.deepEqual([...todas.matchAll(/<article class="anac-cartao[^"]*"[^>]*>.*?anac-sigla">([A-Z]+)</g)].map(m => m[1]), ['PPA', 'PCA', 'MLTE']);
  });
});

describe('ANAC e CIV: o item do CMA na prontidão (civ-api)', () => {
  it('aparece como "CMA", com a base do RBAC 67', () => {
    const r = { prontidao: [{ id: 'PCA', jaPossui: false, pronta: false, pendencias: [], vooDeCheque: null,
      itens: [{ item: 'cma', base: 'RBAC 67.13', situacao: 'pendente', detalhe: 'Exige CMA de 1ª classe; a ANAC lista CMA de 2ª classe.' }] }] };
    const html = resultadoHtml(r, { alvo: 'PCA' });
    assert.match(html, /<strong>CMA<\/strong>[^]*anac-base">RBAC 67\.13<[^]*Exige CMA de 1ª classe; a ANAC lista CMA de 2ª classe\./);
  });

  it('a classe com a categoria junto, como no CMA de 2ª classe com IFR', () => {
    const r = { cma: { ok: true, cma: { classe: 'Segunda - Piloto Privado com Habilitacao IFR', validade: '2030-01-10', vencido: false, diasRestantes: 400 } } };
    assert.match(resultadoHtml(r), /<strong>2ª classe · Piloto Privado com Habilitacao IFR<\/strong>/);
  });
});
