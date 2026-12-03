// A tela Pilotos da gestão de aeronaves: a lista e o detalhe do componente de sempre (js/views/mestre-detalhe.js). Na
// linha, o nome, a base e o alerta do documento mais perto de vencer. No detalhe: as habilitações e os documentos (a
// validade, a situação e a fonte), o painel da Lei 13.475 (as horas do mês e do ano contra o limite que vale, a próxima
// jornada e o repouso, as folgas do mês) e as próximas viagens. Só leitura: a escala se faz em Voos.
import { esc, iniciais } from '../../format.js';
import { criarMestreDetalhe } from '../../views/mestre-detalhe.js';
import { LEI, contextoDaLei, dataBr, duracao, folgasDoMes, horaEm, horasDoPiloto, repousoDepoisDe } from '../regras/lei-do-aeronauta.js';
import { situacaoDoDocumento, textoDaFonte } from '../regras/documentos.js';

const FUNCAO = { comandante: 'Comandante', copiloto: 'Copiloto' };
const ATIVA = v => v.situacao !== 'cancelado';

export function criarTelaDePilotos({ dados, hoje }) {
  let ctx = null;
  const demonstracao = Boolean(dados.organizacao.demonstracao);
  const recalcular = () => {
    const { tabelas, referencias } = dados.todas();
    ctx = contextoDaLei(tabelas, referencias, hoje);
  };
  const nomeDoTipo = codigo => (dados.referencia('tipos_de_documento').find(t => t.codigo === codigo) || {}).nome || codigo;
  const nomeDaHabilitacao = codigo => ctx.nomeDaHabilitacao.get(codigo) || codigo;

  // Os documentos e as habilitações com validade de um piloto, cada um com a situação de hoje
  function validadesDo(piloto) {
    const docs = dados.tabela('documentos_do_piloto').filter(d => d.piloto_id === piloto)
      .map(d => ({ nome: d.tipo === 'cma' && d.classe ? `${nomeDoTipo(d.tipo)} (${d.classe}ª classe)` : nomeDoTipo(d.tipo), validade: d.validade, fonte: d.fonte }));
    const habs = dados.tabela('habilitacoes_do_piloto').filter(h => h.piloto_id === piloto)
      .map(h => ({ nome: nomeDaHabilitacao(h.habilitacao), validade: h.validade, fonte: h.fonte }));
    return { docs, habs };
  }
  const maisPerto = piloto => {
    const { docs, habs } = validadesDo(piloto);
    return [...docs, ...habs].filter(d => d.validade).sort((a, b) => a.validade.localeCompare(b.validade))[0] || null;
  };

  function itemDo(p) {
    const doc = maisPerto(p.id);
    const situacao = doc ? situacaoDoDocumento(doc.validade, hoje) : null;
    const alerta = situacao && ['vencido', 'ate-30'].includes(situacao.codigo)
      ? { texto: situacao.codigo === 'vencido' ? 'Vencido' : 'Vence logo', rotulo: `${doc.nome} ${situacao.prazo}` } : null;
    const horas = horasDoPiloto(ctx, p.id, hoje).mes;
    return {
      id: p.id, titulo: p.nome, iniciais: iniciais(p.nome),
      linha2: `Base ${p.base} · ${duracao(horas.minutos)} voadas no mês`,
      inativo: p.ativo === false, alerta,
      ponto: situacao ? situacao.ponto : '', pontoRotulo: situacao ? `${doc.nome}: ${situacao.texto}` : '',
      atributos: `data-id="${esc(p.id)}"`, busca: [p.nome, p.nome_curto]
    };
  }

  const tabelaDeValidades = (linhas, titulo) => (linhas.length ? `<table class="pil-validades"><caption class="sr">${esc(titulo)}</caption>`
    + '<thead><tr><th scope="col">Nome</th><th scope="col">Validade</th><th scope="col">Situação</th><th scope="col">Fonte</th></tr></thead><tbody>'
    + linhas.map(l => {
      const s = situacaoDoDocumento(l.validade, hoje);
      return `<tr><td>${esc(l.nome)}</td><td>${l.validade ? dataBr(l.validade) : '—'}</td>`
        + `<td><span class="situacao ${s.ponto}">${esc(s.texto)}</span>${l.validade ? ` <span class="h">· ${esc(s.prazo)}</span>` : ''}</td>`
        + `<td class="h">${esc(textoDaFonte(l.fonte, { demonstracao }))}</td></tr>`;
    }).join('') + '</tbody></table>' : '<p class="h">Nenhum.</p>');

  function barra(minutos, limite) {
    if (!limite) return '';
    const parte = Math.min(100, Math.round((minutos / (limite * 60)) * 100));
    return `<span class="pil-barra" aria-hidden="true"><span style="--parte:${parte}%"></span></span>`;
  }

  function painelDaLei(p) {
    const { mes, ano } = horasDoPiloto(ctx, p.id, hoje);
    const linhaDeHoras = (rotulo, r) => `<li><strong>${rotulo}:</strong> ${duracao(r.minutos)}`
      + (r.texto ? ` de ${esc(r.texto.valor)} ${barra(r.minutos, r.limite)} <span class="h">(${esc(r.texto.regra)})</span>` : ' <span class="h">(sem voos)</span>') + '</li>';
    const jornadas = ctx.jornadasDo.get(p.id);
    const agora = Date.parse(`${hoje}T12:00:00-03:00`);
    const ultima = [...jornadas].reverse().find(j => j.fim <= agora) || null;
    const proxima = jornadas.find(j => j.inicio >= agora) || null;
    const repouso = ultima ? repousoDepoisDe((ultima.fim - ultima.inicio) / 6e4) : null;
    const descanso = ultima && proxima ? (proxima.inicio - ultima.fim) / 6e4 : null;
    const folgas = folgasDoMes(ctx, p.id, hoje.slice(0, 7));
    // O repouso desde a última liberação, só quando é curto (perto do mínimo da lei); depois de dias de folga, não conta
    const repousoTexto = descanso !== null && descanso < 24 * 60
      ? `; repouso de ${duracao(descanso)} desde a liberação às ${horaEm(ultima.fim)} de ${dataBr(ultima.dia)}, a lei pede ${repouso / 60} h (art. 48)` : '';
    const proximaTexto = proxima
      ? `${dataBr(proxima.dia)}, apresentação às ${horaEm(proxima.inicio)} (${esc(ctx.aeronaves.get(proxima.aeronave).matricula)})${repousoTexto}`
      : 'nenhuma escalada';
    return '<ul class="pil-lei">'
      + linhaDeHoras('No mês', mes) + linhaDeHoras('No ano', ano)
      + `<li><strong>Próxima jornada:</strong> ${proximaTexto}</li>`
      + `<li><strong>Folgas no mês:</strong> ${folgas.livres} dias sem jornada, ${folgas.marcadas} marcados como folga; a lei pede ${folgas.precisa} (art. 52)`
      + `${folgas.fimDeSemana.length ? `, com ${folgas.fimDeSemana.length === 1 ? 'um sábado e domingo livres' : `${folgas.fimDeSemana.length} sábados e domingos livres`}` : ', <strong>sem um sábado e domingo livres</strong>'}</li>`
      + `<li class="h">Limites: jornada de ${LEI.jornada / 60} h (art. 37, I), ${duracao(LEI.vooPorJornada)} de voo por jornada (art. 32, I).</li>`
      + '</ul>';
  }

  function proximasViagens(p) {
    const minhas = dados.tabela('tripulantes').filter(t => t.piloto_id === p.id)
      .map(t => ({ t, v: ctx.viagens.get(t.viagem_id), j: ctx.jornadas.get(t.viagem_id) }))
      .filter(x => x.v && ATIVA(x.v) && x.j && x.j.dia >= hoje)
      .sort((a, b) => a.j.inicio - b.j.inicio).slice(0, 8);
    if (!minhas.length) return '<p class="h">Nenhuma viagem escalada.</p>';
    return `<ul class="pil-viagens">${minhas.map(({ t, v, j }) => {
      const pernas = ctx.pernasDa.get(v.id);
      const rota = [pernas[0].origem, ...pernas.map(x => x.destino)].join('–');
      return `<li><a href="#/voo/${esc(v.id)}">${dataBr(j.dia)} · ${esc(ctx.aeronaves.get(v.aeronave_id).matricula)} · ${esc(rota)}</a>`
        + ` <span class="h">${FUNCAO[t.funcao]}${t.fora_da_regra ? ' · fora da regra' : ''}</span></li>`;
    }).join('')}</ul>`;
  }

  function detalhe(id) {
    const p = ctx.pilotos.get(id);
    if (!p) return null;
    const { docs, habs } = validadesDo(p.id);
    return {
      atributos: `data-id="${esc(p.id)}"`, id: p.id, titulo: p.nome, subtitulo: `Base ${p.base}${p.ativo === false ? ' · inativo' : ''}`, iniciais: iniciais(p.nome),
      secoes: [
        { id: 'lei', titulo: 'Lei do Aeronauta (Lei 13.475/2017)', escopo: `hoje, ${dataBr(hoje)}`, html: painelDaLei(p) },
        { id: 'docs', titulo: 'Documentos', html: tabelaDeValidades(docs, 'Documentos') },
        { id: 'habs', titulo: 'Habilitações', html: tabelaDeValidades(habs, 'Habilitações') },
        { id: 'viagens', titulo: 'Próximas viagens', html: proximasViagens(p) }
      ]
    };
  }

  const md = criarMestreDetalhe({
    id: 'pil', rotulo: 'Pilotos', nomes: ['piloto', 'pilotos'],
    vazio: 'Escolha um piloto para ver os documentos, as horas e as folgas.',
    modelo: () => ({ estado: 'pronto', itens: [...ctx.pilotos.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(itemDo) }),
    detalhe,
    edita: () => false
  });

  return {
    // A cada vez que aparece, as regras são lidas de novo (uma escala em Voos muda as horas e as viagens)
    mostrar({ item }) {
      recalcular();
      md.aoMostrar(item);
      md.desenhar();
    }
  };
}
