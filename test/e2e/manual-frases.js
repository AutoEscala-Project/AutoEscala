// As frases que o Manual não diz mais e as que ele precisa dizer (app.spec.js, "o botão Manual abre…"), em um bloco por
// tela: o passo que muda uma tela muda o Manual dela e só o bloco dela aqui (A: Alunos; B: Recursos; C: Instrutores; D2:
// Pedidos; G1: as restrições do voo; G2: o Processamento, no lugar da Demanda; H: a Escala e Aprovar)

// Nada das regras e dos nomes antigos ("Desfazer", o botão que a Demanda teve, só nela: o dos dados pessoais, F2, é outro)
const ANTIGAS = {
  // J (N11): as janelas de operação deixam de ser uma entidade; os horários fechados nesta data no lugar delas
  janelas: ['Janelas de operação:', 'Desligar uma janela tira da escala', 'dentro das janelas de operação abertas', 'Janelas do dia', 'valem por janela'],
  geral: ['A01', 'A09', 'Gerar escala', 'Preencher exemplo', 'Link Blindado', 'Importar Solicitações da Agenda',
    'Vai voar?', 'Início pref', 'Exportar CSV', 'Emitir PDF', 'Turno rápido', 'Cada cartão', 'campo Data', 'Equipamento', 'Bloquear',
    'Sessões', 'sessão', 'Desfazer da Demanda', 'Escala de Voo', 'Por avião e sala', 'Avião / sala', 'Aviões e salas', 'o botão ao lado de Alunos', 'As abas seguem a ordem de uso', 'ao lado do nome das abas'],
  // A data aberta é escolhida no calendário do trilho (sem as setas e sem o calendário da Agenda), e um domingo não abre
  casca: ['setas ‹ ›', 'use as setas', 'com um calendário', 'o app pula o domingo',
    // linha-fix-escala-sem-caixas: sem a data no topo e sem "Fixar ao lado"
    'Fixar o calendário ao lado da tela', 'botão da data', 'Confira a data no topo', '(em cima dela no celular)',
    // linha-fix-polimento-da-tela: a data sai do alto do trilho aberto; os cadastros, o Rodízio e o BI saem da linha
    'Confira a data no alto do trilho', 'o botão no alto do trilho', 'O número no alto do trilho', 'o Rodízio e o BI',
    // Revisão do polimento: o link Escala abre os Pedidos (não a última etapa)
    'volta para a última etapa aberta',
    'Ao lado dela (ou embaixo, quando não cabe) ficam os cadastros', 'Restrições é a gaveta', 'é a gaveta com o que o app lê'],
  // O "+" do mapa fica ao lado do nome do recurso; o mapa abre com os recursos nas colunas, e o Manual não fala dele
  // como linhas
  // A planilha na aba nova: as linhas seguem os horários do dia (sem a linha do almoço) e o Excel não baixa direto
  planilha: ['O voo das 11:30 vai na linha do almoço', 'vai na linha anterior com o horário real ao lado do nome', 'Baixar a escala no modelo Excel'],
  escala: ['no fim de cada linha', 'ao lado do nome de cada linha', 'as linhas livres', 'de uma linha do mapa', 'a linha dele não agenda',
    // linha-fix-escala-sem-caixas: sem as caixas do resumo (o que não entrou, os conflitos e os avisos ficam no trilho)
    'caixa vermelha', 'caixa amarela', 'As caixas abrem recolhidas',
    // H: o link da escala é "Copiar o link", em Aprovar; os horários fechados ficam em Restrições do operador
    'Compartilhar', 'no alto da Escala, entre a barra das vistas e a dos critérios', 'Horários fechados nesta data, no alto da Escala',
    // H: os arquivos se baixam em Aprovar, não na Escala
    'ajuste o que for preciso e baixe o CSV'],
  // O Operador não muda os Cursos nem os limites da lei
  perfis: ['altera tudo e opera a escala'],
  // A coluna de quem vem é "Vem" (a data aberta não é sempre hoje); o filtro das habilitações tem várias marcas. C: sem a
  // grade, as janelas, as duas vistas, "Aplicar turno", "Manhã" e "Tarde", o painel das habilitações e o dos dados pessoais
  instrutores: ['o interruptor de quem vem', 'filtro por habilitação', 'Aplicar turno', 'Clique numa janela',
    'Editar habilitações', 'as janelas de cada um', 'feche o painel', 'o botão na linha', 'um cartão por pessoa', 'nos períodos do voo',
    'Instrutores › Cadastro', 'em Instrutores',
    // C, "regra": a missão começa numa faixa e pode terminar depois dela (decisão 1 do Pedro)
    'o voo inteiro do instrutor cabe numa faixa', 'disponível durante o voo inteiro', 'durante todo o voo', 'precisa estar disponível na noite'],
  // O 7º voo local não fica mais indisponível: o app avisa e pede a confirmação (F1c). D2: a tela é Pedidos (lista e
  // detalhe, por estado), sem a coluna Situação
  pedidos: ['o horário fica indisponível, e o app diz o próximo horário possível', 'Ainda não importado', 'a coluna Situação', 'Importar pedidos da agenda',
    'Importar da agenda',
    // E: a importação também tira os cancelados (a conciliação), e o voo do cancelado não se tira mais no Voa
    'só acrescenta, nunca apaga nem repete', 'o aviso diz para tirá-lo no Voa',
    // A decisão do Pedro (2026-11-28): a lista de espera vem antes do pedido de outro horário, também na não aprovada
    'na escala não aprovada, a vaga pode ir a um pedido que estava em outro horário',
    // Pedro, 30/11: não há mais aprovação de pedidos ("there should only be pedidos from now on"): sem os grupos, os botões
    // e os avisos dela, e o 7º voo local sem a confirmação não é "na lista de espera" (o motor o põe em outro horário)
    'Aguardando aprovação', 'Aprovados e Cancelados', 'Registrar e aprovar', 'Registrar sem aprovar', 'Aprovar todos', 'Retirar aprovação',
    'aguardam a aprovação', 'que aguardam aprovação', 'aguardando aprovação', 'O pedido aprovado da data aberta', 'Aprovado por importação anterior',
    'ou retirar a aprovação', 'não tem a aprovação retirada', 'Registrar na lista de espera', 'também o local registrado na lista de espera',
    'aprove os pedidos que a secretaria registrou', 'os seus nascem aprovados', 'O pedido não muda depois de registrado'],
  // O peso vem antes do curso em Alunos; Alunos é lista e detalhe (F2): sem as colunas de Instrutores, sem o cartão no
  // celular, os dados pessoais na seção do aluno (o painel fica para os instrutores)
  // A: sem o link para a Demanda (os voos da data ficam em "Nesta data"), e a secretaria não altera os dados pessoais
  alunos: ['Nome, CANAC, curso e peso', 'Nome, CANAC, peso e curso', 'as três primeiras colunas', 'A barra é a de Instrutores',
    'o cadastro de Alunos e o de Instrutores mostram', 'o botão na linha do aluno ou do instrutor', 'Abrir a Demanda',
    'também as alterações da secretaria', 'grava os cinco de uma vez'],
  // Cursos mostra um curso de cada vez (sem "todos")
  cursos: ['mostra um curso só ou todos'],
  // G1: as colunas do tipo, do instrutor, das preferências, da duração e da prioridade saíram da Demanda para as restrições
  // do pedido, com a missão do curso ("Usar a do programa", "Trocar…")
  demanda: ['Próxima: PP-07 · Usar', 'Outra missão…', 'Missão e Recurso (só aparecem', 'sem os de Não escalar com do aluno',
    'na Demanda para o dia vale mais',
    // G2: a Demanda saiu (o Voa, "+ missão", "Pôr um aluno na demanda", "Limpar demanda", "Importar pedidos aprovados")
    'Pôr um aluno na demanda', 'Limpar demanda', 'Importar pedidos aprovados', 'Só quem voa', 'Ligue Voa', 'na linha da Demanda',
    'continua na demanda até Tirar da escala', 'Importar os põe lá', 'saiu da demanda', 'mudou depois na Demanda', 'O filtro dos cursos é um só nas duas telas'],
  // Recursos em duas vistas (não mais em duas partes), com as categorias marcadas na barra
  recursos: ['3 de 26 recursos', 'A aba tem duas partes', 'Escolha uma categoria para ver só a frota dela', 'na Frota, em “Vale para todas as datas”',
    'Veja na aba Recursos se ele está ligado',
    // B: Recursos é lista e detalhe; sem as duas vistas, sem o filtro das categorias e sem a tabela da Disponibilidade do dia
    'Duas vistas, com a busca e as categorias valendo nas duas', 'os recursos de alguma das marcadas', 'Categoria: C152 ou PA-34',
    'abre o Cadastro com o formulário', 'cujo botão mostra o mesmo número', 'Veja em Recursos, na Disponibilidade do dia', 'A tabela da Disponibilidade do dia']
};

