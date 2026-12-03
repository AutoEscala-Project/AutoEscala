// A tela Voos da gestão de aeronaves: o resumo de hoje (os voos e os alertas), a semana (as aeronaves nas linhas, as
// viagens nos dias, as sem tripulação marcadas) e a viagem escolhida (#/voo/<id>): as pernas, a jornada, a tripulação e
// os candidatos em ordem, os aptos primeiro e os outros com a primeira regra que a escala quebraria
// (js/gestao/regras/). Os dias em que uma aeronave não voa (a ordem de serviço, a indisponibilidade) aparecem na semana, e
// a viagem de uma aeronave que não pode voar no dia (o CVA vencido, por exemplo) fica bloqueada, com o motivo. "Escalar tripulação" preenche as viagens futuras sem tripulação; o operador pode escalar à mão um
// piloto fora da regra, com o motivo, que fica gravado. Quem só lê (o gestor, o proprietário) vê tudo, sem os botões.
import { $, anunciar, focarNoTitulo, showToast } from '../../dom.js';
import { esc } from '../../format.js';
import { itemNoEndereco } from '../../views/navegacao.js';
import { diaDaSemana, somarDias } from '../datas.js';
import { gravaAOperacao } from '../perfis.js';
import { contextoDaLei, dataBr, duracao, horaEm, horasDoPiloto, jornadaDaViagem } from '../regras/lei-do-aeronauta.js';
import { candidatos, escalarTripulacao, faltamNa, funcaoDe, motivoDaViagemAberta } from '../regras/escala.js';
import { siglaDoTipo, situacaoDoDocumento, vencendo } from '../regras/documentos.js';
import { ROTULO_DO_BLOQUEIO, bloqueiosNoDia, contextoDaFrota } from '../regras/aeronaves.js';

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const diaCurto = data => `${DIAS[diaDaSemana(data)]} ${data.slice(8, 10)}/${data.slice(5, 7)}`;
const SITUACAO = { planejado: 'Planejado', confirmado: 'Confirmado', realizado: 'Realizado', cancelado: 'Cancelado' };
const TIPO = { proprietario: 'Viagem do proprietário', translado: 'Translado', manutencao: 'Voo de manutenção', treinamento: 'Treinamento' };
const FUNCAO = { comandante: 'Comandante', copiloto: 'Copiloto' };
const SEMANA = 7;

