// O glossário: cada termo da tela numa frase curta, em texto puro. Vai para a dica (o balão que aparece com o mouse, o
// foco do teclado ou um toque; js/dicas.js) e para a seção Glossário do Manual. Os números das regras vêm da
// configuração, para o texto nunca contradizer o motor. Um termo de uma funcionalidade que pode ficar desligada
// (js/funcionalidades.js) diz qual (funcionalidade) e, com ela desligada, some ou troca de texto (textoSem).
import { REVISAO_H, MENOR_VOO_H, GROUND_DURATION_MIN, LIMITE_DE_VOOS_LOCAIS } from './config.js';
import { HORARIO_DO_NOTURNO } from './horarios.js';
import { ligada } from './funcionalidades.js';
import { LIMITES_DA_LEI } from './limites.js';
import { INTERVALO_DO_HANGAR } from './metricas.js';
import { reservaDaMissao } from './combustivel.js';
import { duracaoHm, hm } from './format.js';

// 570 → "9h30"; 660 → "11 h"
const duracao = min => (min % 60 ? duracaoHm(min) : `${min / 60} h`);
const lei = LIMITES_DA_LEI;

// Um grupo por linha: cada passo do redesenho muda só a linha da tela dele
export const TELAS_DO_GLOSSARIO = [
  'Escala',
  'Critérios',
  'Aprovar',
  'Processamento',
  'Pedidos',
  'Recursos',
  'INVAs',
  'Alunos',
  'Cursos',
  'Rodízio'
];

