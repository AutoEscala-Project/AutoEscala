# O banco da gestão de aeronaves (esquema `gestao`)

O perfil "gestão" do AutoEscala (a gestão de aeronaves executivas: frota, pilotos, viagens, fornecedores e finanças)
guarda os dados no esquema `gestao`, separado do `public` da escala da escola. Por enquanto ele existe **só no projeto
de prévia** (`llylkdgfuagzdaualvqa`). Nada dele vai para a produção: a escola segue no banco dela, como está.

## Onde fica

| O quê | Onde |
| --- | --- |
| As migrações | `supabase/gestao/migracoes/` (e não `supabase/migrations/`: o `supabase db push` não as vê) |
| Quem as aplica | `scripts/aplicar-gestao.mjs` |
| Os testes pgTAP | `supabase/gestao/testes/` (`npm run test:db:gestao`) |
| O acesso ao banco sem a senha | `scripts/banco-pela-api.mjs` (o login do CLI, `supabase login`) |
| A guarda | `test/unit/gestao-migracoes.test.js` |

## Aplicar e testar

```sh
supabase login                              # uma vez: o token fica no chaveiro do macOS
SECO=1 node scripts/aplicar-gestao.mjs      # ensaio: roda as migrações novas numa transação desfeita
node scripts/aplicar-gestao.mjs             # aplica as novas e expõe o esquema na API (PostgREST)
npm run test:db:gestao                      # os testes pgTAP (precisa do Docker: o pg_prove do CLI)
node scripts/testar-banco.mjs --via-cli     # os testes da escola pelo mesmo caminho, sem a senha
```

- **Nunca** `supabase db push` nem `supabase config push` para o esquema `gestao`. Quem aplica é o script.
- O projeto de cada chamada é conferido antes de cada uma: o da produção (`iszaomkinojwxymyglmh`) é recusado, até
  para ler, e o script sai com o código 2 antes de chamar o CLI. Sem `--ref`, vale o projeto vinculado
  (`supabase/.temp/project-ref`) ou a prévia.
- Cada migração roda numa transação, com a anotação em `gestao.migracoes_aplicadas` (versão, nome e sha256). Uma
  migração aplicada que mudou no disco é recusada: escreva outra. Uma migração não escreve `begin` nem `commit`.
- O script lê o token do CLI do chaveiro (ou de `SUPABASE_ACCESS_TOKEN`) e o guarda só em memória: nunca o imprime
  nem o grava.
- Os testes pelo CLI entram como `cli_login_postgres`, membro de `postgres` sem herdar os privilégios. Cada teste é
  copiado para uma pasta temporária com `set role postgres;` no começo, e cada `reset role;` vira `set role postgres;`.
  O arquivo no repositório fica como está e roda igual pelo psql (`SUPABASE_DB_PASSWORD=... npm run test:db`).

## O esquema

Cada empresa de gestão é uma **organização**. Toda tabela de uma organização tem `organizacao_id` e
`unique (organizacao_id, id)`, e toda chave estrangeira entre elas leva o `organizacao_id`: uma linha nunca aponta para
a de outra organização (`estrutura.test.sql` confere todas).

| Grupo | Tabelas |
| --- | --- |
| Referências (de todos; mudam só por migração) | `modelos_de_aeronave` (com a propulsão, a categoria do art. 33 da Lei 13.475/2017), `aerodromos`, `habilitacoes`, `habilitacoes_exigidas_por_modelo`, `tipos_de_documento`, `categorias_de_custo`, `servicos` |
| Organização | `organizacoes` (`demonstracao`: dados fictícios, respostas simuladas), `proprietarios`, `membros` (o papel) |
| Frota | `aeronaves`, `cotas` (a parte de cada proprietário, com vigência), `consultas_rab` (a última consulta à rab-api), `habilitacoes_exigidas_da_aeronave`, `documentos_da_aeronave`, `indisponibilidades_da_aeronave` |
| Pilotos | `pilotos`, `habilitacoes_do_piloto`, `documentos_do_piloto`, `ausencias_do_piloto` |
| Operação | `viagens`, `pernas` (o previsto e os calços), `tripulantes` |
| Fornecedores | `fornecedores`, `servicos_do_fornecedor`, `certificacoes_do_fornecedor`, `cotacoes`, `propostas`, `ordens_de_servico`, `avaliacoes`, `proximas_inspecoes` |
| Finanças | `orcamentos`, `lancamentos` |
| Dados pessoais (só o administrador) | `dados_pessoais_dos_pilotos`, `dados_pessoais_dos_proprietarios` |

