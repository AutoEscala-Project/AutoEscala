// Os parâmetros do gerador da demonstração (js/gestao/gerador/gerar.js): tudo inventado. Nada vem do ACPM nem de dados
// reais de pessoas ou empresas: sem CPF, CNPJ, telefone ou e-mail.
//
// As matrículas foram conferidas em 03/12/2026 contra o arquivo de dados abertos do RAB da ANAC
// (https://sistemas.anac.gov.br/dadosabertos/Aeronaves/RAB/dados_aeronaves.csv, "Atualizado em: 2026-12-03", 35.109
// marcas, as canceladas inclusive): nenhuma das dez está nele. Antes de trocar ou acrescentar uma, confira de novo.
// Os CANACs dos pilotos não foram conferidos (e a demonstração não tem nenhum): a consulta à CIV da ANAC (civ-api) pede o
// CPF ou a data de nascimento e chama a ANAC a cada vez, e um CANAC inventado poderia ser o de alguém.
// As habilitações que cada modelo exige (js/gestao/referencias.js) são ilustrativas: o Gabriel confere.

/** A organização da demonstração (o mesmo uuid no modo local e na prévia: scripts/semear-gestao-previa.mjs). */
export const ORGANIZACAO_DA_DEMONSTRACAO = Object.freeze({
  id: 'd3e40000-0000-4000-8000-0000000000a2',
  nome: 'Demonstração — Gestão de Aeronaves'
});

export const BASE = 'SBVT';

// Os proprietários. Os cotistas C1 e C2 dividem uma aeronave (60/40)
export const PROPRIETARIOS = Object.freeze([
  { chave: 'A', nome: 'Proprietário A (holding)' },
  { chave: 'B', nome: 'Proprietário B' },
  { chave: 'C1', nome: 'Cotista C1' },
  { chave: 'C2', nome: 'Cotista C2' }
]);

// A frota, toda em SBVT. donos: [chave do proprietário, percentual]. ano e tripulacao_minima: informados pelo operador
// (a rab-api não os devolve). numeroDeSerie e o tipo do CA: a resposta simulada do RAB
export const FROTA = Object.freeze([
  { matricula: 'PS-YAA', modelo: 'phenom-100ev', ano: 2021, tripulacao_minima: 2, donos: [['A', 100]], serie: '50000901' },
  { matricula: 'PS-YAB', modelo: 'phenom-100ev', ano: 2019, tripulacao_minima: 2, donos: [['B', 100]], serie: '50000787' },
  { matricula: 'PS-YAC', modelo: 'phenom-300e', ano: 2022, tripulacao_minima: 2, donos: [['A', 100]], serie: '50501204' },
  { matricula: 'PS-YAD', modelo: 'citation-cj3-plus', ano: 2018, tripulacao_minima: 2, donos: [['B', 100]], serie: '525B0611' },
  { matricula: 'PS-YAE', modelo: 'king-air-c90gtx', ano: 2016, tripulacao_minima: 1, donos: [['A', 100]], serie: 'LJ-2131' },
  { matricula: 'PS-YAF', modelo: 'king-air-250', ano: 2020, tripulacao_minima: 2, donos: [['C1', 60], ['C2', 40]], serie: 'BY-388' },
  { matricula: 'PS-YAG', modelo: 'pc-12-ngx', ano: 2023, tripulacao_minima: 1, donos: [['B', 100]], serie: '2244' },
  { matricula: 'PS-YAH', modelo: 'caravan-208b', ano: 2017, tripulacao_minima: 1, donos: [['A', 100]], serie: '208B5390' },
  { matricula: 'PS-YAI', modelo: 'baron-g58', ano: 2015, tripulacao_minima: 1, donos: [['B', 100]], serie: 'TH-2477' },
  { matricula: 'PS-YAJ', modelo: 'seneca-v', ano: 2014, tripulacao_minima: 1, donos: [['A', 100]], serie: '3449512' }
]);

// Por modelo: a velocidade de cruzeiro (nós), o consumo (litros por hora de voo), o combustível (querosene ou gasolina de
// aviação) e quantas viagens por dia, em média, a aeronave faz
export const DESEMPENHO = Object.freeze({
  'phenom-100ev': { cruzeiro: 390, litrosPorHora: 520, combustivel: 'jet', viagensPorDia: 0.55 },
  'phenom-300e': { cruzeiro: 450, litrosPorHora: 760, combustivel: 'jet', viagensPorDia: 0.55 },
  'citation-cj3-plus': { cruzeiro: 415, litrosPorHora: 720, combustivel: 'jet', viagensPorDia: 0.5 },
  'king-air-c90gtx': { cruzeiro: 270, litrosPorHora: 330, combustivel: 'jet', viagensPorDia: 0.42 },
  'king-air-250': { cruzeiro: 300, litrosPorHora: 400, combustivel: 'jet', viagensPorDia: 0.45 },
  'pc-12-ngx': { cruzeiro: 280, litrosPorHora: 250, combustivel: 'jet', viagensPorDia: 0.45 },
  'caravan-208b': { cruzeiro: 180, litrosPorHora: 210, combustivel: 'jet', viagensPorDia: 0.35 },
  'baron-g58': { cruzeiro: 200, litrosPorHora: 115, combustivel: 'avgas', viagensPorDia: 0.3 },
  'seneca-v': { cruzeiro: 180, litrosPorHora: 95, combustivel: 'avgas', viagensPorDia: 0.25 }
});

// O preço do litro (R$) e o tempo de táxi, subida e descida somado a cada perna (minutos)
export const PRECO_DO_LITRO = Object.freeze({ jet: 7.4, avgas: 12.9 });
export const MINUTOS_ALEM_DO_CRUZEIRO = 18;

