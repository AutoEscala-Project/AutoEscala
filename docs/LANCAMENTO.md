# Dia do lançamento: a v2 na produção (segunda, 30/11/2026)

O roteiro do merge único `previa` → `main` da organização (AutoEscala-Project/ACPM, issue #81). Quem faz tudo é o
**Pedro**: os comandos no banco de produção, o merge e a primeira abertura. Ele substitui, para este dia, as sessões
por Onda e as listas de conferência da seção "Release sittings" e "Go-live checklists" de `docs/PLAN.md` (feitas para
merges separados aos sábados, que não vão existir): os itens 8, 10, 11 e 12 da Onda 3 estão aqui; o item 9 (o ensaio
na prévia) foi dispensado pelo Pedro em 28/11. A base é o ensaio do lançamento de 28/11 (só leitura: os dados da v1
passados pela v2, a v1 contra o banco depois das cinco migrações e o diff do lançamento).

O que muda de uma vez: o app inteiro da v2 (formato 26 → 31 na primeira abertura), as sete migrações e as regras
decididas (os períodos dos pedidos saem, 06:00–06:29 vira 06:30, a missão começa numa faixa do INVA, a aprovação dos
pedidos, o Excel numa aba nova com as linhas dos horários do dia). A sexta e a sétima vieram depois do ensaio. A sexta
(`20261129200000_planilhas_temporarias.sql`, o bucket privado do Excel) só toca o esquema `storage`, que a v1 não usa.
A sétima (`20261201100000_chave_do_registro.sql`, a chave do registro, PR #135) só acrescenta: a coluna
`solicitacoes.chave_do_registro` e um `registrar_solicitacao` de 17 argumentos, que chama o de 16; nada sai, e a v1
nunca chama o de 17. As funcionalidades `hangar`, `progresso` e `prioridade` ficam desligadas.

## Antes de começar: o que não pode ser esquecido

- **O banco de produção é só do Pedro.** Toda consulta deste roteiro é só de leitura (`select`); a saída de cada uma é
  guardada num arquivo antes do passo seguinte. As únicas escritas do roteiro são o `db push` (passo 7) e a primeira
  abertura (passo 12); as dos caminhos de exceção (passos 7 e 14, "Voltar atrás") são decisões do Pedro, cada uma
  dita onde aparece.
- **A primeira abertura da v2 por um Operador ou Administrador é a varredura**: ela regrava todas as datas (também as
  passadas) e o cadastro no formato 31. Depois dela, o servidor recusa toda gravação da v1 (`PT409`, dica `formato`).
- **Os períodos (Manhã, Tarde, Noite) dos pedidos somem na varredura sem relatório nenhum**: o app não conta, não
  avisa e não escreve no Histórico, e o `dias` é regravado no lugar (não há versões das datas). A consulta (a) do passo
  2 é o único registro deles; sem ela, só um backup do banco os traz de volta.
- **Voltar atrás:**
  - **Antes da primeira abertura do Pedro** (passo 12), dá para voltar: reverta o merge em `main`
    (`git revert -m 1 <sha do merge>`, por PR; Testes e Publicar republicam a v1 em uns 13 minutos). As migrações
    ficam: a v1 funciona com as sete aplicadas (as cinco primeiras conferidas no ensaio, em cada ponto de parada do
    push; a sexta e a sétima não estavam no ensaio e são seguras por construção: a sexta só cria o bucket `exportacoes`
    e as políticas dele em `storage.objects`, nada em `public`; a sétima só acrescenta uma coluna vazia e uma função
    que a v1 nunca chama, e não apaga nem muda nada). O bucket e as políticas ficam depois da volta: a v1 os ignora, e ninguém mais
    limpa as planilhas antigas (no máximo alguns arquivos pequenos, privados, cada um visível só para a conta que o
    enviou).
  - **Depois de reverter o merge, a próxima tentativa começa revertendo a reversão.** O git considera os commits da
    `previa` já mesclados em `main`: um PR novo `previa` → `main` traria só os commits feitos depois da reversão, e a
    `main` ficaria na v1 com o PR parecendo mesclado. Na nova tentativa, o primeiro PR para `main` é o "Revert" do
    commit de reversão (o botão **Revert** do PR da reversão, no GitHub, ou `git revert <sha da reversão>`); só depois
    um PR `previa` → `main` traz o que entrou na prévia desde então.
  - **Depois da primeira abertura, o lançamento só anda para a frente.** Republicar a `main` antiga dá uma v1 que só
    lê, e lê errado: sem os horários fechados criados na v2 e com todo INVA disponível o dia inteiro. Uma correção é
    um PR novo sobre a v2. Voltar de verdade é restaurar o retrato do passo 3 (as três tabelas, numa transação) e
    reverter o merge, perdendo o que foi feito na v2 desde então (as exportações do passo 4 ajudam a refazer). O
    retrato não tem as colunas da aprovação: depois de restaurá-lo, todo pedido fica "Aguardando aprovação", e a
    conversão das migrações não roda de novo (elas já estão registradas como aplicadas). Antes de lançar a v2 outra
    vez, o Pedro roda, como dono do banco (no SQL Editor), `select public.aprovar_solicitacoes_de_antes_da_aprovacao(true);`
    (uma escrita: decisão dele; ela refaz as regras a e b, conferido num Postgres de rascunho) e, para o merge, segue
    o item de cima (reverter a reversão).
  - A v1 no modo local (localhost) não tem a trava do formato: ninguém abre a v1 local num navegador que tem dados da
    v2.
- **Quando:** segunda de manhã, fora da tarde da operadora (ela monta a escala de terça à tarde). Comece cedo para
  terminar as conferências antes do meio-dia, e fique por perto quando a escala de terça for montada. **As operadoras já
  usam o sistema neste dia, e os pedidos de terça fecham na segunda às 13:00:** libere-as (passo 15) bem antes disso.
- **Nenhuma conta de Secretaria** é criada até a v2 estar no ar. Segundo o plano (decisão 3), não há nenhuma hoje; a
  consulta (g) do passo 2 confere isso na produção (o ensaio não leu o banco). O intervalo descrito no passo 7 e a
  volta pela `main` antiga contam com isso.

## Resumo

| Passo | O quê | Tempo | Sugestão |
|---|---|---|---|
| 0 | Véspera: aviso às operadoras, ferramentas prontas, o PR `previa` → `main` aberto | 30 min | domingo, 29/11 |
| 1 | Congelamento | 5 min | 07:00 |
| 2 | Consultas só de leitura (a) a (h), saídas guardadas | 20 min | 07:05 |
| 3 | Retrato das tabelas `documentos`, `dias` e `solicitacoes` | 10 min | 07:25 |
| 4 | Exportações da v1 (CSV, PDF, Excel) de hoje em diante | 15–30 min | 07:35 |
| 5 | `migration list` e `db push --dry-run` | 5 min | 08:05 |
| 6 | (opcional) A v1 com `?supabase=previa` registra e cancela | 10 min | 08:10 |
| 7 | `db push` das sete migrações | 5 min | 08:20 |
| 8 | Portão do catálogo | 5 min | 08:25 |
| 9 | Merge do PR aberto no passo 0 (merge commit) | 5 min | 08:30 |
| 10 | Testes, depois Publicar | 15 min (até 30 com uma nova execução) | 08:35 |
| 11 | O Worker serve o commit do merge | 5 min | 08:50 |
| 12 | O Pedro abre primeiro (a varredura) | 10 min | 08:55 |
| 13 | Conferências depois da varredura | 30 min | 09:05 |
| 14 | Consulta depois da publicação e a correção | 10 min | 09:35 |
| 15 | Liberar as operadoras | 10 min | 09:45 |

Total: umas 3 horas. Até o passo 11 inclusive, dá para parar e voltar (veja acima).

## Como rodar as consultas

Cada bloco SQL abaixo é **um comando só** e vai no arquivo com o nome que está na primeira linha dele, numa pasta fora
do repositório (por exemplo `~/lancamento-30-11/`). Roda só de leitura, com o Supabase CLI já autenticado, sempre com
`-f` (nunca `"$(cat …)"`: um SQL que começa com `--` vira opção da linha de comando, e o CLI imprime a ajuda no lugar
dos dados; e um arquivo com dois comandos falha com "cannot insert multiple commands into a prepared statement"):

```sh
supabase db query --remote=<ref de produção> --read-only -o json -f a-periodos.sql > a-periodos.json
```

Confira que cada `.json` tem `"rows"` (e não um erro ou a ajuda do CLI) antes de seguir.

(O SQL Editor do painel do Supabase também serve, com "Export › CSV"; ali nada impede uma escrita, então só cole os
`select` daqui.) "Hoje" é sempre a data de São Paulo, `(now() at time zone 'America/Sao_Paulo')::date`: o
`current_date` do servidor é o de UTC. Os nomes das tabelas e colunas foram conferidos em `supabase/migrations/`, e
cada arquivo rodou com o comando acima (`supabase db query -f`, CLI 3.1.0) num Postgres de rascunho com as 27
migrações da produção e dados no formato da v1 (e de novo depois das cinco migrações).

## Passos

### 0. Véspera (domingo, 29/11)

- [ ] **Pedro, 30 min.** Mande às operadoras a `docs/NOTA-AO-OPERADOR.md` e o pedido: "ninguém abre o app na segunda
  até eu avisar" (Operadores e Administradores; quem abre primeiro faz a varredura).
- [ ] Confira: `supabase` autenticado; `pg_dump` instalado, da mesma versão principal do Postgres da produção ou mais
  nova; a senha do banco de produção à mão (só para o passo 3); `gh` com acesso à organização.
- [ ] Anote o commit que vai: `git fetch upstream && git rev-parse upstream/previa`, com o Testes verde nele. O ensaio
  de 28/11 foi feito em 6e758c9; confira o que entrou de código desde então:

  ```sh
  git diff --stat 6e758c9 upstream/previa -- js css img modelos index.html painel.html supabase wrangler.jsonc
  ```

  Vazio: o ensaio vale para o que vai. Com alguma coisa (por exemplo o ramo da interface, com o BI virando Análise, ou o
  H): o ensaio não cobriu esses arquivos. Leia o diff; uma migração nova muda a lista do passo 5 e pede o mesmo
  cuidado das cinco; uma mudança de tela pode deixar a nota às operadoras desatualizada (ela diz "o BI continua no
  app"), e então a nota é corrigida antes de ir.
- [ ] Abra já o PR `previa` → `main` na organização (sem mesclar): o Testes do PR (uns 12 minutos) roda na véspera, e
  o passo 9 vira só o clique. Se a `previa` mudar até segunda, o PR acompanha e o Testes roda de novo. **Ninguém mescla
  antes do passo 9.**
- [ ] O `npm run test:db` das cinco migrações na prévia já está registrado verde (issues #80, #67, #71, #77 e #81:
  626/626). Nada a refazer.
- [ ] O `npm run test:db` com a sexta (`exportacoes.test.sql`, as planilhas temporárias) aplicada na prévia, verde e
  registrado no PR #126 (666/666, 29/11).
- [ ] O `npm run test:db` com a sétima (`agenda-chave.test.sql`, a chave do registro: 36/36) aplicada na prévia, verde
  e registrado no PR #135 (702/702).
- [ ] O Excel na prévia (Aprovar › Excel, com uma conta de Operador): a aba nova abre com a planilha, **Baixar** salva
  `escala-acpm-<data>.xlsx`, e **Copiar link** abre a mesma planilha numa janela anônima (sem entrar).

### 1. Congelamento

- [ ] **Pedro, 5 min.** Confirme que nenhuma Operadora ou Administrador está no app e feche (ou recarregue) toda aba
  da v1 aberta, também as suas. A TV da recepção (`painel.html`) pode ficar: ela é igual na v2, e a função
  `painel_do_dia` não muda com as migrações.

### 2. Consultas só de leitura, antes de tudo

- [ ] **Pedro, 20 min.** Rode as onze consultas abaixo (cada arquivo é um comando só) e guarde as saídas. As datas ainda
  estão no formato 26, e as consultas (a), (b) e (f) só fazem sentido agora: depois da varredura, o que elas procuram
  não existe mais.

**(a) Os pedidos de hoje em diante com período** (`jan` igual a `manha`, `tarde` ou `noite`, no pedido ou numa missão
extra). A varredura apaga esses períodos sem relatório e nada os recupera depois: esta saída é a lista que a operadora
recebe para conferir esses pedidos depois do lançamento (veja o passo 15).

```sql
-- a-periodos.sql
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
depois da publicação, Recursos já mostra a lista convertida. São dois arquivos: (b1) as listas de cada categoria, no
cadastro; (b2) as preferências (p1, p2) dos pedidos e das missões extras de hoje em diante.

```sql
-- b1-horarios-do-cadastro.sql
select h.key as categoria, m.valor as minuto, to_char(make_interval(mins => m.valor::int), 'HH24:MI') as horario
from public.documentos c
cross join lateral jsonb_each(case when jsonb_typeof(c.conteudo -> 'horarios') = 'object' then c.conteudo -> 'horarios' else '{}'::jsonb end) h
cross join lateral jsonb_array_elements(case when jsonb_typeof(h.value) = 'array' then h.value else '[]'::jsonb end) as m(valor)
where c.chave = 'cadastro' and jsonb_typeof(m.valor) = 'number' and m.valor::numeric >= 360 and m.valor::numeric < 390
order by 1, 2;
```

```sql
-- b2-preferencias.sql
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

**(c) Os pedidos de hoje em diante que vão ficar aguardando a aprovação.** A conversão da migração #3 aprova, de hoje
em diante, o que a importação levou e um registro da data ainda leva (o pedido do aluno ou uma missão extra com
`solicitacao` igual ao id: regra a) e o que um Operador ou Administrador registrou e a importação não levou (regra b).
Ficam "Aguardando aprovação" dois casos, que a coluna `motivo` separa:

- **"registrado por quem não é operador"**: de uma conta excluída, ou de quem não é mais Operador nem Administrador, e
  nunca importado. A operadora aprova (ou cancela) em Pedidos.
- **"tirado da demanda na v1"**: importado e depois tirado da data na v1 (o "Limpar demanda" apaga o `solicitacao` do
  pedido e deixa o id em `importadas`). Nada a fazer: ele já estava fora da escala e continua fora. Em Pedidos ele
  aparece "Aguardando aprovação"; a operadora o cancela se o aluno não voa mais nessa data. Aprovar não o põe de volta
  na escala (o Processamento o trata como tirado da data).

Com 0 linhas de "registrado por quem não é operador", uma aba da v1 que importe no intervalo não cria o caso do
passo 14.

```sql
-- c-aguardando.sql
select s.id, s.data, s.aluno, s.aluno_nome, s.registrado_por,
       case when x.importada then 'tirado da demanda na v1' else 'registrado por quem não é operador' end as motivo
from public.solicitacoes s
left join public.dias d on d.data = s.data
cross join lateral (
  select coalesce(jsonb_typeof(d.conteudo -> 'importadas') = 'array' and d.conteudo -> 'importadas' @> to_jsonb(s.id), false) as importada,
         coalesce((d.conteudo -> 'pedidos' -> (s.aluno::text) ->> 'solicitacao') = s.id::text
           or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d.conteudo -> 'pedidos' -> (s.aluno::text) -> 'extra') = 'array'
                                                            then d.conteudo -> 'pedidos' -> (s.aluno::text) -> 'extra' else '[]'::jsonb end) e
                      where (e ->> 'solicitacao') = s.id::text), false) as com_registro
) x
where s.cancelada_em is null
  and s.data >= (now() at time zone 'America/Sao_Paulo')::date
  and ((x.importada and not x.com_registro)
       or (not x.importada
           and not exists (select 1 from public.perfis p where p.usuario = s.usuario and p.perfil in ('operador', 'administrador'))))
order by s.data, s.id;
```

**(d) O catálogo das funções que as migrações apagam.** O #1 (`20261128100000`) apaga
`salvar_dados_pessoais(text, integer, jsonb)` e o #3 (`20261129100000`) apaga o `registrar_solicitacao` de 9
argumentos, os dois sem `if exists`: se faltarem, o push para no meio (veja o passo 7).

```sql
-- d-catalogo.sql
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

**(e) As datas gravadas de hoje em diante e os formatos**: (e1) a lista do passo 4; (e2) quantas datas há em cada
formato (todas no 26); (e3) o formato do cadastro (26).

```sql
-- e1-datas.sql
select d.data, public.esquema_do_conteudo(d.conteudo) as formato
from public.dias d
where d.data >= (now() at time zone 'America/Sao_Paulo')::date
order by d.data;
```

```sql
-- e2-formatos.sql
select public.esquema_do_conteudo(d.conteudo) as formato, count(*) as datas from public.dias d group by 1 order by 1;
```

```sql
-- e3-formato-do-cadastro.sql
select public.esquema_do_conteudo(conteudo) as formato_do_cadastro from public.documentos where chave = 'cadastro';
```

**(f) Os INVAs que saem num horário fixo.** Na v1, o INVA com a última janela (a das 17:30) desligada não era escalado
depois do fim da última janela ligada. Na v2, cada sequência de janelas ligadas vira uma faixa, e a faixa só limita o
**início** da missão: nada fica fechado depois da última faixa. É o caso mais comum: o antigo "Dia inteiro"
(`[true, …, true, false]`) vira 06:30–17:30, e no primeiro recálculo o Simulador e o Ground podem ir até umas 21:20; a
antiga "Manhã" vira 06:30–12:40, e um voo de avião pode ir até umas 16:30. Esta lista (o INVA, as janelas de antes e as
datas) é a que a operadora recebe no passo 15 para pôr, em cada um que sai de fato nesse horário, uma pausa do fim da
última faixa até 24:00 ("+ Pausa"). A pausa vai com as faixas para as datas seguintes.

```sql
-- f-invas.sql
with nomes as (
  select x ->> 'id' as id, x ->> 'nm' as nome
  from public.documentos c
  cross join lateral jsonb_array_elements(case when jsonb_typeof(c.conteudo -> 'ins') = 'array' then c.conteudo -> 'ins' else '[]'::jsonb end) x
  where c.chave = 'cadastro'
)
select i.key as inva, n.nome, (i.value -> 'aw')::text as janelas,
       string_agg(to_char(d.data, 'DD/MM'), ', ' order by d.data) as datas
from public.dias d
cross join lateral jsonb_each(case when jsonb_typeof(d.conteudo -> 'ins') = 'object' then d.conteudo -> 'ins' else '{}'::jsonb end) i
left join nomes n on n.id = i.key
where d.data >= (now() at time zone 'America/Sao_Paulo')::date
  and coalesce(i.value -> 'on', 'true'::jsonb) <> 'false'::jsonb
  and jsonb_typeof(i.value -> 'aw') = 'array' and jsonb_array_length(i.value -> 'aw') = 9
  and (i.value -> 'aw' -> 8) is distinct from 'true'::jsonb
  and i.value -> 'aw' @> '[true]'::jsonb
group by i.key, n.nome, (i.value -> 'aw')::text
order by i.key, 3;
```

**(g) As contas por perfil.** Esperado: nenhuma `secretaria` (decisão 3 do plano). Com alguma: avise-a de que, a
partir do push, o "Salvar" dos dados pessoais dela é recusado (na v2 a Secretaria só lê esses dados, decisão 3; na v1
do intervalo ou de uma volta pela `main` antiga, a recusa aparece como erro), e que os pedidos dela passam a esperar a
aprovação da operadora.

```sql
-- g-perfis.sql
select perfil, count(*) as contas from public.perfis group by 1 order by 1;
```

**(h) O bucket das planilhas ainda não existe, e o Storage não tem política nenhuma.** Esperado: 0, e nenhuma linha.
Qualquer outra coisa: **pare** (alguém criou o bucket ou uma política à mão: o push da sexta migração pararia numa das
dela, e uma política larga criada no painel, como "authenticated lê tudo", abriria as planilhas de todas as contas).

```sql
-- h-exportacoes.sql
select count(*) from storage.buckets where id = 'exportacoes';  -- esperado 0
select tablename, policyname, cmd, roles, qual from pg_policies where schemaname = 'storage';  -- esperado: nenhuma linha
```

### 3. Retrato para a volta

- [ ] **Pedro, 10 min.** Um retrato só de leitura das três tabelas, guardado fora do repositório (o `pg_dump` só lê):

```sh
pg_dump "postgresql://<usuário>@<host de produção>:5432/postgres" --data-only \
  --table=public.documentos --table=public.dias --table=public.solicitacoes \
  --file=producao-antes-de-30-11.sql
```

A conexão é a do painel do Supabase (Connect › Session pooler ou a direta); a senha é pedida na hora. Confira que o
arquivo tem as três linhas `COPY public.…`. Se for preciso voltar de verdade depois da varredura, a restauração é
numa transação só (`psql "<conexão>" -1 -c "truncate public.dias, public.documentos, public.solicitacoes" -f
producao-antes-de-30-11.sql`, ensaiada num Postgres de rascunho), e é uma decisão do Pedro, com o merge revertido
antes.

### 4. Exportações da v1

- [ ] **Pedro, 15–30 min.** Com a v1 ainda no ar, abra cada data da lista (e1) e baixe o CSV, o PDF e o Excel. São a
  conferência do passo 13 e a escala de reserva, montada à mão, se algo falhar.

### 5. As migrações que vão

- [ ] **Pedro, 5 min.** Do checkout do commit anotado no passo 0:

```sh
supabase migration list --remote=<ref de produção>      # a última no remoto: 20261125230000
supabase db push --dry-run --remote=<ref de produção>   # exatamente as sete abaixo, nesta ordem
```

`20261127100000_missao_do_curso_e_limite_do_pedido.sql`, `20261127110000_habilitacoes_da_missao_do_curso.sql`,
`20261128100000_nome_completo_nos_dados_pessoais.sql`, `20261129100000_aprovacao_dos_pedidos.sql`,
`20261129100100_importados_ja_aprovados.sql`, `20261129200000_planilhas_temporarias.sql`,
`20261201100000_chave_do_registro.sql`. Qualquer outra lista: **pare**.

### 6. (Opcional) A v1 pela prévia

- [ ] **Pedro, 10 min.** O código da `main` de hoje (2adf91f) servido no localhost com `?supabase=previa` registra um
  pedido para amanhã ou depois e o cancela. É a única prova de ponta a ponta de que a v1 continua funcionando pelas
  funções de compatibilidade (as sete já estão na prévia). Nunca teste o cancelamento num pedido de data passada que
  foi importado: ele é recusado de propósito, e a v1 diz "Verifique a conexão".

### 7. O push

- [ ] **Pedro, 5 min.** `supabase db push --remote=<ref de produção>`.

O CLI aplica um arquivo por vez e para no primeiro erro (o arquivo que falhou é desfeito, os anteriores ficam). Todo
ponto de parada deixa a v1 funcionando. Se parar no meio: **não faça o merge**, guarde a mensagem de erro e pare o
lançamento por hoje (a v1 fica no ar). O arquivo que falhou continua pendente e roda primeiro, de novo, no próximo
push, então uma migração nova não resolve: ela vem depois dele na ordem (uma com data anterior só entraria com
`--include-all`, que não se usa aqui), e editar o arquivo faria a produção divergir da prévia, que já tem os sete. O
conserto é fazer o arquivo que falhou passar, e é uma decisão do Pedro com o Gabriel. Se o erro for um dos dois
`drop function` (a função não existe, o que a consulta (d) já devia ter mostrado), o caminho é recriar à mão a função
que falta, copiada do arquivo que a criou (`20261113150000_dados_pessoais.sql` para o `salvar_dados_pessoais` de 3
argumentos; `20261110222506_agenda_de_solicitacoes.sql` para o `registrar_solicitacao` de 9), e repetir o push: uma
escrita, decisão do Pedro.

A sexta, `20261129200000_planilhas_temporarias.sql`, só toca o esquema `storage`. Se ela falhar, as cinco de antes
estão aplicadas e a v1 funciona (a sétima, que vem depois, fica pendente). A regra continua: **não faça o merge**. O
Pedro pode decidir mesclar assim mesmo: sem o bucket, a v2 abre o Excel na aba nova sem link (a planilha vai direto
para a aba e Baixar funciona; só o Copiar link falta, e o app avisa "Planilha aberta numa aba nova, sem link: o
servidor não respondeu"), e a sexta e a sétima entram depois num push separado, pelos passos 5, 7 e 8 só com elas.

A sétima, `20261201100000_chave_do_registro.sql`, é a última e só acrescenta: a coluna `solicitacoes.chave_do_registro`
(com a restrição única `solicitacoes_chave_do_registro`) e o `registrar_solicitacao` de 17 argumentos, que chama o de
16; nada sai nem muda. Se só ela falhar, as seis de antes estão aplicadas e a v1 funciona (ela nunca chama a de 17). A
v2 também funciona sem ela: o app chama a de 17 e, quando o banco não a tem (`PGRST202`, função não encontrada), registra
uma vez pela de 16, sem a chave (só a proteção contra o pedido registrado duas vezes, quando a resposta se perde, fica
para depois). A regra continua: **não faça o merge**. O Pedro pode decidir mesclar assim mesmo, e a sétima entra
depois num push separado, pelos passos 5, 7 e 8 só com ela.

Do push até a publicação, a v1 roda sobre o banco novo. Com as operadoras fora do app, nada disso aparece, mas, se
alguém abrir: a Exceção da Coordenação num domingo ou numa data passada diz "Prazo encerrado"; cancelar um pedido
aprovado de data passada diz "Verifique a conexão"; o "Salvar" dos dados pessoais da Secretaria é recusado. Por isso o
merge vem logo depois.

### 8. Portão do catálogo

- [ ] **Pedro, 5 min.** `supabase migration list --remote=<ref de produção>` mostra as sete no remoto, e a consulta
  (d) de novo mostra `registrar_solicitacao` com 10, 11, 13, 16 e 17 argumentos, `registrar_solicitacao_interna` (17),
  `salvar_dados_pessoais` só com 5, e `grava_dados_pessoais`, `exige_da_missao_valido`, `aprovar_solicitacoes`,
  `retirar_aprovacao_da_solicitacao`, `solicitacoes_por_dia`, `aprovar_solicitacoes_de_antes_da_aprovacao`. E as
  colunas novas (com o mesmo comando do passo 2):

```sql
-- colunas.sql
select count(*) filter (where table_name = 'dados_pessoais' and column_name = 'nome_completo') as nome_completo,
       count(*) filter (where table_name = 'solicitacoes' and column_name = 'aprovada_em') as aprovada_em,
       count(*) filter (where table_name = 'missoes_do_curso' and column_name = 'exige') as exige,
       count(*) filter (where table_name = 'solicitacoes' and column_name = 'chave_do_registro' and data_type = 'uuid') as chave_do_registro
from information_schema.columns where table_schema = 'public';
```

Esperado: 1, 1, 1, 1. Faltou alguma coisa: **pare**. A v2 publicada sem as três primeiras falha em seis chamadas; sem
a `chave_do_registro`, a sétima não entrou (veja o passo 7).

E a chave do registro (a sétima): o `registrar_solicitacao` de 17 argumentos, `security definer`, que `authenticated`
executa e `anon` não, e a restrição única da coluna:

```sql
-- chave-do-registro.sql
select f.oid is not null as funcao_de_17,
       (select p.prosecdef from pg_proc p where p.oid = f.oid) as security_definer,
       has_function_privilege('authenticated', f.oid, 'execute') as authenticated_executa,
       has_function_privilege('anon', f.oid, 'execute') as anon_executa,
       (select count(*) from pg_constraint c
         where c.conrelid = 'public.solicitacoes'::regclass and c.conname = 'solicitacoes_chave_do_registro' and c.contype = 'u') as restricao_unica
from (select to_regprocedure('public.registrar_solicitacao(date, integer, text, text, text, text, numeric, text, text, boolean, text, uuid, boolean, text, boolean, boolean, uuid)')::oid as oid) f;
```

Esperado: `true`, `true`, `true`, `false`, 1 (conferido na prévia, 29/11). Outra coisa: **pare** (sem a função, as três
do meio vêm vazias).

E o bucket das planilhas, com as três políticas:

```sql
-- exportacoes.sql
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'exportacoes';
-- esperado: exportacoes | false | 1048576 | {application/vnd.openxmlformats-officedocument.spreadsheetml.sheet}
select policyname, cmd from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'exportacoes:%' order by 1;
-- esperado: 3 linhas (DELETE, SELECT, INSERT)
```

### 9. O merge

- [ ] **Pedro, 5 min.** O PR `previa` → `main` aberto no passo 0, com o Testes verde no último commit dele (se não
  foi aberto, abra agora e conte mais uns 12 minutos de Testes antes do clique), mesclado com **"Create a merge
  commit"**. Nunca "Rebase and merge" nem "Squash". Anote o sha do merge.

### 10. Testes, depois Publicar

- [ ] **Pedro, 15 min.** Acompanhe o Testes no push da `main` e, em seguida, o Publicar (no último push da prévia:
  12 min de Testes e 30 s de Publicar). O Publicar só roda com o Testes verde, e o Playwright não repete teste que
  falha: um e2e instável deixa a v1 no ar sobre o banco novo. Se um e2e falhar sem relação com o lançamento (o
  `test/e2e/processamento.spec.js:129` já falhou assim num Mac rápido, nunca no CI), use **"Re-run failed jobs"** na
  hora. Falha de verdade: nada foi publicado, a v1 continua no ar; reverta o merge (e, numa nova tentativa, reverta
  a reversão primeiro: veja "Voltar atrás") ou corrija para a frente.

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
  - [ ] Os formatos: as consultas (e1), (e2) e (e3) de novo dão todas as datas e o cadastro no 31.
  - [ ] Uma data que tinha janelas fechadas na v1 mostra os mesmos horários fechados como faixas em "Horários fechados
    nesta data", em "Restrições do operador", na Escala.
  - [ ] Recursos › Sala Ground: a lista de horários de decolagem dela (os oito horários padrão) e "Disponível" ligado
    nas datas.
  - [ ] Alguns INVAs da lista (f), em datas dela: as faixas batem com as janelas de antes (o antigo "Dia inteiro" vira
    06:30–17:30, a "Manhã" antiga 06:30–12:40), sem pausa depois da última.
  - [ ] **Cada data gravada de hoje em diante (aprovada ou não) mostra, ao abrir, exatamente os voos do CSV da v1 do
    passo 4**: o mesmo aluno, missão, recurso, INVA, horário e status em cada voo. Comece por hoje e amanhã. A v2 não
    refaz a escala gravada ao abrir: ela mostra a escala que a v1 gravou. **Qualquer diferença aqui é um defeito da
    conversão: pare e não libere as operadoras.** A única exceção é uma data cujas voltas do Noturno não conferem mais
    com o Noturno da véspera (o noturno de ontem mudou depois que a data foi gravada): a v2 a refaz e grava logo ao
    abrir, e só as voltas mudam. Numa data aprovada, os voos fixos ficam todos, com o cadeado. As regras novas (os
    períodos, as 06:30, a regra do início da faixa, o almoço, a prioridade desligada, o fim de dia dos INVAs da (f))
    só aparecem no primeiro recálculo de uma data (a primeira alteração ou "Atualizar a escala"): essas diferenças são
    lidas com a operadora no passo 15, não aqui.
  - [ ] As datas aprovadas mantêm a aprovação e os voos fixos.
  - [ ] Abrir uma data não escreve nada (o Histórico dela não ganha linha), fora a exceção das voltas do Noturno, acima.
  - [ ] Recursos mostra 06:30 onde a (b1) tinha 06:00–06:29.
  - [ ] Pedidos: os pedidos importados aparecem como "Aprovado por importação anterior".
  - [ ] `painel.html` abre.
  - [ ] Aprovar › Excel na produção: a aba nova abre com a planilha (com os horários padrão, a linha das 13:40 aparece
    nos três blocos); **Baixar** salva `escala-acpm-<data>.xlsx`; **Copiar link** abre numa janela anônima; o Storage
    do projeto (Storage › exportacoes) mostra o arquivo.

### 14. Consulta depois da publicação

- [ ] **Pedro, 10 min.** Com as abas da v1 fechadas, os pedidos que estão na escala de uma data sem aprovação: o id em
  `importadas` e, de hoje em diante, um registro da data que ainda o leva (o pedido do aluno ou uma missão extra com
  `solicitacao` igual ao id), o mesmo teste da regra a. Numa data passada, todo id em `importadas` conta (como na
  regra a):

```sql
-- depois.sql
select s.id, s.data, s.aluno, s.aluno_nome
from public.solicitacoes s
join public.dias d on d.data = s.data
where s.cancelada_em is null and s.aprovada_em is null and s.aprovacao_retirada_em is null
  and jsonb_typeof(d.conteudo -> 'importadas') = 'array' and d.conteudo -> 'importadas' @> to_jsonb(s.id)
  and (s.data < (now() at time zone 'America/Sao_Paulo')::date
       or (d.conteudo -> 'pedidos' -> (s.aluno::text) ->> 'solicitacao') = s.id::text
       or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d.conteudo -> 'pedidos' -> (s.aluno::text) -> 'extra') = 'array'
                                                        then d.conteudo -> 'pedidos' -> (s.aluno::text) -> 'extra' else '[]'::jsonb end) e
                  where (e ->> 'solicitacao') = s.id::text))
