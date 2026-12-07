// A tela Aeronaves da gestão de aeronaves: a lista e o detalhe do componente de sempre (js/views/mestre-detalhe.js). No
// detalhe: "Pode voar hoje?" com os motivos e os próximos dias fora de operação; o que a rab-api devolve (só os campos que
// ela tem: js/rab.js e gestao.consultas_rab), com a fonte; o que o operador informa (o seguro RETA, a licença de estação,
// a próxima inspeção como a oficina a passou, que não é controle de manutenção); os proprietários, a utilização no mês e
// as ordens de serviço. Só leitura.
import { esc } from '../../format.js';
import { criarMestreDetalhe } from '../../views/mestre-detalhe.js';
import { somarDias } from '../datas.js';
import { dataBr, duracao, horaEm } from '../regras/lei-do-aeronauta.js';
import { ROTULO_DO_BLOQUEIO, bloqueiosNoDia, contextoDaFrota, podeVoar, situacaoNoRab, utilizacaoNoMes } from '../regras/aeronaves.js';
import { siglaDoTipo, situacaoDoDocumento, textoDaFonte } from '../regras/documentos.js';

const PROXIMOS_DIAS = 14;
const SITUACAO_DA_OS = { prevista: 'prevista', aberta: 'aberta', concluida: 'concluída', cancelada: 'cancelada' };

const campos = pares => `<dl class="aer-campos">${pares.filter(Boolean).map(([rotulo, valor]) => `<dt>${esc(rotulo)}</dt><dd>${valor}</dd>`).join('')}</dl>`;