// Os destinos das viagens que saem de SBVT, com o peso de cada um (os mais pedidos primeiro). As pernas curtas ficam com
// os aviões a pistão
export const DESTINOS = Object.freeze([
  ['SBGR', 6], ['SBSP', 5], ['SBRJ', 6], ['SBCF', 4], ['SBBR', 4], ['SBSV', 2], ['SBPS', 3], ['SBFL', 2], ['SBMT', 2],
  ['SBKP', 2], ['SBJR', 1], ['SBBH', 3], ['SBCB', 1], ['SBME', 2], ['SNLN', 2], ['SBGO', 1], ['SBRP', 1], ['SBUL', 1]
]);
// Os aviões a pistão não vão além disto (milhas náuticas)
export const ALCANCE_DO_PISTAO = 380;

// Os pilotos, todos em SBVT: nomes comuns, inventados. habilitacoes: os códigos de js/gestao/referencias.js
export const PILOTOS = Object.freeze([
  { nome: 'Rafael Monteiro', curto: 'Rafael', habilitacoes: ['tipo_e50p', 'tipo_e55p', 'mlte', 'ifr'] },
  { nome: 'Juliana Prado', curto: 'Juliana', habilitacoes: ['tipo_e50p', 'tipo_be20', 'mlte', 'ifr'] },
  { nome: 'Marcos Teixeira', curto: 'Marcos', habilitacoes: ['tipo_e55p', 'tipo_c25b', 'mlte', 'ifr'] },
  { nome: 'Camila Duarte', curto: 'Camila', habilitacoes: ['tipo_c25b', 'tipo_e50p', 'mlte', 'ifr'] },
  { nome: 'André Siqueira', curto: 'André', habilitacoes: ['tipo_be20', 'tipo_pc12', 'mlte', 'mnte', 'ifr'] },
  { nome: 'Bruno Carvalhal', curto: 'Bruno', habilitacoes: ['tipo_be20', 'mlte', 'mnte', 'ifr'] },
  { nome: 'Felipe Arantes', curto: 'Felipe', habilitacoes: ['tipo_pc12', 'mnte', 'mlte', 'ifr'] },
  { nome: 'Larissa Moura', curto: 'Larissa', habilitacoes: ['mnte', 'mlte', 'ifr'] },
  { nome: 'Thiago Bastos', curto: 'Thiago', habilitacoes: ['tipo_pc12', 'mnte', 'mlte', 'ifr'] },
  { nome: 'Renata Falcão', curto: 'Renata', habilitacoes: ['tipo_e50p', 'tipo_e55p', 'mlte', 'ifr'] },
  { nome: 'Diego Quintela', curto: 'Diego', habilitacoes: ['tipo_c25b', 'tipo_be20', 'mlte', 'ifr'] },
  { nome: 'Patrícia Lemos', curto: 'Patrícia', habilitacoes: ['tipo_e55p', 'tipo_e50p', 'tipo_be20', 'mlte', 'ifr'] },
  { nome: 'Gustavo Rangel', curto: 'Gustavo', habilitacoes: ['tipo_be20', 'mlte', 'mnte', 'ifr'] },
  { nome: 'Eduardo Sampaio', curto: 'Eduardo', habilitacoes: ['tipo_e50p', 'tipo_c25b', 'tipo_e55p', 'mlte', 'ifr'] }
]);

// Os fornecedores (nomes do alfabeto fonético) e os serviços de cada um
export const FORNECEDORES = Object.freeze([
  { chave: 'alfa', nome: 'Oficina Alfa', servicos: ['manutencao'], rbac145: true },
  { chave: 'bravo', nome: 'FBO Bravo', servicos: ['fbo', 'combustivel'] },
  { chave: 'charlie', nome: 'Hangar Charlie', servicos: ['hangaragem', 'manutencao'], rbac145: true },
  { chave: 'delta', nome: 'Seguradora Delta', servicos: ['seguro'] },
  { chave: 'echo', nome: 'Comissaria Echo', servicos: ['comissaria'] }
]);

// Os custos fixos do mês por modelo (R$): hangar, a parcela do seguro, a tripulação e a taxa de gestão
export const CUSTOS_DO_MES = Object.freeze({
  'phenom-100ev': { hangaragem: 9500, seguro: 6200, tripulacao: 38000, gestao: 9000 },
  'phenom-300e': { hangaragem: 12500, seguro: 9800, tripulacao: 46000, gestao: 11000 },
  'citation-cj3-plus': { hangaragem: 11000, seguro: 8400, tripulacao: 42000, gestao: 10000 },
  'king-air-c90gtx': { hangaragem: 8000, seguro: 4300, tripulacao: 22000, gestao: 7000 },
  'king-air-250': { hangaragem: 9000, seguro: 5600, tripulacao: 36000, gestao: 8000 },
  'pc-12-ngx': { hangaragem: 7500, seguro: 4800, tripulacao: 21000, gestao: 7000 },
  'caravan-208b': { hangaragem: 6500, seguro: 3200, tripulacao: 18000, gestao: 6000 },
  'baron-g58': { hangaragem: 3500, seguro: 1600, tripulacao: 12000, gestao: 4000 },
  'seneca-v': { hangaragem: 3200, seguro: 1400, tripulacao: 11000, gestao: 4000 }
});
// As tarifas (pouso, navegação) por perna, e a comissaria por viagem do proprietário (R$)
export const TARIFAS_POR_PERNA = Object.freeze({ jato: 1450, turbo_helice: 820, convencional: 360 });
export const COMISSARIA_POR_VIAGEM = 1100;