order by s.data, s.id;
```

Com 0 linhas, nada a fazer. Cada linha é um pedido que uma aba da v1 importou no intervalo. Com linhas de hoje em
diante: no Processamento, a linha "Na escala sem aprovação" de cada uma tem **"Aprovar pedido"** (com o registro sem
voar, ele não aparece no Processamento: aprove-o em Pedidos); nenhum voo sai da escala enquanto isso. Os importados e
depois tirados da data na v1 (sem registro) ficam de fora desta consulta de propósito: são os "tirado da demanda na
v1" da (c), que esperam a aprovação desde a conversão e não pedem nada. Linhas de datas passadas só se aprovam como dono
do banco (`select public.aprovar_solicitacoes_de_antes_da_aprovacao(false);`, uma escrita: decisão do Pedro). Com o
merge feito no mesmo dia do push, a migração #4 não aprova nada de novo (a #3 rodou a regra a momentos antes); quem
fecha o intervalo é a trava do formato depois da varredura.

### 15. Liberar as operadoras

- [ ] **Pedro, 10 min.** Avise que o app está liberado e entregue à operadora: a lista (a) dos pedidos que perderam
  Manhã, Tarde ou Noite (para conferir cada um em Pedidos e no Processamento), as datas da (b2), os pedidos da (c) (os
  "registrado por quem não é operador" aguardam a aprovação dela; os "tirado da demanda na v1" só se cancelam, se o
  aluno não voa mais) e a lista (f) dos INVAs com a última faixa antes de 24:00 (para ela ler com você quem sai de
  fato nesse horário e pôr o "+ Pausa" até 24:00, veja a nota). Faça com ela o primeiro ciclo Pedidos → Processamento
  → Escala → Aprovar. No primeiro recálculo de cada data ainda não aprovada, leiam juntos as diferenças para o CSV da
  v1: elas vêm das regras novas (os períodos, as 06:30, a regra do início da faixa, o almoço, a prioridade desligada,
  o fim de dia dos INVAs). Fique por perto quando a escala de terça for montada.

## Depois do lançamento: a migração #5

`20261201200000_agenda_sem_a_versao_anterior.sql` (o passo I, o PR `linha-i-migracao`) tira do banco as funções de 13,
11 e 10 argumentos do `registrar_solicitacao` (os atalhos das abas da v1) e a conversão
`aprovar_solicitacoes_de_antes_da_aprovacao(boolean)`. **Nunca no mesmo push das sete do lançamento.** Ela só vai quando:

- a v2 está no ar e estável, sem volta planejada: "Voltar atrás" e a aprovação das datas passadas do passo 14 chamam
  a conversão, que esta migração apaga;
- nenhuma aba da v1 pode estar aberta: todos os computadores do aeroclube recarregaram desde a publicação (uma aba
  antiga que registra um pedido receberia "função não encontrada").

Os passos, na prévia primeiro (o Claude aplica; o Pedro, na produção):

```sh
supabase migration list --remote=<ref>      # a última no remoto: 20261201100000 (a chave do registro, a sétima)
supabase db push --dry-run --remote=<ref>   # exatamente uma: 20261201200000_agenda_sem_a_versao_anterior.sql
supabase db push --remote=<ref>
npm run test:db                             # na prévia, com o pgTAP da migração
```

Depois, a consulta (d) do passo 2 mostra só o `registrar_solicitacao` de 16 argumentos e nenhuma
`aprovar_solicitacoes_de_antes_da_aprovacao`. Os `drop function if exists` não falham num banco sem elas: rodar de novo
não muda nada. O PR `linha-i-migracao` só entra na `previa` depois do push na produção (ele também tira o
`--converter` de `scripts/reiniciar-ensaio-previa.mjs`).

## Se algo sair do roteiro

| Onde | O que fazer |
|---|---|
| Consulta (d) ou dry-run diferente do esperado | Pare antes do push. Nada mudou. |
| Push parou na sexta (planilhas temporárias) | As cinco estão aplicadas e a v1 funciona. Não faça o merge, a não ser que o Pedro decida mesclar sem o bucket (a v2 abre o Excel sem link); a sexta e a sétima vão depois, num push só delas (passos 5, 7 e 8). |
| Push parou na sétima (a chave do registro) | As seis estão aplicadas e a v1 funciona (ela nunca chama a de 17). A v2 também funciona sem ela: o app cai uma vez na de 16 (`PGRST202`) e registra sem a chave. Não faça o merge, a não ser que o Pedro decida mesclar assim mesmo; a sétima vai depois, num push só dela (passos 5, 7 e 8). |
| Push parou no meio | Não faça o merge; a v1 funciona. O arquivo que falhou roda primeiro no próximo push: uma migração nova não passa na frente dele. Pare por hoje e decida o conserto com o Gabriel (passo 7). |
| Portão do catálogo incompleto | Não faça o merge. |
| Testes vermelho | Instável: "Re-run failed jobs". Real: a v1 continua no ar; reverta o merge ou corrija para a frente. |
| Publicado, antes da primeira abertura | Ainda dá para voltar: `git revert -m 1 <sha do merge>` em `main`, Testes, Publicar. A próxima tentativa começa revertendo essa reversão. |
| Depois da primeira abertura | Só para a frente: um PR de correção sobre a v2. Voltar de verdade é restaurar o retrato do passo 3 e reverter o merge; antes de lançar de novo, a conversão da aprovação como dono do banco e a reversão da reversão (veja "Voltar atrás"). |
| Passo 13: uma data abre diferente do CSV dela | Não libere as operadoras. É defeito da conversão (fora as voltas do Noturno): guarde a data e o CSV e corrija para a frente. |