export function criarTelaDeVoos({ dados, hoje }) {
  let selecionada = null;
  let ctx = null;
  let frota = null;
  let ultimaEscala = null;
  let pendente = null;
  const pode = () => gravaAOperacao(dados.papel);

  const nomeDoModelo = codigo => (dados.referencia('modelos_de_aeronave').find(m => m.codigo === codigo) || {}).modelo || codigo;
  const pernasDa = id => ctx.pernasDa.get(id) || [];
  const rota = id => { const p = pernasDa(id); return p.length ? [p[0].origem, ...p.map(x => x.destino)].join('–') : ''; };
  const tripulacaoDa = id => (ctx.tripulacaoDa.get(id) || []).slice().sort((a, b) => (a.funcao === 'comandante' ? -1 : 1) - (b.funcao === 'comandante' ? -1 : 1));
  const nomeCurto = id => (ctx.pilotos.get(id) || {}).nome_curto || '';
  const ativa = v => v.situacao !== 'cancelado';
  const futura = v => ctx.jornadas.get(v.id) && ctx.jornadas.get(v.id).dia >= hoje && (v.situacao === 'planejado' || v.situacao === 'confirmado');

  function recalcular() {
    const { tabelas: t, referencias: r } = dados.todas();
    ctx = contextoDaLei(t, r, hoje);
    frota = contextoDaFrota(t);
  }
  const bloqueiosDa = id => bloqueiosNoDia(frota, ctx.viagens.get(id).aeronave_id, ctx.jornadas.get(id).dia);
  // Os dias da aeronave numa oficina ou indisponível (não os documentos: esses aparecem na viagem)
  const foraDeOperacao = (aeronave, dia) => bloqueiosNoDia(frota, aeronave, dia).filter(b => b.regra === 'manutencao' || b.regra === 'indisponivel');

  // --- O resumo de hoje ---
  function resumoHtml() {
    const doDia = [...ctx.viagens.values()].filter(v => ativa(v) && ctx.jornadas.get(v.id)?.dia === hoje)
      .sort((a, b) => ctx.jornadas.get(a.id).inicio - ctx.jornadas.get(b.id).inicio);
    const semTripulacao = [...ctx.viagens.values()].filter(v => futura(v) && ctx.jornadas.get(v.id).dia < somarDias(hoje, SEMANA) && faltamNa(ctx, v.id) > 0);
    const docs = [
      ...dados.tabela('documentos_da_aeronave').map(d => ({ ...d, rotulo: `${siglaDoTipo(nomeDoTipo(d.tipo))} do ${ctx.aeronaves.get(d.aeronave_id).matricula}` })),
      ...dados.tabela('documentos_do_piloto').filter(d => d.tipo === 'cma').map(d => ({ ...d, rotulo: `CMA de ${ctx.pilotos.get(d.piloto_id).nome}` }))
    ];
    const naOficina = [...ctx.aeronaves.values()].flatMap(a => foraDeOperacao(a.id, hoje).map(b => ({ a, b })));
    const bloqueadas = [...ctx.viagens.values()].filter(v => futura(v) && ctx.jornadas.get(v.id).dia <= somarDias(hoje, 14) && bloqueiosDa(v.id).length)
      .sort((x, y) => ctx.jornadas.get(x.id).inicio - ctx.jornadas.get(y.id).inicio);
    const alertas = [
      ...naOficina.map(({ a, b }) => `<li class="alerta aviso">${esc(a.matricula)} ${b.regra === 'manutencao' ? `em manutenção em ${esc(b.oficina)} até ${dataBr(b.ate).slice(0, 5)}` : esc(b.motivo)}</li>`),
      ...bloqueadas.map(v => `<li class="alerta erro"><a href="#/voo/${esc(v.id)}">Viagem do ${esc(ctx.aeronaves.get(v.aeronave_id).matricula)} em ${dataBr(ctx.jornadas.get(v.id).dia).slice(0, 5)} bloqueada</a>: ${esc(bloqueiosDa(v.id)[0].motivo)}</li>`),
      ...(semTripulacao.length ? [`<li class="alerta erro"><a href="#/voo/${esc(semTripulacao[0].id)}">${semTripulacao.length} ${semTripulacao.length === 1 ? 'viagem' : 'viagens'} sem tripulação nos próximos ${SEMANA} dias</a></li>`] : []),
      ...vencendo(docs, hoje).map(d => {
        const s = situacaoDoDocumento(d.validade, hoje);
        return `<li class="alerta ${s.ponto}">${esc(d.rotulo)} ${esc(s.prazo)} (${dataBr(d.validade)})</li>`;
      })
    ];
    const voos = doDia.map(v => {
      const j = ctx.jornadas.get(v.id);
      const crew = tripulacaoDa(v.id).map(t => nomeCurto(t.piloto_id)).join(', ') || 'sem tripulação';
      return `<li><a href="#/voo/${esc(v.id)}">${horaEm(j.inicio + 30 * 6e4)} · ${esc(ctx.aeronaves.get(v.aeronave_id).matricula)} · ${esc(rota(v.id))}</a> <span class="h">${esc(crew)}</span></li>`;
    });
    return `<div class="voos-hoje pn"><h3>Hoje, ${diaCurto(hoje)}</h3>`
      + `<p>${doDia.length === 0 ? 'Nenhum voo hoje.' : `${doDia.length} ${doDia.length === 1 ? 'voo' : 'voos'}`}</p>${voos.length ? `<ul class="voos-lista">${voos.join('')}</ul>` : ''}</div>`
      + `<div class="voos-alertas pn"><h3>Alertas</h3>${alertas.length ? `<ul class="voos-lista">${alertas.join('')}</ul>` : '<p class="h">Nada a resolver.</p>'}</div>`;
  }
  const nomeDoTipo = codigo => (dados.referencia('tipos_de_documento').find(t => t.codigo === codigo) || {}).nome || codigo;

  // --- A semana ---
  function semanaHtml() {
    const dias = Array.from({ length: SEMANA }, (_, i) => somarDias(hoje, i));
    const porCelula = new Map();
    for (const v of ctx.viagens.values()) {
      const j = ctx.jornadas.get(v.id);
      if (!ativa(v) || !j || j.dia < hoje || j.dia > dias.at(-1)) continue;
      const chave = `${v.aeronave_id}:${j.dia}`;
      porCelula.set(chave, [...(porCelula.get(chave) || []), v]);
    }
    const cabecalho = dias.map(d => `<th scope="col"${d === hoje ? ' class="hoje"' : ''}>${diaCurto(d)}</th>`).join('');
    const linhas = [...ctx.aeronaves.values()].map(a => {
      const celulas = dias.map(d => {
        const viagens = (porCelula.get(`${a.id}:${d}`) || []).sort((x, y) => ctx.jornadas.get(x.id).inicio - ctx.jornadas.get(y.id).inicio);
        const fora = foraDeOperacao(a.id, d);
        const marca = fora.length ? `<span class="voo-fora-de-operacao" title="${esc(fora[0].motivo)}">${esc(ROTULO_DO_BLOQUEIO[fora[0].regra])}${fora[0].oficina ? ` · ${esc(fora[0].oficina)}` : ''}</span>` : '';
        return `<td${fora.length ? ' class="fora-de-operacao"' : ''}>${marca}${viagens.map(barraHtml).join('')}</td>`;
      }).join('');
      return `<tr><th scope="row"><span class="voos-matricula">${esc(a.matricula)}</span><span class="h">${esc(nomeDoModelo(a.modelo))}</span></th>${celulas}</tr>`;
    }).join('');
    return `<div class="tw"><table class="voos-grade"><caption class="sr">Viagens da semana por aeronave</caption><thead><tr><th scope="col">Aeronave</th>${cabecalho}</tr></thead><tbody>${linhas}</tbody></table></div>`;
  }

  function barraHtml(v) {
    const j = ctx.jornadas.get(v.id);
    const falta = faltamNa(ctx, v.id) > 0;
    const bloqueio = bloqueiosDa(v.id)[0];
    const crew = falta ? 'Sem tripulação' : tripulacaoDa(v.id).map(t => nomeCurto(t.piloto_id)).join(', ');
    const destino = pernasDa(v.id)[0].destino;
    return `<button type="button" class="voo-barra${bloqueio ? ' bloqueada' : falta ? ' aberta' : ''}" data-viagem="${esc(v.id)}"${v.id === selecionada ? ' aria-current="true"' : ''}>`
      + `<span class="voo-hora">${horaEm(j.inicio + 30 * 6e4)} ${esc(destino)}</span><span class="voo-crew">${esc(crew)}</span>`
      + `${bloqueio ? `<span class="voo-bloqueio">${esc(ROTULO_DO_BLOQUEIO[bloqueio.regra])}</span>` : ''}</button>`;
  }

  // --- A viagem escolhida ---
  function detalheHtml() {
    const v = selecionada && ctx.viagens.get(selecionada);
    if (!v) return '<p class="h voos-dica">Escolha uma viagem na semana para ver as pernas, a jornada e a tripulação.</p>';
    const a = ctx.aeronaves.get(v.aeronave_id);
    const j = ctx.jornadas.get(v.id);
    const jornada = jornadaDaViagem(ctx, v.id);
    const dono = v.proprietario_id ? (dados.porId('proprietarios', v.proprietario_id) || {}).nome : null;
    const pernas = pernasDa(v.id).map(p => {
      const saida = p.calco_saida || p.partida_prevista, chegada = p.calco_chegada || p.chegada_prevista;
      const minutos = (Date.parse(chegada) - Date.parse(saida)) / 6e4;
      return `<tr><td>${p.ordem}</td><td>${esc(p.origem)} → ${esc(p.destino)}</td><td>${horaEm(Date.parse(saida))}</td><td>${horaEm(Date.parse(chegada))}</td><td>${duracao(minutos)}</td></tr>`;
    }).join('');
    const calcos = v.situacao === 'realizado' ? ' (calço a calço)' : ' (previsto)';
    const tripulacao = tripulacaoDa(v.id);
    const crew = tripulacao.length
      ? `<ul class="voo-tripulacao">${tripulacao.map(t => `<li><span>${FUNCAO[t.funcao]}: <a href="#/pil/${esc(t.piloto_id)}">${esc(ctx.pilotos.get(t.piloto_id).nome)}</a></span>`
        + `${t.fora_da_regra ? `<span class="voo-fora">Fora da regra: ${esc(t.fora_da_regra)}</span>` : ''}`
        + `${pode() && futura(v) ? `<button type="button" class="btn quiet" data-remover="${esc(t.piloto_id)}">Remover</button>` : ''}</li>`).join('')}</ul>`
      : '<p>Sem tripulação.</p>';
    const falta = faltamNa(ctx, v.id);
    const bloqueios = futura(v) ? bloqueiosDa(v.id) : [];
    return `<div class="voo-det">`
      + `<h3 id="voo-titulo" tabindex="-1">${esc(a.matricula)} · ${esc(nomeDoModelo(a.modelo))} · ${diaCurto(j.dia)}</h3>`
      + `<p class="h">${esc(TIPO[v.tipo] || v.tipo)}${dono ? ` · ${esc(dono)}` : ''} · ${SITUACAO[v.situacao]}${v.motivo_do_cancelamento ? ` (${esc(v.motivo_do_cancelamento)})` : ''}</p>`
      + `<table class="voo-pernas"><caption class="sr">Pernas</caption><thead><tr><th scope="col">Perna</th><th scope="col">Rota</th><th scope="col">Partida</th><th scope="col">Chegada</th><th scope="col">Voo</th></tr></thead><tbody>${pernas}</tbody></table>`
      + `<p>Jornada ${horaEm(jornada.inicio)}–${horaEm(jornada.fim)} (${duracao(jornada.minutos)}) · voo ${duracao(jornada.voo)}${calcos} · tripulação mínima ${a.tripulacao_minima}</p>`
      + (bloqueios.length ? `<div class="voo-bloqueada" role="note"><strong>A aeronave não pode voar nesse dia.</strong><ul>${bloqueios.map(b => `<li>${esc(b.motivo)}</li>`).join('')}</ul></div>` : '')
      + `<h4>Tripulação</h4>${crew}`
      + (futura(v) ? candidatosHtml(v, bloqueios.length ? 0 : falta) : '')
      + `</div>`;
  }

  function candidatosHtml(v, falta) {
    const lista = candidatos(ctx, v.id);
    const aptos = lista.filter(c => c.apto);
    const comandante = (ctx.tripulacaoDa.get(v.id) || []).some(t => t.funcao === 'comandante');
    const funcao = comandante ? 'copiloto' : funcaoDe(0);
    const aviso = falta > aptos.length ? `<p class="voo-aberta" role="note">${esc(motivoDaViagemAberta(ctx, v.id, lista))}</p>` : '';
    const linha = c => {
      const horas = horasDoPiloto(ctx, c.piloto.id, ctx.jornadas.get(v.id).dia).mes;
      const acao = !pode() || falta === 0 ? ''
        : c.apto ? `<button type="button" class="btn sec" data-escalar="${esc(c.piloto.id)}" data-funcao="${funcao}">Escalar</button>`
          : c.regra === 'jornada' ? ''
            : `<button type="button" class="btn quiet" data-fora="${esc(c.piloto.id)}" data-funcao="${funcao}">Escalar fora da regra</button>`;
      return `<li class="${c.apto ? 'apto' : 'inapto'}"><span class="cand-nome"><a href="#/pil/${esc(c.piloto.id)}">${esc(c.piloto.nome)}</a>`
        + `<span class="h">${duracao(horas.minutos)} voadas no mês</span></span>`
        + `${c.apto ? '<span class="cand-motivo ok">Apto</span>' : `<span class="cand-motivo">${esc(c.motivo)}</span>`}<span>${acao}</span></li>`;
    };
    return `<h4>Candidatos</h4>${aviso}`
      + `<p class="h">Os aptos primeiro: quem voou menos no mês, depois quem já voa esta aeronave. Depois, os outros, com a primeira regra que a escala quebraria.</p>`
      + `<ol class="voo-candidatos">${lista.map(linha).join('')}</ol>`;
  }

  // --- Desenho ---
  function desenhar() {
    recalcular();
    $('#voos-resumo').innerHTML = resumoHtml();
    $('#voos-semana').innerHTML = semanaHtml();
    $('#voos-detalhe').innerHTML = detalheHtml();
    $('#btn-escalar').hidden = !pode();
    $('#voos-status').hidden = !ultimaEscala;
    if (ultimaEscala) $('#voos-status').innerHTML = ultimaEscala;
  }

  function escolher(id, { focar = true } = {}) {
    selecionada = id;
    itemNoEndereco('voo', id);
    desenhar();
    if (focar) focarNoTitulo($('#voos-detalhe'));
  }

  // --- As gravações ---
  async function gravar(fazer, texto) {
    try {
      await fazer();
      desenhar();
      showToast(texto, 'ok');
      anunciar(texto);
    } catch (erro) {
      showToast(`Não foi possível gravar: ${erro.message}`, 'erro');
    }
  }

  async function escalarTudo() {
    const botao = $('#btn-escalar');
    botao.disabled = true;
    try {
      const { tabelas: t, referencias: r } = dados.todas();
      const { escalas, abertas } = escalarTripulacao(t, r, hoje);
      if (escalas.length) await dados.escalarVarios(escalas);
      const preenchidas = new Set(escalas.map(e => e.viagem)).size;
      const resumo = `${preenchidas} ${preenchidas === 1 ? 'viagem preenchida' : 'viagens preenchidas'}; ${abertas.length} sem tripulação possível.`;
      recalcular();
      ultimaEscala = `<p><strong>Escalar tripulação:</strong> ${esc(resumo)}</p>${abertas.length ? `<ul>${abertas.map(a => {
        const v = ctx.viagens.get(a.viagem);
        return `<li><a href="#/voo/${esc(a.viagem)}">${esc(ctx.aeronaves.get(v.aeronave_id).matricula)}, ${diaCurto(ctx.jornadas.get(a.viagem).dia)}</a>: ${esc(a.motivo)}</li>`;
      }).join('')}</ul>` : ''}`;
      desenhar();
      showToast(resumo, 'ok');
      anunciar(resumo);
    } catch (erro) {
      showToast(`Não foi possível escalar: ${erro.message}`, 'erro');
    } finally {
      botao.disabled = false;
    }
  }

  function pedirMotivo(piloto, funcao) {
    const c = candidatos(ctx, selecionada).find(x => x.piloto.id === piloto);
    pendente = { viagem: selecionada, piloto, funcao };
    $('#dlg-fora-texto').textContent = `${c.piloto.nome}: ${c.motivo} O motivo fica gravado na escala.`;
    $('#dlg-fora-motivo').value = '';
    $('#dlg-fora-da-regra').showModal();
  }

  document.addEventListener('click', evento => {
    const alvo = evento.target.closest('#s-voo [data-viagem], #s-voo [data-escalar], #s-voo [data-fora], #s-voo [data-remover], #btn-escalar');
    if (!alvo) return;
    if (alvo.id === 'btn-escalar') { escalarTudo(); return; }
    if (alvo.dataset.viagem) { escolher(alvo.dataset.viagem); return; }
    if (alvo.dataset.escalar) {
      const nome = ctx.pilotos.get(alvo.dataset.escalar).nome;
      gravar(() => dados.escalarTripulante({ viagem: selecionada, piloto: alvo.dataset.escalar, funcao: alvo.dataset.funcao }), `${nome} escalado.`);
      return;
    }
    if (alvo.dataset.fora) { pedirMotivo(alvo.dataset.fora, alvo.dataset.funcao); return; }
    if (alvo.dataset.remover) {
      const nome = ctx.pilotos.get(alvo.dataset.remover).nome;
      gravar(() => dados.removerTripulante({ viagem: selecionada, piloto: alvo.dataset.remover }), `${nome} saiu da viagem.`);
    }
  });
  $('#dlg-fora-da-regra').addEventListener('close', () => {
    const dialogo = $('#dlg-fora-da-regra');
    const motivo = $('#dlg-fora-motivo').value.trim();
    if (dialogo.returnValue !== 'confirmar' || !motivo || !pendente) { pendente = null; return; }
    const { viagem, piloto, funcao } = pendente;
    pendente = null;
    gravar(() => dados.escalarTripulante({ viagem, piloto, funcao, foraDaRegra: motivo.slice(0, 300) }), `${ctx.pilotos.get(piloto).nome} escalado fora da regra.`);
  });

  return {
    /** A tela aparece: a viagem do endereço (#/voo/<id>), se houver. */
    mostrar({ item }) {
      selecionada = item && dados.porId('viagens', item) ? item : null;
      desenhar();
    }
  };
}