As principais ligações (as referências e as tabelas de dados pessoais ficam de fora do desenho; toda seta leva o
`organizacao_id` junto):

```mermaid
erDiagram
  organizacoes ||--o{ membros : "papel de cada conta"
  organizacoes ||--o{ proprietarios : ""
  organizacoes ||--o{ aeronaves : ""
  organizacoes ||--o{ pilotos : ""
  organizacoes ||--o{ fornecedores : ""
  proprietarios ||--o{ cotas : ""
  aeronaves ||--o{ cotas : "somam 100"
  aeronaves ||--o| consultas_rab : "a última"
  aeronaves ||--o{ documentos_da_aeronave : ""
  aeronaves ||--o{ indisponibilidades_da_aeronave : ""
  aeronaves ||--o{ viagens : ""
  proprietarios ||--o{ viagens : "de quem é"
  viagens ||--|{ pernas : "em ordem"
  viagens ||--o{ tripulantes : "um comandante"
  pilotos ||--o{ tripulantes : ""
  pilotos ||--o{ habilitacoes_do_piloto : ""
  pilotos ||--o{ documentos_do_piloto : ""
  pilotos ||--o{ ausencias_do_piloto : ""
  fornecedores ||--o{ servicos_do_fornecedor : ""
  fornecedores ||--o{ certificacoes_do_fornecedor : ""
  cotacoes ||--o{ propostas : ""
  fornecedores ||--o{ propostas : ""
  propostas |o--o| ordens_de_servico : "a escolhida"
  aeronaves ||--o{ ordens_de_servico : ""
  ordens_de_servico ||--o{ avaliacoes : ""
  aeronaves ||--o{ proximas_inspecoes : ""
  aeronaves ||--o{ orcamentos : ""
  aeronaves ||--o{ lancamentos : ""
  viagens |o--o{ lancamentos : ""
  ordens_de_servico |o--o{ lancamentos : ""
```

### Cada fato uma vez

- **Calculado, não gravado:** o "vence em" de um documento, a situação de um lançamento (pago, a pagar, vencido, a
  reembolsar), a parte de cada proprietário num custo, as horas de um piloto no mês e as horas que faltam para a
  próxima inspeção. Tudo sai dos fatos, no app, com o dia de hoje em São Paulo. O `current_date` do servidor é o de UTC:
  à noite, já seria amanhã. No banco, quem precisa do dia usa `gestao.hoje()`.
- **A situação no RAB** fica só no código (`consultas_rab.situacao_codigo`). A descrição, o "normal" e os motivos saem
  dele no app, pela mesma tabela da rab-api. As validades do CA e do CVA ficam em `documentos_da_aeronave`, com a fonte
  `rab` e a hora da consulta.
- **A fonte** de um documento ou de uma habilitação: `rab` ou `civ` (a consulta, com `consultado_em`) ou `operador`
  (informado). O ano de fabricação e a tripulação mínima são sempre informados pelo operador: a rab-api não os devolve.
- **O tempo de voo é calço a calço** (Lei 13.475/2017, art. 30): cada perna guarda o previsto e, depois do voo, os
  calços (`calco_saida`, `calco_chegada`).

### O que o banco confere

- As cotas de uma aeronave somam 100 em toda data em que alguma vale. A conferência fica num gatilho no fim da
  transação: a venda de uma cota (fechar as antigas e abrir a nova) é uma transação só.
- As pernas de uma viagem vão em ordem (cada uma parte depois da chegada da anterior), e uma aeronave está em uma
  viagem não cancelada por vez. Também é um gatilho no fim da transação, e não uma *exclusion constraint*: a aeronave e
  a situação ficam na viagem e o horário na perna, e copiá-los para a perna repetiria o fato. Reabrir uma viagem
  cancelada também confere.