const TERMOS = {
  // Escala
  'horario-livre': { tela: 'Escala', termo: 'Horário livre', texto: 'Sem vaga na 1ª nem na 2ª preferência, o voo foi para o horário livre mais perto da 1ª preferência (empatados, o mais cedo).' },
  'segunda-preferencia': { tela: 'Escala', termo: '2ª preferência', texto: 'O voo ficou na 2ª preferência do aluno: na 1ª não havia avião, instrutor ou horário livre.' },
  'horario-ajustado': { tela: 'Escala', termo: 'Horário ajustado', texto: 'A compactação mudou o horário para fechar um buraco do dia, dentro da regra de Horários escolhida nos critérios.' },
  espera: { tela: 'Escala', termo: 'Lista de espera', texto: 'Sem lugar no horário pedido, o voo vai para outro horário que as limitações do aluno deixam. Só quem não coube em nenhum espera pelo horário pedido, na ordem da fila: a recusa diz o lugar, e a vaga que abrir vai ao 1º que cabe.' },
  conflito: { tela: 'Escala', termo: 'Conflito', texto: 'O voo fixo não vale mais: o instrutor, o avião, o horário ou o pedido mudou, ou outro voo fixo já ocupa o lugar (o agendado na Escala cede o lugar aos outros fixos). Ele fica onde está até ser resolvido em Sugestões.' },
  'voo-fixo': { tela: 'Escala', termo: 'Voo fixo (cadeado)', texto: 'O voo não muda quando a escala é refeita. Fica fixo pelo agendamento na Escala, pela escala aprovada, pelo instrutor escolhido na Escala ou pelo status Atrasado, Em Voo, Pousou ou Cancelado.' },
  'voo-agendado': { tela: 'Escala', termo: 'Voo agendado', texto: 'Marcado pelo operador em “+ Agendar voo”: fica fixo no horário, no recurso e com o instrutor confirmados, e a escala é refeita em volta dele. O Histórico desfaz o agendamento.' },
  'fora-da-regra': {
    tela: 'Escala', termo: 'Fora da regra',
    texto: `O voo agendado na Escala está fora de uma regra que a escala segue sozinha: os horários de decolagem, o pouso do voo de dia até as ${hm(HORARIO_DO_NOTURNO)}, no máximo ${LIMITE_DE_VOOS_LOCAIS} voos locais por horário ou o Ground antes do voo. Ele fica onde foi agendado.`
  },
  'reduzir-combustivel': {
    tela: 'Escala', termo: 'Reduzir combustível',
    texto: `Aluno e instrutor passam do limite de peso do avião com o tanque cheio: o avião sai com menos combustível, o bastante para o voo, o táxi e a reserva (${reservaDaMissao('Voo Local')} min; ${reservaDaMissao('Noturno')} à noite e em IFR).`
  },
  almoco: { tela: 'Escala', termo: 'Sem almoço', texto: 'A escala tenta deixar a cada INVA uma hora livre seguida entre 11:00 e 14:00, antes do Priorizar com, e muda outras missões para isso; desiste dela quando não acha como sem tirar um voo, ou quando o voo é fixo ou do escolhido.' },
  'sem-peso': { tela: 'Escala', termo: 'Sem peso', texto: 'Falta o peso do aluno ou do instrutor: a escala não conferiu o limite de peso do avião. Informe o peso em Alunos ou INVAs.' },
  turma: { tela: 'Escala', termo: 'Turma', texto: `Alunos do mesmo Ground, no mesmo horário e com o mesmo instrutor: uma aula só, de ${duracao(GROUND_DURATION_MIN)}, na sala de Ground.` },
  'missao-do-curso': {
    tela: 'Escala', termo: 'Missão do curso', texto: 'O código da missão no programa do curso (por exemplo, PP-07): a próxima que o aluno ainda não aprovou.',
    funcionalidade: 'progresso', textoSem: 'O código da missão no programa do curso (por exemplo, PP-07).'
  },
  resultado: { funcionalidade: 'progresso', tela: 'Escala', termo: 'Resultado', texto: 'Aprovado ou Reprovado na missão do curso. A reprovada volta a ser a próxima; Pendente desfaz um engano.' },
  status: { tela: 'Escala', termo: 'Status', texto: 'Pendente, Confirmado, Atrasado (pede a nova decolagem), Em Voo, Pousou (no Ground e no simulador, Concluída) ou Cancelado (pede o motivo). Os quatro últimos fixam o voo.' },
  'tempo-parado': {
    tela: 'Escala', termo: 'Tempo parado',
    texto: `O tempo entre um voo e o seguinte de cada instrutor e de cada avião, sem os cancelados. Parado ${INTERVALO_DO_HANGAR / 60} h ou mais, o avião volta para o hangar (uma saída).`,
    funcionalidade: 'hangar',
    textoSem: `O tempo entre um voo e o seguinte de cada instrutor e de cada avião, sem os cancelados. Nos critérios INVA e Avião, a compactação evita mais a parada de avião de ${INTERVALO_DO_HANGAR / 60} h ou mais.`
  },
  'restricoes-do-operador': { tela: 'Escala', termo: 'Restrições do operador', texto: 'O que o operador pôs à mão nesta data, num lugar só, no alto da Escala: os horários fechados, os voos agendados, os instrutores escolhidos e os voos tirados da escala. O botão diz quantas são.' },
  soltar: { tela: 'Escala', termo: 'Soltar', texto: 'Devolve ao app o voo agendado: ele escolhe de novo o horário, o recurso e o instrutor. Só na escala não aprovada; o voo em conflito se solta pelas Sugestões. Desligado, o botão diz por quê.' },
  'editar-voo': { tela: 'Escala', termo: 'Editar o voo', texto: 'Todos os campos do voo: aluno, missão, recurso, horário, duração, instrutor e status. Na escala aprovada só ele muda; fora dela, a pergunta vem antes, e a escala inteira é refeita.' },
  'restricoes-do-voo': {
    tela: 'Escala', termo: 'Restrições', texto: 'O que o app lê para encaixar o pedido: o tipo de recurso, o instrutor, a prioridade, as preferências e a duração. O horário do pedido da agenda aparece aqui e muda em Pedidos ou no editor do voo.',
    funcionalidade: 'prioridade', textoSem: 'O que o app lê para encaixar o pedido: o tipo de recurso, o instrutor, as preferências e a duração. O horário do pedido da agenda aparece aqui e muda em Pedidos ou no editor do voo.'
  },
  'listas-do-painel': { tela: 'Escala', termo: 'Listas (painel)', texto: 'Na tela grande, duas listas lado a lado, com as mesmas colunas: a página começa na da esquerda e continua na da direita. Automático: duas a partir de 1.600 px de largura, quando cabem.' },
  'painel-missoes': { tela: 'Escala', termo: 'Missões (painel)', texto: 'O quadro do painel com os voos e aulas do dia, pelo horário, sem separar partidas e chegadas; o voo sai 30 minutos depois do fim, e a aula de Ground no fim. É o padrão do painel e da TV; Configurar painel muda o quadro e as colunas.' },
  metar: { tela: 'Escala', termo: 'METAR', texto: 'A observação meteorológica oficial do aeródromo, de hora em hora (o SPECI, quando o tempo muda). O pé do painel mostra a de Pampulha (SBBH) e a de Confins (SBCF), da REDEMET; a hora da observação, em Z, vem na mensagem.' },
  taf: { tela: 'Escala', termo: 'TAF', texto: 'A previsão oficial do aeródromo para as próximas horas. No painel, cada mudança (BECMG, TEMPO, PROB, FM) começa uma linha; sem TAF em vigor, a caixa avisa.' },

  // Critérios da compactação
  buracos: { tela: 'Critérios', termo: 'Redução de ociosidade', texto: 'O que a compactação diminui primeiro: o tempo parado dos instrutores (INVA), o dos aviões (Avião) ou os maiores buracos, de qualquer um.' },
  'criterio-inva': { tela: 'Critérios', termo: 'INVA', texto: 'INVA é o instrutor de voo. Neste critério, a compactação fecha primeiro o tempo parado dos instrutores entre um voo e o seguinte.' },
  'criterio-aviao': {
    tela: 'Critérios', termo: 'Avião', texto: 'A compactação fecha primeiro o tempo parado dos aviões e evita que o avião volte para o hangar no meio do dia.',
    funcionalidade: 'hangar', textoSem: `A compactação fecha primeiro o tempo parado dos aviões e evita as paradas de ${INTERVALO_DO_HANGAR / 60} h ou mais no meio do dia.`
  },
  'criterio-maior': { tela: 'Critérios', termo: 'Maior buraco', texto: 'A compactação fecha primeiro os maiores buracos do dia, de instrutor ou de avião.' },
  horarios: { tela: 'Critérios', termo: 'Horários', texto: 'Até onde a compactação pode mudar o horário dos voos: no horário do pedido (o exato do pedido; sem ele, qualquer horário da lista), só entre a 1ª e a 2ª preferência, ou não mudar.' },
  'criterio-disponibilidade': { tela: 'Critérios', termo: 'Na disponibilidade', texto: 'O voo pode mudar para qualquer horário da lista; o pedido com o horário exato fica nele.' },
  'criterio-preferencias': { tela: 'Critérios', termo: 'Só 1ª e 2ª', texto: 'O voo só muda entre a 1ª e a 2ª preferência do aluno.' },
  'criterio-fixos': { tela: 'Critérios', termo: 'Não mudar', texto: 'Os horários ficam onde a escala pôs; só os instrutores podem trocar.' },
  'criterios-travados': { tela: 'Critérios', termo: 'Critérios travados', texto: 'Com a escala aprovada, os voos fixos não mudam: reabra a escala para mudar os critérios.' },

  // Aprovar (H: a tela dela, depois da Escala), na ordem dos blocos: as pendências, a aprovação e as exportações
  pendencias: { tela: 'Aprovar', termo: 'Pendências', texto: 'Os avisos da data que pedem algo, os erros antes dos avisos, cada um com o link para a tela onde se resolve. Nenhuma pendência impede a aprovação.' },
  'aprovar-escala': { tela: 'Aprovar', termo: 'Aprovar escala', texto: 'Fixa exatamente os voos da tela, sem refazer a escala: depois disso, uma alteração não tira ninguém do lugar, e a de um voo na Escala muda só ele. O pedido novo entra em volta, e o voo impossível vira conflito.' },
  'fixar-voos-novos': { tela: 'Aprovar', termo: 'Fixar os voos novos', texto: 'Na escala aprovada, fixa onde estão os voos que entraram depois da aprovação (o da lista de espera no lugar de um cancelado, por exemplo); os outros voos não mudam.' },
  reabrir: { tela: 'Aprovar', termo: 'Reabrir', texto: 'Solta os voos, menos os postos à mão na Escala e os fixos pelo status, e a escala volta a ser refeita inteira a cada alteração. Fica registrado quando e por quem.' },
  exportacoes: { tela: 'Aprovar', termo: 'Exportações', texto: 'O CSV, o PDF e o Excel da escala, cada um com quando e por quem o Operador ou o Administrador o baixou por último. O que ficou para trás (a escala mudou depois) se baixa de novo.' },

  // Processamento (G2: a Demanda saiu; os termos das restrições do voo ficam aqui)
  'atualizar-a-escala': { tela: 'Processamento', termo: 'Atualizar a escala', texto: 'Põe na escala os pedidos que não estão nela, leva aos voos os pedidos editados, tira os cancelados (a vaga vai ao 1º da lista de espera) e troca a missão do curso que o programa passou. Antes, confere se a escala mudou em outro computador.' },
  'fora-da-escala': { tela: 'Processamento', termo: 'Tirar da escala', texto: 'O voo sai da escala desta data, e o pedido continua registrado. Pôr de volta na escala o devolve; na escala aprovada, para o lugar fixo dele, sem refazer a escala.' },
  'pedido-dispensado': { tela: 'Processamento', termo: 'Tirado desta data', texto: 'O pedido que saiu desta data antes (o voo dele não existe mais) não entra sozinho: Trazer de volta o põe na escala de novo.' },
  recomecar: { tela: 'Processamento', termo: 'Recomeçar pelos pedidos', texto: 'Cada pedido volta ao que pede, sem as restrições nem o lugar fixo; saem os voos sem pedido e os dos pedidos cancelados; ficam o voo em andamento, o com resultado e o tirado da escala. Reabre a escala aprovada.' },
  preferencias: { tela: 'Processamento', termo: 'Preferências', texto: 'Os horários que o aluno prefere, entre os da categoria do avião. Sem vaga neles, a escala usa o horário livre mais perto da 1ª.' },
  'instrutor-escolhido': { tela: 'Processamento', termo: 'Instrutor', texto: 'Automático: o app escolhe. Um instrutor escolhido pelo operador vale mais: a escala põe o aluno com ele (o horário e o avião em volta dele) e não o troca.' },
  duracao: { tela: 'Processamento', termo: 'Duração', texto: `As horas do voo, de uma vez. O Ground tem ${duracao(GROUND_DURATION_MIN)}. Para dois voos do aluno no mesmo dia, registre dois pedidos.` },
  prioridade: { funcionalidade: 'prioridade', tela: 'Processamento', termo: 'Prioridade', texto: 'De 1 a 5, e 1 é a mais alta: o pedido de prioridade mais alta é escalado antes. Com a mesma prioridade, quem agendou primeiro vai antes; o pedido posto à mão, depois.' },
  'fora-da-ordem': { funcionalidade: 'progresso', tela: 'Processamento', termo: 'Fora da ordem', texto: 'A missão do curso que o programa ainda não libera (falta uma anterior ou a fase não abriu), a já aprovada, a dispensada ou a que o aluno já tem em outro voo do dia. Escolhê-la pede confirmação, e o histórico diz por quê.' },
  'curso-encerrado': { funcionalidade: 'progresso', tela: 'Processamento', termo: 'Curso encerrado', texto: 'O curso do aluno foi encerrado em Cursos. A próxima missão e as outras do curso continuam, mas cada uma pede confirmação, aqui e no agendamento, e o histórico diz que o curso estava encerrado.' },

  // Pedidos
  'editar-pedido': { tela: 'Pedidos', termo: 'Editar pedido', texto: 'Muda a missão, o recurso, os horários, a duração e a observação, sem mudar o lugar dele na fila. A data e o aluno não mudam: para outra data, cancele e use “Registrar de novo…”. O voo muda na hora ou com “Atualizar a escala”.' },
  'segunda-preferencia-do-pedido': { tela: 'Pedidos', termo: '2ª preferência do pedido', texto: 'Opcional: outro horário exato, da mesma lista do recurso, para quando o da 1ª não couber. O Noturno e o Voo Solo têm um horário só.' },
  'missao-do-pedido': { tela: 'Pedidos', termo: 'Fase / missão do pedido', texto: 'Para o aluno de um curso, as missões do programa dele, por fase, sem as dispensadas; sem curso, os tipos de missão. A missão do curso traz o recurso e as horas dela e vai com o pedido para a escala.' },
  'recurso-do-pedido': { tela: 'Pedidos', termo: 'Recurso do pedido', texto: 'O tipo de avião, o simulador ou a sala que a missão permite, escolhido no pedido. Ele decide os horários (os de decolagem dele, em Recursos) e vai com o pedido para a escala.' },
  'setimo-voo-local': { tela: 'Pedidos', termo: `${LIMITE_DE_VOOS_LOCAIS + 1}º voo local`, texto: `No máximo ${LIMITE_DE_VOOS_LOCAIS} voos locais (Voo Local, Voo Solo e TGL) saem no mesmo horário. Com “Registrar mesmo assim”, o ${LIMITE_DE_VOOS_LOCAIS + 1}º guarda quem confirmou e voa no horário, a mais; com “Sem confirmar o ${LIMITE_DE_VOOS_LOCAIS + 1}º”, e o motor o põe em outro horário ou na lista de espera.` },
  excecao: { tela: 'Pedidos', termo: 'Exceção da Coordenação', texto: 'Registra o pedido depois do prazo (13:00 da véspera; a segunda, sábado às 10:00): ele fica marcado como exceção, para auditoria. Editar um pedido depois do prazo também é dela.' },

  // Recursos
  'horario-fechado-na-data': { tela: 'Recursos', termo: 'Horário apagado', texto: 'O horário está fechado nesta data (Escala › Restrições do operador › Horários fechados nesta data): nesta data, nenhum voo nem aula de Ground da categoria sai nele. Ele continua na lista para as outras datas.' },
  fechamentos: { tela: 'Escala', termo: 'Horários fechados', texto: 'Os intervalos desta data em que a escola não opera, para todos os recursos ou para as categorias marcadas (em Restrições do operador, na Escala). Nenhum voo nem aula de Ground sai neles; a data seguinte começa com o dia todo aberto.' },
  'horarios-de-decolagem': { tela: 'Recursos', termo: 'Horários de decolagem', texto: 'Os horários em que cada categoria pode decolar (o PA-34 tem os seus). Valem para todas as datas e ficam no detalhe da categoria, em Recursos (o cabeçalho dela na lista).' },
  'horas-disponiveis': {
    tela: 'Recursos', termo: 'Horas disponíveis',
    texto: `Quanto o avião ainda pode voar até a revisão de ${REVISAO_H} horas, no início desta data. Sem horas para um voo de ${MENOR_VOO_H} h, ele para e a escala avisa.`
  },
  hangar: { funcionalidade: 'hangar', tela: 'Recursos', termo: 'Ordem no hangar', texto: 'Da frente para o fundo, sempre com todos os aviões ativos (o item do alto da lista de Recursos): entre aviões livres, o da frente sai primeiro.' },
  noturno: { tela: 'Escala', termo: 'Noturno', texto: 'Missão de dois dias, num avião só: sai às 17:30 para BH (1 h de translado) e voa 3 h de noturno em BH; no dia seguinte, a volta decola de BH às 07:30, e o instrutor, o aluno e o avião ficam livres às 10:10.' },
  'so-vfr': { tela: 'Recursos', termo: 'Só VFR', texto: 'Avião não homologado IFR: voa as missões VFR, e nenhum voo IFR (IFR, cheques IFR, o noturno do PC) vai para ele. Marque no detalhe do avião, em Recursos.' },
  'habilitacao-propria': { tela: 'Recursos', termo: 'Habilitação própria', texto: 'O que o próprio recurso exige do instrutor, além da habilitação do tipo: uma habilitação só dele (por exemplo, a do PR-VOM), marcada no detalhe do recurso, em Recursos. Marque-a no instrutor em INVAs › Habilitações.' },
  'so-parafuso': { tela: 'Recursos', termo: 'Só Parafuso', texto: 'Avião reservado para a missão de Parafuso no C152: as outras missões não usam ele, e o Parafuso só voa nele. Marque no detalhe do avião, em Recursos.' },

  // INVAs
  'vem-nesta-data': { tela: 'INVAs', termo: 'Vem', texto: 'Marcado, o instrutor vem nesta data (a aberta no trilho, que nem sempre é hoje) e pode começar missões dentro das faixas dele, sem tocar as pausas.' },
  faixas: { tela: 'INVAs', termo: 'Pode decolar', texto: 'As faixas do instrutor nesta data, de … até …: a missão começa dentro de uma faixa e pode terminar depois dela (o Até não entra: até 17:30 não inclui o Noturno). Um turno é uma faixa pronta; meio dia, uma faixa digitada.' },
  pausa: { tela: 'INVAs', termo: 'Pausa', texto: 'Um intervalo em que o instrutor não voa nesta data, nem dentro de uma faixa: o almoço, por exemplo. Nenhuma missão dele toca a pausa, nem a que começou antes dela. A que cobre 1 h entre 11:00 e 14:00 é o almoço dele.' },
  checador: { tela: 'INVAs', termo: 'Checador', texto: 'O voo de cheque exige três marcas do checador: o curso (PP ou PC), o motor (MNTE ou MLTE) e as regras (VFR ou IFR). O Cheque PC MLTE IFR, por exemplo, pede PC, MLTE e IFR.' },
  'filtro-das-habilitacoes': { tela: 'INVAs', termo: 'Filtro das habilitações', texto: 'Mostra só os instrutores que têm todas as habilitações marcadas: Noturno e C172 mostram quem tem as duas. Sem nenhuma marcada, mostra todos.' },
  'fora-do-app': { tela: 'INVAs', termo: 'Fora do app', texto: 'Horas de voo do instrutor em outro lugar (outra escola, por exemplo). Entram nos limites da lei do mês e do ano.' },
  'limites-da-lei': {
    tela: 'INVAs', termo: 'Limites da lei',
    texto: `Por dia, ${duracao(lei.vooPorJornadaMin)} de voo e ${duracao(lei.jornadaMin)} de jornada; ${lei.vooMesH} h no mês e ${lei.vooAnoH} h no ano; ${duracao(lei.repousoMin)} de repouso entre um dia e outro (Lei 13.475/2017).`
  },

  // Alunos
  limitacoes: { tela: 'Alunos', termo: 'Limitações', texto: 'Duras para a escala: em Só voa no, os tipos de avião ou de simulador do aluno; em Pode voar, quando a missão pode começar (pode terminar depois), em todas as datas ou nos dias marcados. Fora delas, o pedido é recusado.' },
  'voa-com': { tela: 'Alunos', termo: 'Priorizar com', texto: 'Os instrutores do aluno: escolhe o instrutor, não o horário (que é da fila). A escala o põe com um deles sempre que algum pode. Sem nenhum que possa, com outro, com aviso; na disputa pelo mesmo horário, o aviso diz quem ficou com ele.' },
  'nao-escalar-com': { tela: 'Alunos', termo: 'Não escalar com', texto: 'Instrutores que nunca voam com este aluno: a escala não põe o aluno com eles por nenhum caminho; o voo posto à mão com um deles fica em conflito.' },
  progresso: { funcionalidade: 'progresso', tela: 'Alunos', termo: 'Progresso', texto: 'Missões do curso aprovadas sobre o total do programa, a fase em que o aluno está (no curso com mais de uma) e a próxima missão.' },
  'missao-anterior': { funcionalidade: 'progresso', tela: 'Alunos', termo: 'Missão anterior', texto: 'O último resultado do aluno no curso dele, aprovado ou reprovado, pela data: a missão, o resultado, a data, quem registrou e “sem voo” quando não veio de um voo.' },
  'missao-atual': { funcionalidade: 'progresso', tela: 'Alunos', termo: 'Missão atual', texto: 'A primeira missão liberada pelas regras do programa, na ordem do curso (o Noturno pela noite). As outras liberadas ao mesmo tempo vêm em “Também liberadas”.' },
  'resultado-sem-voo': { funcionalidade: 'progresso', tela: 'Alunos', termo: 'Resultado sem voo', texto: 'O resultado de uma missão do curso feita fora da escala do app, com a data (até hoje). A missão que tem voo na data aberta é registrada no voo; a fora da ordem pede confirmação.' },
  'colocar-no-curso': { funcionalidade: 'progresso', tela: 'Alunos', termo: 'Colocar no curso', texto: 'Para o aluno que chega no meio do curso: aprova sem voo as missões antes da escolhida, na ordem do curso, menos as já aprovadas e as dispensadas. O Histórico desfaz.' },
  inativo: { tela: 'Alunos', termo: 'Inativo', texto: 'Com “Ativo” desligado na linha (um clique; outro liga de novo): de hoje em diante não entra em pedido nem em voo novo. As datas passadas e os dados ficam; “Mostrar inativos” mostra a linha.' },
  'filtro-dos-cursos': { tela: 'Alunos', termo: 'Filtro dos cursos', texto: 'Mostra só os alunos de algum dos cursos marcados, em Alunos e no Processamento (cada tela com as marcas dela): PP e PC mostram os alunos dos dois. “Sem curso” mostra quem não tem curso; sem nenhum marcado, mostra todos.' },
  'nome-completo': { tela: 'Alunos', termo: 'Nome completo', texto: 'O nome civil inteiro, nos dados pessoais: não vai para a escala, o CSV, o PDF, a TV nem o Gestor, e a busca o acha. O nome da escala é o do cadastro.' },
  'curso-homologado': { tela: 'Alunos', termo: 'Curso homologado', texto: 'Na análise da CIV (ANAC e CIV): o curso do CIAC em que as horas foram feitas. Com ele, o RBAC 61 pede menos horas (PP: 35 h em vez de 40; PC: 150 h em vez de 200).' },

  // Cursos
  'fase-do-curso': {
    tela: 'Cursos', termo: 'Fase do curso',
    texto: 'Um grupo de missões do programa. A fase abre depois das fases anteriores, desde o início do curso ou depois das fases escolhidas, e fica completa com todas as missões dela feitas.'
  },
  'alunos-na-fase': { funcionalidade: 'progresso', tela: 'Cursos', termo: 'Alunos na fase', texto: 'Os alunos do curso que estão nesta fase: a primeira fase aberta em que ainda falta missão para eles (a do progresso, em Alunos). Quem concluiu o curso não conta.' },
  'quando-voar': {
    tela: 'Cursos', termo: 'Quando voar',
    texto: 'Depois das anteriores: espera as anteriores da fase. Livre na fase: voa com a fase aberta; as seguintes não esperam por ela, mas a fase só fica completa com ela. Depois de: espera só as missões escolhidas, anteriores a ela.'
  },
  dispensada: {
    tela: 'Cursos', termo: 'Dispensada', texto: 'A missão vale como feita para todos os alunos do curso: não é sugerida e não entra no total do progresso.',
    funcionalidade: 'progresso', textoSem: 'A missão vale como feita para todos os alunos do curso.'
  },
  'trecho-do-noturno': {
    tela: 'Cursos', termo: 'Trecho do Noturno',
    texto: 'O Noturno é um voo só em três trechos: a ida para BH, a noite em BH e a volta no dia seguinte. No programa, as missões dos trechos vêm juntas na fase; a próxima missão oferece a noite, e o resultado dela vale para os três.',
    funcionalidade: 'progresso',
    textoSem: 'O Noturno é um voo só em três trechos: a ida para BH, a noite em BH e a volta no dia seguinte. No programa, as missões dos trechos vêm juntas na fase.'
  },
  'habilitacoes-da-missao': { tela: 'Cursos', termo: 'Habilitações que o INVA precisa', texto: 'O que a missão do curso exige do INVA além da missão e do recurso, como o Endosso Solo. Marque antes os INVAs que a têm: sem nenhum INVA ativo com ela, os voos da missão ficam fora da escala.' },

  // Rodízio
  rodizio: { tela: 'Rodízio', termo: 'Rodízio', texto: 'Os voos de cheque, MLTE, noturno e C172 seguem uma fila por categoria: vai o primeiro livre; quem voou vai para o fim na data seguinte.' }
};

// O glossário com as funcionalidades que estaLigada diz: o termo da desligada sai, ou troca o texto
export const montarGlossario = estaLigada => Object.fromEntries(Object.entries(TERMOS)
  .filter(([, t]) => !t.funcionalidade || t.textoSem || estaLigada(t.funcionalidade))
  .map(([id, { tela, termo, texto, funcionalidade, textoSem }]) => [id, { tela, termo, texto: funcionalidade && textoSem && !estaLigada(funcionalidade) ? textoSem : texto }]));

export const GLOSSARIO = montarGlossario(ligada);