export function criarTelaDeAeronaves({ dados, hoje }) {
  let frota = null;
  const demonstracao = Boolean(dados.organizacao.demonstracao);
  const modelo = codigo => dados.referencia('modelos_de_aeronave').find(m => m.codigo === codigo) || { modelo: codigo };
  const nomeDoTipo = codigo => (dados.referencia('tipos_de_documento').find(t => t.codigo === codigo) || {}).nome || codigo;
  const donos = a => dados.tabela('cotas').filter(c => c.aeronave_id === a.id && c.vale_de <= hoje && (!c.vale_ate || c.vale_ate >= hoje))
    .sort((x, y) => y.percentual - x.percentual)
    .map(c => ({ nome: (dados.porId('proprietarios', c.proprietario_id) || {}).nome, percentual: Number(c.percentual) }));
  const docsDa = a => dados.tabela('documentos_da_aeronave').filter(d => d.aeronave_id === a.id);

  function itemDa(a) {
    const { pode, bloqueios } = podeVoar(frota, a.id, hoje);
    const perto = docsDa(a).filter(d => d.validade).sort((x, y) => x.validade.localeCompare(y.validade))[0];
    const situacao = perto ? situacaoDoDocumento(perto.validade, hoje) : null;
    const alerta = !pode ? { texto: ROTULO_DO_BLOQUEIO[bloqueios[0].regra], rotulo: bloqueios.map(b => b.motivo).join(' ') }
      : situacao && ['vencido', 'ate-30'].includes(situacao.codigo)
        ? { texto: `${siglaDoTipo(nomeDoTipo(perto.tipo))} ${situacao.prazo.replace(/^vence /, '')}`, rotulo: `${nomeDoTipo(perto.tipo)} ${situacao.prazo}` } : null;
    return {
      id: a.id, titulo: a.matricula, icone: 'i-aviao',
      linha2: `${modelo(a.modelo).modelo} · ${donos(a).map(d => d.nome).join(', ')}`,
      inativo: a.ativa === false, alerta,
      ponto: !pode ? 'erro' : situacao ? situacao.ponto : 'ok', pontoRotulo: pode ? 'Pode voar hoje' : 'Não pode voar hoje',
      atributos: `data-id="${esc(a.id)}"`, busca: [a.matricula, a.matricula.replace('-', ''), modelo(a.modelo).modelo]
    };
  }

  function hojeHtml(a) {
    const { pode, motivos } = podeVoar(frota, a.id, hoje);
    const dias = [];
    for (let d = somarDias(hoje, 1); d <= somarDias(hoje, PROXIMOS_DIAS); d = somarDias(d, 1)) {
      const b = bloqueiosNoDia(frota, a.id, d);
      if (b.length) dias.push(`<li>${dataBr(d).slice(0, 5)}: ${esc(b.map(x => x.motivo).join(' '))}</li>`);
    }
    return `<p class="aer-pode ${pode ? 'sim' : 'nao'}"><strong>${pode ? 'Sim' : 'Não'}</strong>${pode ? ': nada impede a aeronave hoje.' : ''}</p>`
      + (motivos.length ? `<ul class="aer-motivos">${motivos.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : '')
      + (dias.length ? `<p class="h">Nos próximos ${PROXIMOS_DIAS} dias, fora de operação:</p><ul class="aer-motivos">${dias.join('')}</ul>` : '');
  }

  const validadeHtml = d => {
    if (!d) return 'não registrado';
    const s = situacaoDoDocumento(d.validade, hoje);
    return d.validade ? `${dataBr(d.validade)} <span class="situacao ${s.ponto}">${esc(s.texto)}</span> <span class="h">· ${esc(s.prazo)}</span>` : 'sem validade';
  };

  function rabHtml(a) {
    const r = frota.rab.get(a.id);
    if (!r) return '<p class="h">Sem consulta ao RAB.</p>';
    const situacao = situacaoNoRab(r.situacao_codigo);
    const doc = tipo => docsDa(a).find(d => d.tipo === tipo);
    const consultado = new Date(r.consultado_em);
    return campos([
      ['Fabricante e modelo', esc([r.fabricante, r.modelo].filter(Boolean).join(' '))],
      ['Número de série', esc(r.numero_de_serie || '—')],
      ['Tipo ICAO', esc(r.tipo_icao || '—')],
      ['Situação de aeronavegabilidade', `<span class="situacao ${situacao.normal ? 'ok' : 'erro'}">${esc(situacao.descricao)}</span>`],
      ['CA', `${esc(r.ca_tipo || '')} ${validadeHtml(doc('ca'))}`],
      ['CVA', validadeHtml(doc('cva'))],
      ['Configurada para', esc(r.configurada_para || '—')],
      ['Tipo de operador', esc(r.tipo_operador || '—')]
    ]) + `<p class="aer-fonte">Fonte: ${esc(textoDaFonte('rab', { demonstracao }))} · dados abertos do RAB de ${dataBr(r.dados_abertos_de)} · consultado em ${dataBr(consultado.toISOString().slice(0, 10))} às ${horaEm(consultado.getTime())}</p>`;
  }

  function operadorHtml(a) {
    const doc = tipo => docsDa(a).find(d => d.tipo === tipo);
    const inspecoes = dados.tabela('proximas_inspecoes').filter(i => i.aeronave_id === a.id);
    const inspecao = i => {
      const oficina = i.fornecedor_id ? (dados.porId('fornecedores', i.fornecedor_id) || {}).nome : null;
      const limites = [i.data_limite && `até ${dataBr(i.data_limite)}`, i.horas_restantes !== null && i.horas_restantes !== undefined && `ou em ${String(Number(i.horas_restantes)).replace('.', ',')} h de voo`].filter(Boolean).join(' ');
      return `${esc(i.descricao)}: ${limites}${oficina ? ` <span class="h">(${esc(oficina)} informou em ${dataBr(i.informada_em)})</span>` : ''}`;
    };
    return campos([
      ['Seguro RETA', validadeHtml(doc('seguro_reta'))],
      ['Licença de estação', validadeHtml(doc('licenca_de_estacao'))],
      ['Ano de fabricação', esc(String(a.ano_de_fabricacao || '—'))],
      ['Tripulação mínima', a.tripulacao_minima === 1 ? '1 piloto' : `${a.tripulacao_minima} pilotos`],
      ['Base', esc(a.base)],
      ...inspecoes.map(i => ['Próxima inspeção', inspecao(i)])
    ]) + `<p class="aer-fonte">Fonte: ${esc(textoDaFonte('operador'))}. A próxima inspeção é como a oficina a passou: não é controle de manutenção.</p>`;
  }

  function usoHtml(a) {
    const u = utilizacaoNoMes(dados.todas().tabelas, a.id, hoje);
    const ordens = dados.tabela('ordens_de_servico').filter(o => o.aeronave_id === a.id && o.situacao !== 'cancelada')
      .sort((x, y) => y.de.localeCompare(x.de)).slice(0, 3);
    const os = o => `<li>${esc((dados.porId('fornecedores', o.fornecedor_id) || {}).nome || '')} · ${esc(o.descricao)} · ${dataBr(o.de).slice(0, 5)} a ${dataBr(o.ate)} <span class="h">(${SITUACAO_DA_OS[o.situacao]})</span></li>`;
    return campos([
      ['Proprietários', donos(a).map(d => `${esc(d.nome)} <span class="h">${String(d.percentual).replace('.', ',')}%</span>`).join('<br>')],
      ['No mês', `${u.feitas} ${u.feitas === 1 ? 'viagem feita' : 'viagens feitas'}, ${duracao(u.minutos)} de voo (calço a calço); ${u.marcadas} ${u.marcadas === 1 ? 'marcada' : 'marcadas'} até o fim do mês`]
    ]) + (ordens.length ? `<h4 class="aer-sub">Ordens de serviço</h4><ul class="aer-ordens">${ordens.map(os).join('')}</ul>` : '');
  }

  function detalhe(id) {
    const a = dados.porId('aeronaves', id);
    if (!a) return null;
    const m = modelo(a.modelo);
    return {
      atributos: `data-id="${esc(a.id)}"`, id: a.id, titulo: a.matricula, subtitulo: `${m.fabricante || ''} ${m.modelo}`.trim(), icone: 'i-aviao',
      secoes: [
        { id: 'hoje', titulo: 'Pode voar hoje?', escopo: dataBr(hoje), html: hojeHtml(a) },
        { id: 'rab', titulo: 'No RAB', escopo: textoDaFonte('rab', { demonstracao }), html: rabHtml(a) },
        { id: 'operador', titulo: 'Informado pelo operador', html: operadorHtml(a) },
        { id: 'uso', titulo: 'Proprietários e utilização', html: usoHtml(a) }
      ]
    };
  }

  const md = criarMestreDetalhe({
    id: 'aer', rotulo: 'Aeronaves', nomes: ['aeronave', 'aeronaves'],
    vazio: 'Escolha uma aeronave para ver se ela pode voar hoje, o RAB e os documentos.',
    modelo: () => ({ estado: 'pronto', itens: [...dados.tabela('aeronaves')].sort((x, y) => x.matricula.localeCompare(y.matricula)).map(itemDa) }),
    detalhe,
    edita: () => false
  });

  return {
    mostrar({ item }) {
      frota = contextoDaFrota(dados.todas().tabelas);
      md.aoMostrar(item);
      md.desenhar();
    }
  };
}