- Um comandante por viagem. Um documento de piloto nunca vai para uma aeronave: o tipo leva o `aplica_a` na chave. Os
  estados e os formatos são `check`, por exemplo a matrícula com o hífen e a competência no primeiro dia do mês.
- As Regras da escala e a Lei do Aeronauta (jornada, repouso, folgas e limites de horas) ficam no app, numa
  implementação só para o modo local e o banco: `js/gestao/regras/`. A tela avisa, e o operador decide. Uma escala
  confirmada contra uma regra guarda o motivo (`tripulantes.fora_da_regra`).

## Quem lê e quem grava

O papel de cada conta em cada organização fica em `membros`. As regras de acesso (RLS) chamam as funções
`gestao.papel_em`, `le_a_operacao`, `le_as_financas`, `grava_a_operacao`, `administra`, `proprietario_em` e
`aeronaves_do_proprietario`. Todas são security definer, com `search_path` vazio.

| | Administrador | Operador | Gestor | Proprietário |
| --- | --- | --- | --- | --- |
| Frota, pilotos, viagens, documentos | lê e grava | lê e grava | lê | só as aeronaves de que tem cota hoje, e o que é delas; dos pilotos, só o nome dos das viagens dele |
| Tripulação | pelas funções `escalar_tripulante` e `remover_tripulante` | idem | lê | lê, nas viagens dele |
| Cotas | lê e grava | lê | lê | só as dele |
| Fornecedores, ordens de serviço, inspeções | lê e grava | lê | lê | os das aeronaves dele |
| Finanças (orçamento e lançamentos) | lê e grava | — | lê | as das aeronaves dele |
| Dados pessoais | lê e grava | — | — | — |
| Membros | os da organização | a própria entrada | a própria entrada | a própria entrada |

O anônimo não entra no esquema. As referências são lidas por quem entrou e não são alteradas pela API. O
`service_role` (os scripts com a chave de serviço) alcança tudo, como no `public`. Por enquanto, os membros são
gravados só pelos scripts.

## A API

O esquema entra nos esquemas expostos do PostgREST pela API de gestão (`GET` e `PATCH /v1/projects/<ref>/postgrest`).
O script faz isso depois das migrações e confere em seguida. O app cria o cliente com `db: { schema: 'gestao' }`.

## Os dados da demonstração

A organização da demonstração (`organizacoes.demonstracao = true`) é preenchida pelo mesmo gerador que serve o modo
local (`js/gestao/gerador/`), com as datas contadas a partir do dia escolhido. O script de semeadura vem com o perfil
gestão (`scripts/semear-gestao-previa.mjs`): ele recusa a produção, apaga e refaz **só** a organização da demonstração e
inclui os membros pelos e-mails passados. Nada de dados reais: sem CPF, CNPJ, telefone ou e-mail nos dados.

## Levar o esquema para um projeto da A2

O esquema não depende de nada do `public` nem da escola: dá para levá-lo para um projeto Supabase só da A2.

1. Crie o projeto (de preferência em São Paulo, `sa-east-1`) e anote o ref.
2. `supabase login` com uma conta que tenha acesso a ele.
3. Rode `SECO=1 node scripts/aplicar-gestao.mjs --ref <ref>` e, depois, sem o `SECO` (o script aceita qualquer projeto
   que não seja o da produção). As mesmas migrações, a mesma ordem, a
   mesma anotação em `gestao.migracoes_aplicadas`; o script também expõe o esquema na API.
4. `node scripts/testar-banco.mjs --pasta supabase/gestao/testes --via-cli --ref <ref>`.
5. Crie a organização da A2 e os membros (um `insert` como `service_role`, ou o script de semeadura adaptado a uma
   organização sem `demonstracao`). Os dados da demonstração ficam na prévia.
6. No app, o projeto novo entra em `js/config-supabase.js` e na política de segurança de `gestao.html` (`connect-src`).

Ficam para essa hora: o Storage dos documentos (os PDFs do CA, do seguro), a autenticação da A2 (os convites e o
domínio dos e-mails) e as cópias de segurança do plano do projeto.
