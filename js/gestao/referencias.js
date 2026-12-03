// Os dados de referência da gestão de aeronaves, as mesmas linhas que a primeira migração do esquema gestao grava
// (supabase/gestao/migracoes/20261204100000_esquema_e_referencias.sql): os modelos, os aeródromos, as habilitações, os
// tipos de documento, as categorias de custo e os serviços. O modo local os lê daqui; o banco, das tabelas.
// test/unit/gestao/referencias.test.js confere, linha a linha, que os dois são iguais.

const congelar = linhas => Object.freeze(linhas.map(l => Object.freeze(l)));

// propulsao: a categoria do art. 33 da Lei 13.475/2017 (I jato, II turbo-hélice, III convencional, IV helicóptero)
export const MODELOS = congelar([
  { codigo: 'phenom-100ev', fabricante: 'Embraer', modelo: 'Phenom 100EV', designador_icao: 'E50P', propulsao: 'jato' },
  { codigo: 'phenom-300e', fabricante: 'Embraer', modelo: 'Phenom 300E', designador_icao: 'E55P', propulsao: 'jato' },
  { codigo: 'citation-cj3-plus', fabricante: 'Cessna', modelo: 'Citation CJ3+', designador_icao: 'C25B', propulsao: 'jato' },
  { codigo: 'king-air-c90gtx', fabricante: 'Beechcraft', modelo: 'King Air C90GTx', designador_icao: 'BE9L', propulsao: 'turbo_helice' },
  { codigo: 'king-air-250', fabricante: 'Beechcraft', modelo: 'King Air 250', designador_icao: 'BE20', propulsao: 'turbo_helice' },
  { codigo: 'pc-12-ngx', fabricante: 'Pilatus', modelo: 'PC-12 NGX', designador_icao: 'PC12', propulsao: 'turbo_helice' },
  { codigo: 'caravan-208b', fabricante: 'Cessna', modelo: 'Grand Caravan EX', designador_icao: 'C208', propulsao: 'turbo_helice' },
  { codigo: 'baron-g58', fabricante: 'Beechcraft', modelo: 'Baron G58', designador_icao: 'BE58', propulsao: 'convencional' },
  { codigo: 'seneca-v', fabricante: 'Piper', modelo: 'Seneca V', designador_icao: 'PA34', propulsao: 'convencional' }
]);

export const AERODROMOS = congelar([
  { icao: 'SBVT', nome: 'Eurico de Aguiar Salles', municipio: 'Vitória', uf: 'ES', latitude: -20.25806, longitude: -40.28639 },
  { icao: 'SBGR', nome: 'Guarulhos', municipio: 'Guarulhos', uf: 'SP', latitude: -23.43556, longitude: -46.47306 },
  { icao: 'SBSP', nome: 'Congonhas', municipio: 'São Paulo', uf: 'SP', latitude: -23.62611, longitude: -46.65639 },
  { icao: 'SBMT', nome: 'Campo de Marte', municipio: 'São Paulo', uf: 'SP', latitude: -23.50917, longitude: -46.63778 },
  { icao: 'SBRJ', nome: 'Santos Dumont', municipio: 'Rio de Janeiro', uf: 'RJ', latitude: -22.91028, longitude: -43.16306 },
  { icao: 'SBJR', nome: 'Jacarepaguá', municipio: 'Rio de Janeiro', uf: 'RJ', latitude: -22.9875, longitude: -43.37 },
  { icao: 'SBCF', nome: 'Confins', municipio: 'Confins', uf: 'MG', latitude: -19.62444, longitude: -43.97194 },
  { icao: 'SBBH', nome: 'Pampulha', municipio: 'Belo Horizonte', uf: 'MG', latitude: -19.85194, longitude: -43.95056 },
  { icao: 'SBBR', nome: 'Brasília', municipio: 'Brasília', uf: 'DF', latitude: -15.87111, longitude: -47.91861 },
  { icao: 'SBSV', nome: 'Salvador', municipio: 'Salvador', uf: 'BA', latitude: -12.91083, longitude: -38.33111 },
  { icao: 'SBPS', nome: 'Porto Seguro', municipio: 'Porto Seguro', uf: 'BA', latitude: -16.43861, longitude: -39.08083 },
  { icao: 'SBFL', nome: 'Florianópolis', municipio: 'Florianópolis', uf: 'SC', latitude: -27.67028, longitude: -48.5525 },
  { icao: 'SBKP', nome: 'Viracopos', municipio: 'Campinas', uf: 'SP', latitude: -23.00694, longitude: -47.13444 },
  { icao: 'SBGO', nome: 'Goiânia', municipio: 'Goiânia', uf: 'GO', latitude: -16.63194, longitude: -49.22111 },
  { icao: 'SBCB', nome: 'Cabo Frio', municipio: 'Cabo Frio', uf: 'RJ', latitude: -22.92167, longitude: -42.07417 },
  { icao: 'SBME', nome: 'Macaé', municipio: 'Macaé', uf: 'RJ', latitude: -22.34306, longitude: -41.76583 },
  { icao: 'SNLN', nome: 'Linhares', municipio: 'Linhares', uf: 'ES', latitude: -19.35528, longitude: -40.07 },
  { icao: 'SBRP', nome: 'Ribeirão Preto', municipio: 'Ribeirão Preto', uf: 'SP', latitude: -21.13417, longitude: -47.77417 },
  { icao: 'SBUL', nome: 'Uberlândia', municipio: 'Uberlândia', uf: 'MG', latitude: -18.88361, longitude: -48.22528 }
]);

