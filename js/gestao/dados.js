// Os dados de uma organização da gestão, lidos do backend (o local ou o do banco: js/gestao/backends/): as tabelas, as
// referências e os índices por id. As telas leem daqui e gravam por aqui; depois de cada gravação, tudo é lido de novo
// (no banco, as regras de acesso decidem de novo o que o papel vê).
export function criarDados(backend, organizacao) {
  let atual = null;
  const indices = new Map();
  const dados = {
    organizacao,
    papel: organizacao.papel,
    modo: backend.modo,
    async carregar() {
      atual = await backend.lerOrganizacao(organizacao.id);
      indices.clear();
      return dados;
    },
    tabela: nome => atual.tabelas[nome],
    referencia: nome => atual.referencias[nome],
    porId(nome, id) {
      if (!indices.has(nome)) indices.set(nome, new Map(atual.tabelas[nome].map(linha => [linha.id, linha])));
      return indices.get(nome).get(id) || null;
    },
    async escalarTripulante(escala) {
      await backend.escalarTripulante(escala);
      return dados.carregar();
    },
    async removerTripulante(escala) {
      await backend.removerTripulante(escala);
      return dados.carregar();
    }
  };
  return dados;
}