// Os nomes dos botões e das vistas, e as regras em vigor
const NOVAS = {
  casca: ['menu da conta', 'Confira a data no trilho, em cima dos avisos', 'em cima dela nas telas mais estreitas, como o celular e o tablet',
    'começa recolhido numa linha só, com a data e o número de avisos', 'os grupos da escala com dois itens ou mais têm um resumo', 'Recolher o calendário', 'Recolher os avisos da data', 'fica guardado neste navegador', 'os avisos da data',
    'os aviões parados ou perto da revisão de 50 horas, os pedidos', 'leva à tela onde se resolve, quando você a vê',
    // linha-fix-polimento-da-tela: a navegação do topo, a linha só na Escala, o botão das tarefas, o X do calendário e a Análise
    'A navegação fica no topo, na barra azul com o nome do app: Escala, Alunos, INVAs, Recursos, Cursos, Rodízio e Análise',
    'a tela aberta fica em dourado, sublinhada', 'Na Escala, embaixo do topo, a linha segue as etapas do dia', 'Tarefas, no fim da fileira dos cartões',
    'O link Escala abre os Pedidos.', 'o X ao lado das setas do mês', 'o botão do calendário, no mesmo lugar, abre de novo', 'Análise'],
  perfis: ['na primeira data que ainda aceita pedidos'],
  // H: a tela Aprovar
  aprovar: ['Nenhuma pendência impede a aprovação', 'fixa exatamente os voos da tela', 'A escala mudou depois da exportação', 'Copiar o link',
    'O Excel abre numa aba nova, para conferir', 'vale por 1 hora', 'uma linha por horário de decolagem da categoria', 'quando a aba nova mostrou a planilha',
    'Aprovar: confira as pendências', 'CSV gera o arquivo do lançamento no portal'],
  escala: ['Atualizada às', 'Ver todos', 'Restrições do operador', 'Soltar, só na escala ainda não aprovada', 'Por recurso',
    // linha-fix-escala-sem-caixas: os alertas da escala nos avisos da data, no trilho
    'ficam nos avisos da data, no trilho, ao lado do calendário', 'os voos com quem está inativo no cadastro (com Refazer a escala',
    // Os horários fechados nesta data, no alto da Escala (B): o bloco, o aviso do trilho e a pergunta
    'o bloco em Restrições do operador, no alto da Escala', 'Na escala que não está aprovada, Fechar e o ✕ perguntam antes',
    // O agendamento na Escala (mover e encaixar, as turmas, as alternativas, a prévia, os avisos), o voo agendado no
    // Processamento, as alterações dos cursos fora do Histórico e o peso aceito
    'Encaixar o voo', 'Mover o voo', 'Entrar na turma das', 'Horários livres', 'O que muda na escala', 'Agendar mesmo assim',
    'agendado 10:10', 'fora da regra', 'ao lado do nome de cada recurso (ou instrutor)', 'não entram no Histórico da data', 'de 1 a 300 kg',
    // Acima do limite de voos locais do horário, todo voo local agendado pede a confirmação (não só o 7º)
    'mais de 6 voos locais no mesmo horário',
    // O voo com resultado não é desfeito, também com o progresso desligado
    'o que já tem resultado nem o voo que mudou depois nas restrições',
    // B1 (Pedro, 29/11): o voo que já decolou é história: sem conflito com o que muda depois, só o status no editor, o pedido
    // dele sem cancelar nem editar
    'é história', 'só muda o status (de Em Voo para Pousou, por exemplo)', 'ele não é cancelado nem editado',
    'o instrutor do voo que já decolou é só o nome, sem a troca'],
  // G2: o Processamento (a lista com a situação, a lista de espera, "Atualizar a escala", as ações e a resposta delas)
  processamento: ['Em espera às 08:20 · 1º', 'só o aluno que as limitações prendem ao horário', 'Atualizar a escala, no aviso do alto',
    // O pedido editado (Pedro, 30/11): o grupo e o aviso do alto o contam, e "Atualizar a escala" o leva ao voo
    'o editado, o cancelado que ainda voa', 'leva aos voos os pedidos editados',
    'troca a missão do curso que o programa passou', 'Trazer de volta', 'Pôr de volta na escala', 'Recomeçar pelos pedidos: dois cliques',
    'marcada pela barra à esquerda e por “agora”', 'quando ele espera na lista de espera ou não coube', 'a secretaria não vê o Processamento',
    // O lançamento (docs/LANCAMENTO.md): a pergunta frequente que leva os controles da v1 aos lugares novos
    'Onde foram a Demanda, o botão de importar os pedidos e as Janelas de operação?', 'O botão que importava os pedidos da agenda virou Atualizar a escala',
    // G1: as restrições do pedido, de onde abrem, o que mostram (o horário exato da agenda, o tipo e o horário contra as
    // limitações, o INVA de Não escalar com desligado) e a regra que solta o voo agendado
    'é o painel com o que o app lê para encaixar o pedido na escala', 'ele abre na própria tela, embaixo do pedido escolhido',
    'do aviso da missão que não entrou (no trilho)', 'Usar C152 mesmo assim', 'ficam na lista, desligados',
    'sem as preferências: o app só o escala nele', 'A missão que não entrou tem Restrições, embaixo do aviso',
    'a mesma missão, o mesmo tipo e as mesmas horas', 'Restrições, no editor, abre o que o app lê'],
  // A missão espera o aluno e vem do curso dele; o 7º voo local pede a confirmação (F1c)
  // D2: a lista por estado (os pedidos e os cancelados: sem aprovação, Pedro, 30/11), a entrada na hora (só na data já
  // gravada), o detalhe só de leitura com as ações ("Editar pedido" primeiro), as duas preferências exatas, os dois botões e
  // o 7º voo local, "Sem confirmar o 7º"; a edição no formulário ("Editar o pedido de…", "Salvar alterações", "Cancelar
  // edição"); o horário do pedido como a preferência do aluno (o outro horário, e a lista de espera só de quem está preso a ele)
  pedidos: ['Data do pedido', 'prazo encerrado', 'as missões do curso dele', 'NAV-150NM · Navegação · C152 · 3 h', '(nenhum ativo)',
    'A lista separa os Pedidos dos Cancelados', 'Não há aprovação: todo pedido registrado vai para a escala', 'quem registrou, editou ou cancelou',
    'o pedido registrado ou editado na data aberta entra (ou muda) na escala na hora quando a escala dessa data já está gravada', 'Atualizar a escala, no Processamento, o põe lá',
    'O pedido escolhido é só de leitura', 'Registrar de novo…', '2ª preferência é outro horário exato', 'O 7º voo local confirmado vale só para a 1ª preferência',
    'Todos registram com Registrar pedido', 'Com Sem confirmar o 7º, ele é registrado sem a confirmação',
    'Com Registrar mesmo assim, o pedido guarda quem confirmou e quando',
    'Editar pedido', 'Editar o pedido de…', 'Salvar alterações', 'Cancelar edição', 'a data e o aluno ficam', 'A secretaria registra e edita',
    'O horário do pedido é a preferência do aluno', 'Pedido às 08:20, escalado às',
    // E: o cancelado sai pela conciliação, e a vaga vai ao 1º da lista de espera; o voo que fica diz por quê, e reverter não
    // põe de volta o que saiu (a revisão do E)
    'Cancelar o pedido também se aplica sozinho', 'dá a vaga ao 1º da lista de espera daquele horário', 'fica na escala, e o aviso diz por quê',
    // A decisão do Pedro (2026-11-28): a lista de espera vem antes do pedido de outro horário, e quem entra fica fixo
    'A lista de espera vem antes de um pedido que estava em outro horário', 'o 1º dela que couber entra e fica fixo no lugar',
    // A revisão da decisão: o da lista de outro horário também muda de horário, e os da lista que entraram ficam fixos juntos
    'ou na lista de espera de outro horário', 'os dela que entraram nas outras vagas do mesmo cancelamento ficam fixos também',
    'não põe de volta o voo de um pedido que saiu da escala',
    // Os bugs da fumaça (D5): o mesmo pedido já na data, e a resposta do registro que se perde
    'já tem este mesmo pedido', 'A resposta do servidor não chegou, mas o pedido foi registrado', 'confira a lista de pedidos antes de registrar de novo'],
  // As perguntas frequentes. Os bugs da fumaça (B2): duas abas deste navegador na mesma data, no modo local
  perguntas: ['Apareceu “Outra aba deste navegador alterou a escala”', 'edite numa aba só', 'Apareceu “Algo deu errado no servidor: a alteração não foi salva”', 'a tela volta ao que está gravado'],
  // A busca sem acentos, quantos aparecem e o "Limpar filtros"; o "Vem" (a data aberta não é sempre hoje); o filtro das
  // habilitações, com várias marcas e a regra ("todas as marcadas"). C: INVAs como lista e detalhe, as faixas ("Pode
  // decolar de … até …"), as pausas ("+ Pausa", "Almoço"), os três turnos, meio dia digitado, a tira, a regra de antes do C
  // e o item fixo dos limites da lei
  instrutores: ['sem os acentos', '12 de 40 instrutores', 'Limpar filtros', 'Filtro das habilitações', 'que têm todas as marcadas',
    'Habilitações: Noturno + C172', 'Pode decolar de … até …', '+ Pausa', 'Almoço', 'Salvar faixas', 'Dia inteiro (06:30–17:30)',
    'Noturno (17:30–24:00)', 'Dia + noturno (06:30–24:00)', 'Meio dia é uma faixa digitada', 'a tira do dia', 'Agendar voo com',
    'a missão começa dentro de uma faixa do instrutor e pode terminar depois dela', 'O que cabe nestas faixas', 'Limites da Lei do Aeronauta abre os limites', 'Excluir instrutor…',
    // O detalhe sem nada escolhido (linha-fix-escala-sem-caixas, depois do C)
    'ou use + Novo instrutor'],
  // Alunos como lista e detalhe (F2): a escolha no endereço, os campos no lugar, Anterior e Próximo, o filtro dos cursos (a
  // regra "algum dos marcados"; G2: cada tela com as marcas dela) e os dados pessoais na seção do aluno, com Salvar e Desfazer; o
  // cadastro relido depois de um conflito. A: as seções do detalhe (Nesta data, Curso e missões), o nome completo (também
  // na busca), a secretaria que consulta e "Apagar os dados pessoais". C: sem o cartão de Instrutores no celular
  // L: as limitações do aluno (os tipos e os horários), duras para a escala, e o que os Pedidos desligam
  alunos: ['Não escalar com', 'Só voa no', 'Pode voar', 'a escala nunca passa por cima delas', 'C152 (o aluno só voa no C172)', 'A lista dos alunos fica à esquerda e o aluno escolhido à direita', 'ou use + Novo aluno', '#/alu/1000', '‹ Alunos',
    'gravado ao sair dele', 'Ctrl+, e Ctrl+.', 'Filtro dos cursos', 'aparecem os alunos de algum dos marcados', 'Curso: PP ou PC',
    'O filtro dos cursos de Alunos tem as marcas dele (o do Processamento tem as suas)',
    'e Desfazer volta ao que está gravado', 'Outra pessoa alterou o cadastro enquanto você editava',
    'desligue Ativo, na linha dele', 'Mostrar inativos', 'Nesta data', 'Sem voo nesta data.', 'Curso e missões', 'Curso matriculado',
    'Nome (na escala)', 'Nome completo', 'o nome completo e o CANAC', 'a secretaria consulta, em texto', 'Apagar os dados pessoais'],
  // Recursos: as duas vistas, a busca pela matrícula, o filtro das categorias (a regra "alguma das marcadas") e o
  // cadastro da frota e os horários de decolagem
  // B: a lista por categoria e o detalhe (Nesta data, depois todas as datas), o cabeçalho da categoria com os horários de
  // decolagem, o "Disponível" e o "Ativo" na linha, "Agendar voo no", "+ Novo recurso" no detalhe, "Retirar da frota…"
  recursos: ['Novo recurso', 'Retirar da frota…', 'Horários de decolagem', 'de 30 em 30 minutos', 'divide as horas do dia',
    'A lista dos recursos fica à esquerda, por categoria', 'um clique no nome da categoria abre o detalhe dela', 'Buscar matrícula', '3 de 27 recursos',
    'desligue Disponível, na linha do recurso', 'Agendar voo no PR-VOB', 'Mostrar inativos', 'o ponto da linha',
    // linha-fix-polimento-da-tela: a etiqueta amarela ao lado da matrícula
    'a etiqueta amarela com o triângulo, ao lado da matrícula', 'Perto da revisão',
    // Revisão do polimento: o número no link Recursos conta as etiquetas
    'O número no link Recursos, no topo, é o de recursos com a etiqueta amarela',
    'Veja em Recursos se ele está disponível nesta data', 'Exigir também…', 'Quem pode operar',
    // A categoria sem recurso à vista continua na lista (linha-fix-categorias-vazias)
    'A categoria sem recurso à vista (todos inativos, ou nenhum na frota) continua na lista',
    // O "Disponível" da Sala Ground (J, S4; revisão do J)
    'A Sala Ground também tem Disponível em cada data', 'A Sala Ground está indisponível nesta data', 'a Sala Ground indisponível'],
  // Cursos: um de cada vez, o índice das fases, as fases recolhidas e os alunos por fase
  cursos: ['um curso de cada vez', 'índice das fases', 'Recolher todas', 'Abrir todas']
};

