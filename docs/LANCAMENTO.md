# Dia do lançamento: a v2 na produção (terça, 01/12/2026)

O roteiro do merge único `previa` → `main` da organização (AutoEscala-Project/ACPM, issue #81). Quem faz tudo é o
**Pedro**: os comandos no banco de produção, o merge e a primeira abertura. Ele substitui, para este dia, as sessões
por Onda e as listas de conferência da seção "Release sittings" e "Go-live checklists" de `docs/PLAN.md` (feitas para
merges separados aos sábados, que não vão existir): os itens 8, 10, 11 e 12 da Onda 3 estão aqui; o item 9 (o ensaio
na prévia) foi dispensado pelo Pedro em 28/11. A base é o ensaio do lançamento de 28/11 (só leitura: os dados da v1
passados pela v2, a v1 contra o banco depois das cinco migrações e o diff do lançamento).

O que muda de uma vez: o app inteiro da v2 (formato 26 → 31 na primeira abertura), as cinco migrações e as regras
decididas (os períodos dos pedidos saem, 06:00–06:29 vira 06:30, a missão começa numa faixa do INVA, a aprovação dos
pedidos). As funcionalidades `hangar`, `progresso` e `prioridade` ficam desligadas.

## Antes de começar: o que não pode ser esquecido

- **O banco de produção é só do Pedro.** Toda consulta deste roteiro é só de leitura (`select`); a saída de cada uma é
  guardada num arquivo antes do passo seguinte. As únicas escritas são o `db push` (passo 7) e a primeira abertura
  (passo 12).
- **A primeira abertura da v2 por um Operador ou Administrador é a varredura**: ela regrava todas as datas (também as
  passadas) e o cadastro no formato 31. Depois dela, o servidor recusa toda gravação da v1 (`PT409`, dica `formato`).
- **Os períodos (Manhã, Tarde, Noite) dos pedidos somem na varredura sem relatório nenhum**: o app não conta, não
  avisa e não escreve no Histórico, e o `dias` é regravado no lugar (não há versões das datas). A consulta (a) do passo
  2 é o único registro deles; sem ela, só um backup do banco os traz de volta.
- **Voltar atrás:**
  - **Antes da primeira abertura do Pedro** (passo 12), dá para voltar: reverta o merge em `main`
    (`git revert -m 1 <sha do merge>`, por PR; Testes e Publicar republicam a v1 em uns 13 minutos). As migrações
    ficam: a v1 funciona com as cinco aplicadas (conferido no ensaio, em cada ponto de parada do push).
  - **Depois da primeira abertura, o lançamento só anda para a frente.** Republicar a `main` antiga dá uma v1 que só
    lê, e lê errado: sem os horários fechados criados na v2 e com todo INVA disponível o dia inteiro. Uma correção é
    um PR novo sobre a v2. Voltar de verdade é restaurar o retrato do passo 3 (as três tabelas, numa transação) e
    reverter o merge, perdendo o que foi feito na v2 desde então (as exportações do passo 4 ajudam a refazer).
  - A v1 no modo local (localhost) não tem a trava do formato: ninguém abre a v1 local num navegador que tem dados da
    v2.
- **Quando:** terça de manhã, fora da tarde da operadora (ela monta a escala de quarta à tarde). Comece cedo para
  terminar as conferências antes do meio-dia, e fique por perto quando a escala de quarta for montada.
- **Nenhuma conta de Secretaria** é criada até a v2 estar no ar (o ensaio confirmou que não há nenhuma hoje).

## Resumo

| Passo | O quê | Tempo | Sugestão |
|---|---|---|---|
| 0 | Véspera: aviso às operadoras, ferramentas prontas | 20 min | segunda, 30/11 |
| 1 | Congelamento | 5 min | 07:00 |
| 2 | Consultas só de leitura (a) a (e), saídas guardadas | 20 min | 07:05 |
| 3 | Retrato das tabelas `documentos`, `dias` e `solicitacoes` | 10 min | 07:25 |
| 4 | Exportações da v1 (CSV, PDF, Excel) de hoje em diante | 15–30 min | 07:35 |
| 5 | `migration list` e `db push --dry-run` | 5 min | 08:05 |
| 6 | (opcional) A v1 com `?supabase=previa` registra e cancela | 10 min | 08:10 |
| 7 | `db push` das cinco migrações | 5 min | 08:20 |
| 8 | Portão do catálogo | 5 min | 08:25 |
| 9 | Merge `previa` → `main` (merge commit) | 5 min | 08:30 |
| 10 | Testes, depois Publicar | 15 min (até 30 com uma nova execução) | 08:35 |
| 11 | O Worker serve o commit do merge | 5 min | 08:50 |
| 12 | O Pedro abre primeiro (a varredura) | 10 min | 08:55 |
| 13 | Conferências depois da varredura | 30 min | 09:05 |
| 14 | Consulta depois da publicação e a correção | 10 min | 09:35 |
| 15 | Liberar as operadoras | 10 min | 09:45 |

Total: umas 3 horas. Até o passo 11 inclusive, dá para parar e voltar (veja acima).

## Como rodar as consultas

Cada consulta vai num arquivo `.sql` numa pasta fora do repositório (por exemplo `~/lancamento-01-12/`) e roda só de
leitura, com o Supabase CLI já autenticado:

```sh
supabase db query --remote=<ref de produção> --read-only -o json "$(cat a-periodos.sql)" > a-periodos.json
```

(O SQL Editor do painel do Supabase também serve, com "Export › CSV"; ali nada impede uma escrita, então só cole os
`select` daqui.) "Hoje" é sempre a data de São Paulo, `(now() at time zone 'America/Sao_Paulo')::date`: o
`current_date` do servidor é o de UTC. Os nomes das tabelas e colunas foram conferidos em `supabase/migrations/`, e as
consultas rodaram num Postgres de rascunho com as 27 migrações da produção e dados no formato da v1 (e de novo depois
das cinco migrações).

## Passos

### 0. Véspera (segunda, 30/11)

- [ ] **Pedro, 20 min.** Mande às operadoras a `docs/NOTA-AO-OPERADOR.md` e o pedido: "ninguém abre o app na terça
  até eu avisar" (Operadores e Administradores; quem abre primeiro faz a varredura).
- [ ] Confira: `supabase` autenticado; `pg_dump` instalado, da mesma versão principal do Postgres da produção ou mais
  nova; a senha do banco de produção à mão (só para o passo 3); `gh` com acesso à organização.
- [ ] Anote o commit que vai: `git rev-parse upstream/previa`, com o Testes verde nele. Desde 6e758c9 só entraram
  documentos; o ensaio de 28/11 foi feito em 6e758c9.
- [ ] O `npm run test:db` das cinco migrações na prévia já está registrado verde (issues #80, #67, #71, #77 e #81:
  626/626). Nada a refazer.

### 1. Congelamento

- [ ] **Pedro, 5 min.** Confirme que nenhuma Operadora ou Administrador está no app e feche (ou recarregue) toda aba
  da v1 aberta, também as suas. A TV da recepção (`painel.html`) pode ficar: ela é igual na v2, e a função
  `painel_do_dia` não muda com as migrações.

### 2. Consultas só de leitura, antes de tudo

- [ ] **Pedro, 20 min.** Rode as cinco e guarde as saídas. As datas ainda estão no formato 26, e as consultas (a) e
  (b) só fazem sentido agora: depois da varredura, o que elas procuram não existe mais.

**(a) Os pedidos de hoje em diante com período** (`jan` igual a `manha`, `tarde` ou `noite`, no pedido ou numa missão
extra). A varredura apaga esses períodos sem relatório e nada os recupera depois: esta saída é a lista que a operadora
recebe para conferir esses pedidos depois do lançamento (veja o passo 15).

```sql
select d.data, p.key as aluno,
       (select s ->> 'nm' from public.documentos c
          cross join lateral jsonb_array_elements(case when jsonb_typeof(c.conteudo -> 'stu') = 'array' then c.conteudo -> 'stu' else '[]'::jsonb end) s
         where c.chave = 'cadastro' and s ->> 'id' = p.key limit 1) as nome,
       x.onde, x.pedido ->> 'mis' as missao, x.pedido ->> 'jan' as periodo, p.value ->> 'fly' as voa
from public.dias d
cross join lateral jsonb_each(case when jsonb_typeof(d.conteudo -> 'pedidos') = 'object' then d.conteudo -> 'pedidos' else '{}'::jsonb end) p
cross join lateral (
  select 'pedido' as onde, p.value as pedido
  union all
  select 'extra ' || e.n, e.valor
  from jsonb_array_elements(case when jsonb_typeof(p.value -> 'extra') = 'array' then p.value -> 'extra' else '[]'::jsonb end) with ordinality as e(valor, n)
) x
where d.data >= (now() at time zone 'America/Sao_Paulo')::date
  and x.pedido ->> 'jan' in ('manha', 'tarde', 'noite')
order by d.data, p.key, x.onde;
```

**(b) Os horários de decolagem das 06:00 às 06:29.** A v1 aceitava; a v2 os lê como 06:30 (decisão do Pedro, 28/11),
sem número de formato e sem aviso. Uma lista com 06:00 e 06:30 perde um horário. Tire o valor do banco, não do app:
depois da publicação, Recursos já mostra a lista convertida.

```sql
-- (b1) nas listas de cada categoria, no cadastro
select h.key as categoria, m.valor as minuto, to_char(make_interval(mins => m.valor::int), 'HH24:MI') as horario
from public.documentos c
cross join lateral jsonb_each(case when jsonb_typeof(c.conteudo -> 'horarios') = 'object' then c.conteudo -> 'horarios' else '{}'::jsonb end) h
cross join lateral jsonb_array_elements(case when jsonb_typeof(h.value) = 'array' then h.value else '[]'::jsonb end) as m(valor)
where c.chave = 'cadastro' and jsonb_typeof(m.valor) = 'number' and m.valor::numeric >= 360 and m.valor::numeric < 390
order by 1, 2;

-- (b2) nas preferências (p1, p2) dos pedidos e das missões extras de hoje em diante
select d.data, p.key as aluno, x.onde, v.campo, to_char(make_interval(mins => v.valor::int), 'HH24:MI') as preferencia
from public.dias d
cross join lateral jsonb_each(case when jsonb_typeof(d.conteudo -> 'pedidos') = 'object' then d.conteudo -> 'pedidos' else '{}'::jsonb end) p
cross join lateral (
  select 'pedido' as onde, p.value as pedido
  union all
  select 'extra ' || e.n, e.valor
  from jsonb_array_elements(case when jsonb_typeof(p.value -> 'extra') = 'array' then p.value -> 'extra' else '[]'::jsonb end) with ordinality as e(valor, n)
) x
cross join lateral (values ('p1', x.pedido -> 'p1'), ('p2', x.pedido -> 'p2')) as v(campo, valor)
where d.data >= (now() at time zone 'America/Sao_Paulo')::date
  and jsonb_typeof(v.valor) = 'number' and v.valor::numeric >= 360 and v.valor::numeric < 390
order by d.data, p.key, x.onde, v.campo;
```

Com alguma linha: diga à operadora que esses horários viram 06:30 (06:15 também, não só 06:00) e reveja com ela as
datas da (b2) no passo 15.

**(c) Os pedidos de hoje em diante que vão ficar aguardando a aprovação.** A conversão da migração #3 aprova o que
a importação levou (regra a) e o que um Operador ou Administrador registrou (regra b); o resto (de uma conta excluída,
ou de quem não é mais Operador) fica "Aguardando aprovação". Com 0 linhas, uma aba da v1 que importe no intervalo não
cria o caso do passo 14.

```sql
select s.id, s.data, s.aluno, s.aluno_nome, s.registrado_por
from public.solicitacoes s
where s.cancelada_em is null
  and s.data >= (now() at time zone 'America/Sao_Paulo')::date
  and not exists (select 1 from public.perfis p where p.usuario = s.usuario and p.perfil in ('operador', 'administrador'))
  and not exists (select 1 from public.dias d where d.data = s.data and jsonb_typeof(d.conteudo -> 'importadas') = 'array'
                    and d.conteudo -> 'importadas' @> to_jsonb(s.id))
order by s.data, s.id;
```

**(d) O catálogo das funções que as migrações apagam.** O #1 (`20261128100000`) apaga
`salvar_dados_pessoais(text, integer, jsonb)` e o #3 (`20261129100000`) apaga o `registrar_solicitacao` de 9
argumentos, os dois sem `if exists`: se faltarem, o push para no meio.

```sql
select p.proname as funcao, p.pronargs as argumentos, pg_get_function_identity_arguments(p.oid) as tipos
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('salvar_dados_pessoais', 'registrar_solicitacao', 'registrar_solicitacao_interna', 'grava_dados_pessoais',
                    'exige_da_missao_valido', 'aprovar_solicitacoes', 'retirar_aprovacao_da_solicitacao',
                    'solicitacoes_por_dia', 'aprovar_solicitacoes_de_antes_da_aprovacao')
order by 1, 2;
```

Esperado: `registrar_solicitacao` com 9, 10 e 11 argumentos; `salvar_dados_pessoais` com 3 e 5; nenhum dos outros
nomes. Diferente disso: **pare** e não faça o push.

**(e) As datas gravadas de hoje em diante e os formatos** (a lista do passo 4, e todas no 26):

```sql
select d.data, public.esquema_do_conteudo(d.conteudo) as formato
from public.dias d
where d.data >= (now() at time zone 'America/Sao_Paulo')::date
order by d.data;

select public.esquema_do_conteudo(d.conteudo) as formato, count(*) as datas from public.dias d group by 1 order by 1;
select public.esquema_do_conteudo(conteudo) as formato_do_cadastro from public.documentos where chave = 'cadastro';
```

### 3. Retrato para a volta

- [ ] **Pedro, 10 min.** Um retrato só de leitura das três tabelas, guardado fora do repositório (o `pg_dump` só lê):

```sh
pg_dump "postgresql://<usuário>@<host de produção>:5432/postgres" --data-only \
  --table=public.documentos --table=public.dias --table=public.solicitacoes \
  --file=producao-antes-de-01-12.sql
```

A conexão é a do painel do Supabase (Connect › Session pooler ou a direta); a senha é pedida na hora. Confira que o
arquivo tem as três linhas `COPY public.…`. Se for preciso voltar de verdade depois da varredura, a restauração é
numa transação só (`psql "<conexão>" -1 -c "truncate public.dias, public.documentos, public.solicitacoes" -f
producao-antes-de-01-12.sql`, ensaiada num Postgres de rascunho), e é uma decisão do Pedro, com o merge revertido
antes.

### 4. Exportações da v1

- [ ] **Pedro, 15–30 min.** Com a v1 ainda no ar, abra cada data da lista (e) e baixe o CSV, o PDF e o Excel. São a
  conferência do passo 13 e a escala de reserva, montada à mão, se algo falhar.

### 5. As migrações que vão

- [ ] **Pedro, 5 min.** Do checkout do commit anotado no passo 0:

```sh
supabase migration list --remote=<ref de produção>      # a última no remoto: 20261125230000
supabase db push --dry-run --remote=<ref de produção>   # exatamente as cinco abaixo, nesta ordem
```

`20261127100000_missao_do_curso_e_limite_do_pedido.sql`, `20261127110000_habilitacoes_da_missao_do_curso.sql`,
`20261128100000_nome_completo_nos_dados_pessoais.sql`, `20261129100000_aprovacao_dos_pedidos.sql`,
`20261129100100_importados_ja_aprovados.sql`. Qualquer outra lista: **pare**.

### 6. (Opcional) A v1 pela prévia

- [ ] **Pedro, 10 min.** O código da `main` de hoje (2adf91f) servido no localhost com `?supabase=previa` registra um
  pedido para amanhã ou depois e o cancela. É a única prova de ponta a ponta de que a v1 continua funcionando pelas
  funções de compatibilidade (as cinco já estão na prévia). Nunca teste o cancelamento num pedido de data passada que
  foi importado: ele é recusado de propósito, e a v1 diz "Verifique a conexão".

### 7. O push

- [ ] **Pedro, 5 min.** `supabase db push --remote=<ref de produção>`.

O CLI aplica um arquivo por vez e para no primeiro erro (o arquivo que falhou é desfeito, os anteriores ficam). Todo
ponto de parada deixa a v1 funcionando. Se parar no meio: **não faça o merge**; corrija com uma migração nova (por
exemplo um `drop function if exists`), nunca editando os arquivos aplicados (a prévia já os tem), e aplique o resto.

Do push até a publicação, a v1 roda sobre o banco novo. Com as operadoras fora do app, nada disso aparece, mas, se
alguém abrir: a Exceção da Coordenação num domingo ou numa data passada diz "Prazo encerrado"; cancelar um pedido
aprovado de data passada diz "Verifique a conexão"; o "Salvar" dos dados pessoais da Secretaria é recusado. Por isso o
merge vem logo depois.

### 8. Portão do catálogo

- [ ] **Pedro, 5 min.** `supabase migration list --remote=<ref de produção>` mostra as cinco no remoto, e a consulta
  (d) de novo mostra `registrar_solicitacao` com 10, 11, 13 e 16 argumentos, `registrar_solicitacao_interna` (17),
  `salvar_dados_pessoais` só com 5, e `grava_dados_pessoais`, `exige_da_missao_valido`, `aprovar_solicitacoes`,
  `retirar_aprovacao_da_solicitacao`, `solicitacoes_por_dia`, `aprovar_solicitacoes_de_antes_da_aprovacao`. E as
  colunas novas:

```sql
select count(*) filter (where table_name = 'dados_pessoais' and column_name = 'nome_completo') as nome_completo,
       count(*) filter (where table_name = 'solicitacoes' and column_name = 'aprovada_em') as aprovada_em,
       count(*) filter (where table_name = 'missoes_do_curso' and column_name = 'exige') as exige
from information_schema.columns where table_schema = 'public';
```

Esperado: 1, 1, 1. Faltou alguma coisa: **pare**. A v2 publicada sem elas falha em seis chamadas.

### 9. O merge

- [ ] **Pedro, 5 min.** Um PR `previa` → `main` na organização, mesclado com **"Create a merge commit"**. Nunca
  "Rebase and merge" nem "Squash". Anote o sha do merge.

### 10. Testes, depois Publicar

- [ ] **Pedro, 15 min.** Acompanhe o Testes no push da `main` e, em seguida, o Publicar (no último push da prévia:
  12 min de Testes e 30 s de Publicar). O Publicar só roda com o Testes verde, e o Playwright não repete teste que
  falha: um e2e instável deixa a v1 no ar sobre o banco novo. Se um e2e falhar sem relação com o lançamento (o
  `test/e2e/processamento.spec.js:129` já falhou assim num Mac rápido, nunca no CI), use **"Re-run failed jobs"** na
  hora. Falha de verdade: nada foi publicado, a v1 continua no ar; reverta o merge ou corrija para a frente.

### 11. O Worker serve o merge

- [ ] **Pedro, 5 min.** O Publicar terminou verde no sha do merge, e o site serve os arquivos dele:

```sh
diff <(curl -s https://autoescala.autoescala-acpm.workers.dev/js/migracoes.js) <(git show <sha do merge>:js/migracoes.js) && echo igual
curl -s https://autoescala.autoescala-acpm.workers.dev/js/migracoes.js | grep "export const ESQUEMA"   # 31
```

O Worker manda `max-age=0, must-revalidate`, então um recarregar não mistura arquivos da v1 e da v2, e ninguém precisa
entrar de novo (a sessão continua).

### 12. O Pedro abre primeiro

- [ ] **Pedro, 10 min.** Com a conta dele (Operador ou Administrador), recarregue o app e espere abrir: a varredura
  regrava todas as datas no formato 31 e, por último, o cadastro. **Nenhuma Operadora ou Administrador abre antes.** Se
  aparecer "A atualização dos dados não terminou", recarregue: ela continua de onde parou. **Daqui em diante não há
  volta pela `main` antiga.**

### 13. Conferências depois da varredura

- [ ] **Pedro, 30 min.**
  - [ ] Os formatos: a consulta (e) de novo dá todas as datas e o cadastro no 31.
  - [ ] Uma data que tinha janelas fechadas na v1 mostra os mesmos horários fechados como faixas em "Horários fechados
    nesta data", no alto da Escala.
  - [ ] Recursos › Sala Ground: a lista de horários de decolagem dela (os oito horários padrão) e "Disponível" ligado
    nas datas.
  - [ ] Um INVA que tinha janelas desligadas na v1: as faixas dele batem com as células de antes (por exemplo, a
    "Manhã" antiga vira 06:30–12:40).
  - [ ] Hoje e amanhã batem com os CSVs da v1 do passo 4: o mesmo aluno, missão, recurso, INVA, horário e status em
    cada voo. Numa data aprovada, os voos fixos ficam todos, com o cadeado. Numa data ainda não aprovada, o app refaz a
    escala com as regras novas, e diferenças vêm das decisões (os períodos, as 06:30, a regra do início da faixa, o
    almoço, a prioridade desligada): leia-as com a operadora antes de aprovar.
  - [ ] As datas aprovadas mantêm a aprovação e os voos fixos.
  - [ ] Abrir uma data não escreve nada (o Histórico dela não ganha linha).
  - [ ] Recursos mostra 06:30 onde a (b1) tinha 06:00–06:29.
  - [ ] Pedidos: os pedidos importados aparecem como "Aprovado por importação anterior".
  - [ ] `painel.html` abre.

### 14. Consulta depois da publicação

- [ ] **Pedro, 10 min.** Com as abas da v1 fechadas, os pedidos que estão na escala de uma data (em `importadas`)
  sem aprovação:

```sql
select s.id, s.data, s.aluno, s.aluno_nome
from public.solicitacoes s
join public.dias d on d.data = s.data
where s.cancelada_em is null and s.aprovada_em is null and s.aprovacao_retirada_em is null
  and jsonb_typeof(d.conteudo -> 'importadas') = 'array' and d.conteudo -> 'importadas' @> to_jsonb(s.id)
order by s.data, s.id;
```

Com 0 linhas, nada a fazer. Com linhas de hoje em diante: no Processamento, a linha "Na escala sem aprovação" de cada
uma tem **"Aprovar pedido"**; nenhum voo sai da escala enquanto isso. Linhas de datas passadas só se aprovam como dono
do banco (`select public.aprovar_solicitacoes_de_antes_da_aprovacao(false);`, uma escrita: decisão do Pedro). Com o
merge feito no mesmo dia do push, a migração #4 não aprova nada de novo (a #3 rodou a regra a momentos antes); quem
fecha o intervalo é a trava do formato depois da varredura.

### 15. Liberar as operadoras

- [ ] **Pedro, 10 min.** Avise que o app está liberado e entregue à operadora: a lista (a) dos pedidos que perderam
  Manhã, Tarde ou Noite (para conferir cada um em Pedidos e no Processamento), as datas da (b2), os pedidos da (c) que
  aguardam a aprovação dela, e os INVAs que saem num horário fixo (para o "+ Pausa" até 24:00, veja a nota). Faça com
  ela o primeiro ciclo Pedidos → Processamento → Escala → Aprovar, e fique por perto quando a escala de quarta for
  montada.

## Se algo sair do roteiro

| Onde | O que fazer |
|---|---|
| Consulta (d) ou dry-run diferente do esperado | Pare antes do push. Nada mudou. |
| Push parou no meio | Não faça o merge. A v1 funciona. Migração nova para corrigir, depois o resto. |
| Portão do catálogo incompleto | Não faça o merge. |
| Testes vermelho | Instável: "Re-run failed jobs". Real: a v1 continua no ar; reverta o merge ou corrija para a frente. |
| Publicado, antes da primeira abertura | Ainda dá para voltar: `git revert -m 1 <sha do merge>` em `main`, Testes, Publicar. |
| Depois da primeira abertura | Só para a frente: um PR de correção sobre a v2. Voltar de verdade é restaurar o retrato do passo 3 e reverter o merge. |