const HABILITACOES = congelar([
  { codigo: 'tipo_e50p', nome: 'Tipo Phenom 100', tipo: 'tipo' },
  { codigo: 'tipo_e55p', nome: 'Tipo Phenom 300', tipo: 'tipo' },
  { codigo: 'tipo_c25b', nome: 'Tipo Citation CJ3', tipo: 'tipo' },
  { codigo: 'tipo_be20', nome: 'Tipo King Air (BE20/BE9L)', tipo: 'tipo' },
  { codigo: 'tipo_pc12', nome: 'Tipo PC-12', tipo: 'tipo' },
  { codigo: 'mlte', nome: 'Multimotor terrestre (MLTE)', tipo: 'classe' },
  { codigo: 'mnte', nome: 'Monomotor terrestre (MNTE)', tipo: 'classe' },
  { codigo: 'ifr', nome: 'Voo por instrumentos (IFR)', tipo: 'ifr' }
]);

// As habilitações que cada modelo exige do piloto. Ilustrativas: o Gabriel confere
const EXIGIDAS = {
  'phenom-100ev': ['tipo_e50p', 'ifr'],
  'phenom-300e': ['tipo_e55p', 'ifr'],
  'citation-cj3-plus': ['tipo_c25b', 'ifr'],
  'king-air-c90gtx': ['tipo_be20', 'mlte', 'ifr'],
  'king-air-250': ['tipo_be20', 'mlte', 'ifr'],
  'pc-12-ngx': ['tipo_pc12', 'ifr'],
  'caravan-208b': ['mnte', 'ifr'],
  'baron-g58': ['mlte', 'ifr'],
  'seneca-v': ['mlte', 'ifr']
};
export const HABILITACOES_EXIGIDAS_POR_MODELO = congelar(
  Object.entries(EXIGIDAS).flatMap(([modelo, codigos]) => codigos.map(habilitacao => ({ modelo, habilitacao })))
);

const TIPOS_DE_DOCUMENTO = congelar([
  { codigo: 'ca', nome: 'Certificado de Aeronavegabilidade (CA)', aplica_a: 'aeronave' },
  { codigo: 'cva', nome: 'Certificado de Verificação de Aeronavegabilidade (CVA)', aplica_a: 'aeronave' },
  { codigo: 'seguro_reta', nome: 'Seguro RETA', aplica_a: 'aeronave' },
  { codigo: 'licenca_de_estacao', nome: 'Licença de estação', aplica_a: 'aeronave' },
  { codigo: 'cma', nome: 'Certificado Médico Aeronáutico (CMA)', aplica_a: 'piloto' },
  { codigo: 'licenca', nome: 'Licença de piloto', aplica_a: 'piloto' },
  { codigo: 'passaporte', nome: 'Passaporte', aplica_a: 'piloto' }
]);

const CATEGORIAS_DE_CUSTO = congelar([
  { codigo: 'combustivel', nome: 'Combustível', ordem: 1 },
  { codigo: 'hangaragem', nome: 'Hangaragem', ordem: 2 },
  { codigo: 'manutencao', nome: 'Manutenção', ordem: 3 },
  { codigo: 'tripulacao', nome: 'Tripulação', ordem: 4 },
  { codigo: 'seguro', nome: 'Seguro', ordem: 5 },
  { codigo: 'tarifas', nome: 'Tarifas', ordem: 6 },
  { codigo: 'comissaria', nome: 'Comissaria', ordem: 7 },
  { codigo: 'gestao', nome: 'Gestão', ordem: 8 }
]);

const SERVICOS = congelar([
  { codigo: 'manutencao', nome: 'Manutenção (RBAC 145)' },
  { codigo: 'fbo', nome: 'FBO e atendimento em solo' },
  { codigo: 'hangaragem', nome: 'Hangaragem' },
  { codigo: 'combustivel', nome: 'Combustível' },
  { codigo: 'seguro', nome: 'Seguro aeronáutico' },
  { codigo: 'comissaria', nome: 'Comissaria de bordo' }
]);

// As tabelas de referência pelo nome no esquema gestao
export const REFERENCIAS = Object.freeze({
  modelos_de_aeronave: MODELOS,
  aerodromos: AERODROMOS,
  habilitacoes: HABILITACOES,
  habilitacoes_exigidas_por_modelo: HABILITACOES_EXIGIDAS_POR_MODELO,
  tipos_de_documento: TIPOS_DE_DOCUMENTO,
  categorias_de_custo: CATEGORIAS_DE_CUSTO,
  servicos: SERVICOS
});