// As do que pode ficar desligado (js/funcionalidades.js): o Manual só as diz com a funcionalidade ligada
export const FRASES_DAS_FUNCIONALIDADES = {
  hangar: ['a busca não vale na ordem no hangar', 'Ordem no hangar', 'a ordem no hangar.', 'depois o da frente do hangar', 'as saídas do hangar', 'menos saídas do hangar'],
  progresso: ['agrupados pela fase em que estão', 'Próxima do programa: PP-07', 'Usar a do programa', 'Trocar…', 'próxima missão', 'progresso', 'Aprovado ou Reprovado',
    '12/40 · próxima PP-13', 'fora da ordem', 'com quantos alunos estão em cada uma',
    'o resultado do voo vai para o código do pedido',
    // Alunos (A): as missões do aluno, o resultado sem voo e a colocação no curso
    'Missão anterior', 'Missão atual', 'Também liberadas', 'Registrar resultado sem voo', 'Colocar no curso até…', 'o ↶ dela volta cada missão'],
  prioridade: ['duração e prioridade', 'de 1 a 5, e 1 é a mais alta', 'as preferências, a prioridade ou o instrutor', 'por prioridade (1 primeiro)',
    'a 1ª preferência pesa mais para quem tem mais prioridade', 'seguindo as prioridades', 'Como dar preferência a um aluno?',
    'aumente a prioridade dele (1 é a mais alta)']
};
// E as que ele só diz com ela desligada
export const FRASES_SEM_AS_FUNCIONALIDADES = {
  hangar: ['sai o primeiro livre na ordem da frota', 'uma parada de 2 h ou mais pesa mais'],
  progresso: ['o código da missão do curso que o pedido já tem', 'para o aluno de um curso, escolha a missão na lista', 'oferece esse voo', 'e um clique leva à fase'],
  prioridade: ['horários preferidos e duração.', 'Depois os voos e simuladores: quem', 'seguindo a ordem dos pedidos']
};

export const FRASES_QUE_SAIRAM = Object.values(ANTIGAS).flat();
export const FRASES_DO_MANUAL = Object.values(NOVAS).flat();
