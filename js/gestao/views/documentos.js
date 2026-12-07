// A tela Documentos da gestão de aeronaves: uma matriz, as aeronaves e os pilotos nas linhas e os documentos de cada um
// nas colunas, com a validade, a situação (Vencido, Vence em ≤ 30/60/90 dias, Em dia) e a fonte. Os filtros, pela
// situação e pelo tipo, apagam as células de fora e tiram as linhas sem nenhuma; "Exportar CSV" baixa o que o filtro
// mostra. Cada célula abre a aeronave ou o piloto.
import { $, anunciar } from '../../dom.js';
import { esc } from '../../format.js';
import { dataBr } from '../regras/lei-do-aeronauta.js';
import { FILTROS_DE_SITUACAO, csvDosDocumentos, passaNoFiltro, siglaDoTipo, situacaoDoDocumento, textoDaFonte } from '../regras/documentos.js';

const FONTE_CURTA = { rab: 'RAB', civ: 'CIV', operador: 'operador' };
const GRUPOS = [
  { aplica: 'aeronave', titulo: 'Aeronaves', grupo: 'Aeronave', tela: 'aer' },
  { aplica: 'piloto', titulo: 'Pilotos', grupo: 'Piloto', tela: 'pil' }
];

export function criarTelaDeDocumentos({ dados, hoje }) {
  const demonstracao = Boolean(dados.organizacao.demonstracao);
  const filtro = { situacao: 'todas', tipo: 'todos' };
  const tipos = () => dados.referencia('tipos_de_documento');

  // Os registros de um grupo (as aeronaves por matrícula, os pilotos por nome) e o documento de cada tipo
  function registros(aplica) {
    if (aplica === 'aeronave') {
      const docs = dados.tabela('documentos_da_aeronave');
      return [...dados.tabela('aeronaves')].sort((a, b) => a.matricula.localeCompare(b.matricula))
        .map(a => ({ id: a.id, nome: a.matricula, docs: new Map(docs.filter(d => d.aeronave_id === a.id).map(d => [d.tipo, d])) }));
    }
    const docs = dados.tabela('documentos_do_piloto');
    return [...dados.tabela('pilotos')].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      .map(p => ({ id: p.id, nome: p.nome, docs: new Map(docs.filter(d => d.piloto_id === p.id).map(d => [d.tipo, d])) }));
  }

  const passa = (tipo, doc) => doc && (filtro.tipo === 'todos' || filtro.tipo === tipo) && passaNoFiltro(situacaoDoDocumento(doc.validade, hoje), filtro.situacao);

  // As linhas visíveis de todos os grupos, uma por documento: o que a tabela e o CSV mostram
  function visiveis() {
    const linhas = [];
    for (const g of GRUPOS) {
      const colunas = tipos().filter(t => t.aplica_a === g.aplica);
      for (const r of registros(g.aplica)) {
        for (const t of colunas) {
          const doc = r.docs.get(t.codigo);
          if (!passa(t.codigo, doc)) continue;
          const s = situacaoDoDocumento(doc.validade, hoje);
          linhas.push({ grupo: g.grupo, nome: r.nome, documento: t.nome, validade: doc.validade, situacao: s.texto, prazo: s.prazo,
            fonte: textoDaFonte(doc.fonte, { demonstracao }) });
        }
      }
    }
    return linhas;
  }

  function celula(g, r, t) {
    const doc = r.docs.get(t.codigo);
    if (!doc) return `<td data-rotulo="${esc(siglaDoTipo(t.nome))}"><span class="h">—</span></td>`;
    const s = situacaoDoDocumento(doc.validade, hoje);
    const fonte = textoDaFonte(doc.fonte, { demonstracao });
    return `<td data-rotulo="${esc(siglaDoTipo(t.nome))}"${passa(t.codigo, doc) ? '' : ' class="fora-do-filtro"'}>`
      + `<a class="doc-celula" href="#/${g.tela}/${esc(r.id)}" title="${esc(`${t.nome} · ${s.prazo} · fonte: ${fonte}`)}">`
      + `<span class="doc-validade">${doc.validade ? dataBr(doc.validade) : 'sem validade'}</span>`
      + `<span class="situacao ${s.ponto}">${esc(s.texto)}</span>`
      + `<span class="doc-fonte">${esc(FONTE_CURTA[doc.fonte] || doc.fonte)}${demonstracao && doc.fonte !== 'operador' ? ' · simulada' : ''}</span></a></td>`;
  }

  function grupoHtml(g) {
    const colunas = tipos().filter(t => t.aplica_a === g.aplica && (filtro.tipo === 'todos' || filtro.tipo === t.codigo));
    if (!colunas.length) return '';
    const linhas = registros(g.aplica).filter(r => colunas.some(t => passa(t.codigo, r.docs.get(t.codigo))));
    const corpo = linhas.length
      ? linhas.map(r => `<tr><th scope="row"><a href="#/${g.tela}/${esc(r.id)}">${esc(r.nome)}</a></th>${colunas.map(t => celula(g, r, t)).join('')}</tr>`).join('')
      : `<tr><td colspan="${colunas.length + 1}" class="h">Nenhum documento nesta situação.</td></tr>`;
    return `<h3 class="doc-grupo">${g.titulo}</h3><div class="tw"><table class="doc-matriz"><caption class="sr">${g.titulo} e os documentos</caption>`
      + `<thead><tr><th scope="col">${g.titulo === 'Aeronaves' ? 'Matrícula' : 'Piloto'}</th>${colunas.map(t => `<th scope="col" title="${esc(t.nome)}">${esc(siglaDoTipo(t.nome))}</th>`).join('')}</tr></thead>`
      + `<tbody>${corpo}</tbody></table></div>`;
  }

  function desenhar() {
    $('#doc-matrizes').innerHTML = GRUPOS.map(grupoHtml).join('');
    const n = visiveis().length;
    $('#doc-contagem').textContent = `${n} ${n === 1 ? 'documento' : 'documentos'}`;
  }

  function exportar() {
    const csv = csvDosDocumentos(visiveis());
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `documentos-${hoje}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    anunciar('CSV exportado.');
  }

  // Os filtros: montados uma vez (as opções vêm das referências)
  $('#doc-situacao').innerHTML = FILTROS_DE_SITUACAO.map(([valor, rotulo]) => `<option value="${valor}">${esc(rotulo)}</option>`).join('');
  $('#doc-tipo').innerHTML = `<option value="todos">Todos os documentos</option>${GRUPOS.map(g => `<optgroup label="${g.titulo}">${tipos()
    .filter(t => t.aplica_a === g.aplica).map(t => `<option value="${esc(t.codigo)}">${esc(t.nome)}</option>`).join('')}</optgroup>`).join('')}`;
  $('#doc-situacao').addEventListener('change', e => { filtro.situacao = e.target.value; desenhar(); });
  $('#doc-tipo').addEventListener('change', e => { filtro.tipo = e.target.value; desenhar(); });
  $('#btn-exportar-csv').addEventListener('click', exportar);

  return {
    mostrar() {
      desenhar();
    }
  };
}
