# Análise: o valor entregue (proposta do issue #116)

Proposta para o Pedro decidir **antes de qualquer código**. Nada aqui está construído e nada entra no lançamento de
30/11/2026. O esboço da tela é `docs/ANALISE-VALOR-esboco.html` (abra no navegador). Todos os números em reais, horas e
minutos dos exemplos são **inventados**. As citações `arquivo:linha` são da `previa` no commit `a97495a`.

## Em resumo

- **Sem dado novo** já dá para mostrar, por recurso, categoria e INVA: horas, voos, cancelamentos por motivo e o tempo
  parado entre voos.
- **Custo e margem** pedem três números que o app não tem: o custo por hora de cada recurso, o valor por hora de cada
  INVA e a receita por hora. Recomendo uma tabela própria no servidor, com data de vigência, **fora do cadastro** (que a
  Secretaria e o Operador leem). O formato dos dados continua o 31.
- **O app não sabe quanto a diretoria ganhou por causa dele.** Não há medição de antes. A tela diz "margem das horas
  escaladas" e "diferença para o período-base", nunca "ganho gerado pelo AutoEscala".
- **O tempo de montagem** não sai do Histórico com honestidade: precisa de uma medição curta, com cronômetro, dos dois lados.

As sete decisões estão no fim.

## 1. O que existe hoje

**A tela.** `#s-analise` (`index.html:1212-1222`), eventos em `js/eventos/bi.js`, desenho em `js/views/bi.js`
(`rBI`). Operador, Administrador e Gestor a veem; a Secretaria, não (`js/telas.js`, `analise`, `SEM_SECRETARIA`). Ela
soma horas no dia, em 7 dias e no mês, por recurso, instrutor e missão. A leitura traz o mês da data base e os 7 dias
(`js/actions.js:482`), pela consulta de `dias` (`js/backends/supabase.js:162`), e `biDosDias` (`js/dias.js:205`) guarda
só `out`, `tot` e `rej`.

**Três limites dela para uma conta de dinheiro:**
1. Não separa o passado do futuro, nem o aprovado do rascunho: o mês inclui o que ainda vai voar.
2. Agrupa o INVA pelo **nome** (`js/views/bi.js:90`): dois de mesmo nome somam juntos, e quem mudou de nome divide em dois.
3. `biDosDias` joga fora `fStatus`, `fObs`, `av` e `aprovacao`, que a conta nova precisa.

O que aproveitar: o cancelado sai, e a turma de Ground conta uma vez (`js/views/bi.js:70-79`).

**O que cada data guarda** (`public.dias.conteudo`; `js/dias.js:28-49` e `separar`):

| Campo | Serve para | Limite |
|---|---|---|
| `resultado.out[]`: `fKey`, `classKey`, `a`, `b`, `h`, `r`, `eqType`, `insId`, `mis`, `trecho`, `status` (`js/escala-gravada.js`) | horas, recurso, INVA, categoria | `h` é a duração **escalada**, em décimos de hora; a hora real de pouso não é gravada. Linhas importadas do BI antigo podem ter só `fKey` |
| `fStatus`, `fObs` | cancelado e motivo (seis, `js/status.js:9`), atraso (`novoInicio`) | status marcado à mão; só o último fica |
| `aprovacao`, `reabertura` (`{ em, por }`) | a escala foi aprovada, e quando | só a última; reabrir zera `aprovacao` (`js/aprovacao.js`) |
| `ins`, `av`, `fechamentos` | quem veio, o que estava parado | o valor final do dia |
| `horas` | horas até a revisão de 50 h | só de quem foi informado |
| `exportacoes` | a última exportação de cada arquivo | só a última |
| coluna `atualizado_em`, `versao` | a última gravação | **não serve de medida:** a varredura do lançamento regrava todas as datas (`docs/LANCAMENTO.md`) e não há versões guardadas |

**O Histórico** (`public.historico`, `supabase/migrations/20261110201618_dias_e_historico.sql`): `data` (a data da
escala), `registrado_em` (relógio do servidor), `autor`, `tipo` (`inc`, `exc`, `mod`), `descricao` em texto livre. Só
cresce. O app o lê por data (`js/backends/supabase.js:211`). Não grava a abertura da tela, o tempo lendo, o que foi
tentado e recusado, nem o começo do trabalho. As entradas importadas têm uma data só (`importado`). Reconhecer o que
aconteceu pelo texto da descrição é frágil, e ela traz nomes: a análise usaria só `registrado_em`, nunca o texto.

**Os pedidos** (`public.solicitacoes`): `registrado_em`, `cancelada_em` e `aprovada_em`. Os aprovados na conversão têm
`aprovada_por = 'importação anterior'` e a hora da migração (`20261129100000_aprovacao_dos_pedidos.sql:378`): ficam fora
de qualquer conta de prazo.

**Recursos e categorias.** Cinco categorias: C152, C172, Simulador, PA-34 e Sala Ground (`js/categorias.js:7`). A frota
fica no cadastro (`js/frota.js:108`); **a sala é uma só** e não é da frota (`SALA-GROUND`, `js/config.js:17`). O "custo
de cada sala" do pedido é, hoje, o de uma.

**Quem lê o quê.** Uma regra só para `documentos`, `dias` e `historico`: `le_a_escala()`, que é Operador (e
Administrador), Gestor e Secretaria (`20261113140000_leitura_por_perfil.sql:7`). **Pôr custo no cadastro é mostrá-lo à
Secretaria e ao Operador**, mesmo com a tela escondida: a API entrega o documento. O modelo a seguir já existe:
`dados_pessoais`, tabela própria com política própria (`20261113150000_dados_pessoais.sql`). Duas armadilhas:
- `perfil_atual()` transforma o Administrador em Operador; para separá-los é preciso `administrador_atual()`
  (`20261111122858_contas_e_administracao.sql:17`).
- O Histórico é lido por todos os perfis da escala: um valor em reais **nunca** vai na descrição dele.

**Formato.** 31 (`js/migracoes.js:16`). `recurso()` em `js/frota.js` e `separar()` em `js/dias.js` descartam campos que
não conhecem; por isso cada campo novo no cadastro exige formato novo, e o servidor recusa as abas anteriores
(`20261114143242_formato_e_status_do_dia.sql`).

## 2. O que dá para calcular

**Hoje, sem dado novo:** horas e unidades por recurso, categoria e INVA; cancelamentos por motivo; atrasos; pedidos
recusados na escala final (`resultado.al`); tempo parado entre voos; proporção de voos marcados Pousou.

**Com os três valores por hora:** custo, receita e margem por recurso, categoria e INVA; custo por hora.

**Com uma medição à parte:** o tempo de montagem da escala.

**Não dá, e a tela não promete:**
- O ganho *causado* pelo AutoEscala: faltaria saber o que teria acontecido sem ele.
- **Remarcações evitadas:** o que foi evitado não gera registro. Conta-se o que aconteceu (cancelados, atrasados).
- O tempo de montagem **por recurso ou por categoria**: monta-se a escala inteira de uma vez, e ratear inventaria o
  número. Por recurso e por categoria, "tempo" é o tempo **parado**.
- Horas realmente voadas, lucro da escola (aluguel, seguro, administração e impostos ficam fora) e receita recebida.
- A vaga do cancelado que a lista de espera ocupou: fica só no texto do Histórico.

## 3. As fórmulas

Unidades: dinheiro em **centavos inteiros**; duração em **minutos inteiros**, `min = round(h × 60)` (0,1 h = 6 min
exatos). Arredonda-se por unidade, e os totais somam inteiros: a soma das linhas é sempre o total.

**A unidade** é a turma ou o voo (`unidadeDoVoo`, `js/voo.js:10`), por **data + unidade** (a chave repete em outras datas).

**O que entra na conta:**

```
conta(u) = data(u) < hoje (São Paulo)
         e o dia não é simulado
         e alguma linha de u não está cancelada   (statusDoVoo, js/voo.js:8)
         e (o dia tem aprovacao  ou  alguma linha está Em Voo, Atrasado ou Pousou)
```

Na turma, cada aluno tem a sua linha: cancelado um, ela segue; cancelados todos, sai. O resto do passado (rascunho nunca
aprovado) é contado à parte, em "datas fora da conta".

**Por unidade** (o valor é o que vigia na data do voo):

```
custo_recurso (R$) = min × custo_hora[recurso] / 60
custo_inva    (R$) = min × valor_hora[INVA, atividade] / 60      atividade: voo, simulador ou ground
receita       (R$) = min × receita_hora[categoria] / 60
receita do Ground  = alunos não cancelados × min × receita_hora[ground, por aluno] / 60
margem        (R$) = receita − custo_recurso − custo_inva
```

Falta qualquer um dos três: a unidade é **sem valor** e fica fora de *todos* os totais em dinheiro (nunca vale zero;
zero só se alguém digitou zero). O total sempre vem com a cobertura:

```
cobertura (%)               = minutos com valor / minutos que entram na conta × 100
custo do recurso por hora   = Σ custo_recurso / Σ horas                  (R$/h)
custo total por hora        = Σ (custo_recurso + custo_inva) / Σ horas   (R$/h)
confiança do realizado (%)  = unidades marcadas Pousou / unidades que entram × 100
```

Tempo parado, por data e recurso (ou INVA), com os intervalos efetivos (`intervaloEfetivo`, `js/status.js:106`) e a
ocupação do Noturno (`ocupacaoDoVoo`, `js/voo.js`); é a conta de `js/metricas.js` com esses dois cuidados:

```
parado (min) = Σ dos vazios entre o primeiro e o último compromisso do dia
índice       = Σ parado / Σ horas escaladas         (hora parada por hora escalada)
diferença (h) = (índice_base − índice_agora) × horas_agora
```

A diferença é negativa quando piorou, e aparece assim. Recurso que não voou no dia não tem "parado" (não há entre o quê).
Índice sem período-base: "sem base", não zero.

### Exemplo (números inventados)

Custo/h: C152 R$ 300, C172 R$ 420, simulador R$ 90, sala R$ 20. Receita/h: C152 R$ 520, C172 R$ 700, simulador R$ 200,
Ground R$ 40 por aluno. INVA/h: voo R$ 80, simulador R$ 60, Ground R$ 50. O PA-34 não tem valor digitado.

| # | Unidade | INVA | Horas | Receita | Recurso | INVA R$ | Margem |
|---|---|---|---|---|---|---|---|
| 1 | C152, Voo Local | 1 | 1,5 | 780 | 450 | 120 | 210 |
| 2 | Simulador | 2 | 2,0 | 400 | 180 | 120 | 100 |
| 3 | Ground, 3 alunos, 1 cancelado | 2 | 1,5 | 2 × 1,5 × 40 = 120 | 30 | 75 | 15 |
| 4 | C172, Noturno (ida e noite) | 1 | 4,0 | 2.800 | 1.680 | 320 | 800 |
| 5 | C172, volta, no dia seguinte | 1 | 1,0 | 700 | 420 | 80 | 200 |
| 6 | C152, cancelado (1,0 h) | 1 | fora | | | | |
| 7 | PA-34, sem valor | 2 | 1,0 | sem valor | | | |
| | **Total** | | **10,0** | **4.800** | **2.760** | **715** | **1.325** |

Cobertura: 10,0 / 11,0 h = 90,9%. Custo total por hora: (2.760 + 715) / 10,0 = R$ 347,50. Por INVA: INVA 1, 6,5 h e
margem 1.210; INVA 2, 3,5 h e margem 115; somam 1.325.

Tempo parado: no período-base, 200 h escaladas e 80 h paradas, índice 0,40; agora, 250 h e 75 h, índice 0,30. Diferença:
(0,40 − 0,30) × 250 = **25 h paradas a menos que no ritmo do período-base**.

## 4. "Tempo poupado" sem prometer demais

São duas medidas separadas, **nunca somadas** (horas de avião não são horas de gente) e **nunca convertidas em reais**.

**(a) Tempo parado, por recurso, categoria e INVA.** Compara o período com um período-base de dias já gravados e congela
as datas dele. Chuva, demanda, frota e número de INVAs também mudam o índice: a tela mostra os dois períodos, as horas e
os dias de cada um, e avisa que é diferença, não efeito. Se uma categoria tem menos de 20 h no base ou no período, mostra
"poucos dados". *Atenção:* nas datas da v1 o motor **já era o AutoEscala**; compará-las com as de agora mede a v2 contra a
v1, não contra a montagem à mão.

**(b) Tempo de montagem, da escola inteira.** Não existe registro de quanto levava à mão. Proposta: 5 datas montadas à
mão e 5 no AutoEscala, cronometradas por quem monta, do mesmo tipo (dias úteis, demanda parecida). Guarda data, modo e
minutos, sem o nome da pessoa.

```
poupado (h)     = (mediana_à_mão − mediana_no_app) × escalas aprovadas no período / 60
faixa: de (mín_à_mão − máx_no_app) até (máx_à_mão − mín_no_app), também × escalas / 60
```

Exemplo inventado: à mão, mediana 90 (75 a 110 min); no app, 35 (28 a 45); 22 escalas. (90 − 35) × 22 = 1.210 min =
**cerca de 20 h no mês (de 11 h a 30 h)**. Com menos de 3 medidas de cada lado, não há número. Se só houver a lembrança
de alguém, o rótulo é "declarado por…", nunca "medido".

**O que não usar como medida de antes ou de agora:** "da primeira entrada do Histórico à aprovação" (inclui a espera, o
almoço e a noite) e "somar sessões de cliques" (não vê quem lê sem clicar, subestima, e contra um cronômetro à mão
inflaria o ganho). Os dois lados usam o mesmo instrumento. Nada mede operador individualmente.

## 5. Onde guardar os valores

| Opção | Como | Contra |
|---|---|---|
| A. No cadastro | `frota[].custoHora`, `ins[].valorHora`; formato novo, com migração | Operador e Secretaria leem pela API; sem vigência, mudar o preço muda o passado; obriga todas as abas a recarregar; as rotas do cadastro os descartam se esquecidas |
| **B. Tabela própria (recomendada)** | `valores_por_hora`, com vigência e RLS própria | Migração e duas funções no servidor |
| C. Documento novo em `documentos` | chave `valores` | a política da tabela teria uma exceção por chave; sem vigência natural; concorrência do documento inteiro |

**Recomendo a B.** Não muda o formato (continua 31), o motor, o cadastro nem os dias; desligá-la não deixa rastro.

```
public.valores_por_hora
  id             bigint identity, primary key
  tipo           text    'recurso' | 'inva' | 'receita'
  alvo           text    a matrícula (ou SALA-GROUND) | o id do INVA, ou '*' (o padrão da escola) | a categoria
  atividade      text    'voo' | 'simulador' | 'ground' no tipo 'inva'; vazia nos outros
  centavos       integer 0 a 10.000.000, ou null (encerra: a partir daqui, sem valor)
  vale_de        date
  registrado_em  timestamptz now()
  registrado_por text    o nome da conta
```

- **Só cresce.** O valor numa data é o da linha de maior `vale_de` ≤ data; no empate, o maior `id` (uma correção é outra
  linha). O próprio registro é a auditoria, já que o Histórico não pode levar valores.
- **INVA:** a linha do INVA vence a `'*'`. Uma linha própria encerrada (null) volta para a `'*'`.
- **Alvo estável:** a matrícula sobrevive à retirada do recurso; o id do INVA não é reaproveitado (`S.nid++`,
  `js/eventos/instrutores.js:76`). Linhas antigas só com o nome caem em "sem valor", não em adivinhação.
- **Quem lê:** `administrador_atual()` ou perfil Gestor, por uma função `le_valores()`. **Quem grava:** só o
  Administrador, por `salvar_valores(jsonb)` (tudo ou nada). Sem insert, update e delete direto; nada para `anon`.
- **Atenção à inferência:** custo do INVA ÷ horas = quanto ele recebe por hora. Quem vê o custo por INVA vê o valor dele.
  Por isso tabela, tela e exportação têm a mesma regra, e a conta é feita no navegador só de quem lê a tabela.
- **Modo local:** as mesmas operações no navegador, só para testes e demonstração; a proteção real é a do servidor.
- O link do Gestor e a TV não mudam: não levam valores.

Para a medição de montagem, outra tabela pequena na mesma migração ou na do passo 6: `medicoes_de_montagem` (data, modo,
minutos), com a mesma RLS.

**Onde digitar.** O issue sugere Recursos e INVAs. Recomendo um painel único, "Valores por hora", na própria Análise e só
para o Administrador: as duas telas são do dia a dia de quem não deve ver os valores, e com o painel digita-se tudo numa
vez e vê-se o que falta.

## 6. Casos-limite

| Caso | Regra |
|---|---|
| Cancelado | nem receita nem custo; aparece em "cancelados por motivo". Multa ou hora perdida não são estimadas |
| Cancelado depois de Em Voo | vale o último status |
| Atrasado | a mesma duração; muda só o tempo parado |
| Noturno | duas unidades em datas diferentes: 4 h no dia (ida e noite juntas) e 1 h na volta (`js/config.js:79`, `js/conferencia.js:162-185`, chave `_2`). Cada uma na sua data, sem duplicar; pernoite do INVA fora. Um mês pode levar a noite e o outro a volta |
| Volta do Noturno cancelada | conta só a noite; a remarcação da volta não é registrada no app |
| Noturno no tempo parado | a volta ocupa até 10:10 (`ocupacaoDoVoo`); a noite em BH não é tempo parado |
| Simulador | custo e receita próprios, valor de INVA "simulador"; fora de horas **de voo** (`horasDeVooDoDia`, `js/limites.js:36`, só avião) |
| Sala Ground | uma ocupação por turma; receita por aluno presente; a turma sem recurso próprio além da sala |
| INVA compartilhado na turma | o custo do INVA conta uma vez por turma, não por aluno; a turma cancelada em parte paga inteira |
| Dois INVAs no mesmo voo, ou troca no meio do dia | o app guarda um INVA por voo, o último: todo o voo é dele |
| Voo Solo | há um INVA na linha (que autoriza do chão). Recomendo contar como voo (decisão 3) |
| Horas fora do app (`horasExternas`) | fora: não têm recurso nem receita |
| Recurso ou INVA retirado, renomeado ou inativo | a linha fica, com as horas e o valor que vigiam |
| Data reaberta e nunca reaprovada | fora da conta, salvo os voos já em andamento |
| Dia simulado (modo local), linha antiga sem `h`, `r` ou `insId` | fora; contada em "fora da conta" |
| Mudança de preço no meio do mês | pela vigência, voo a voo |
| Muitas datas | uma consulta devolve no máximo 1.000 linhas: `dias` cabe; o Histórico, se um dia for lido por período, precisa de páginas |

## 7. A tela (esboço)

`docs/ANALISE-VALOR-esboco.html`, com o visual de hoje e os números do exemplo acima, em largura de computador e de
celular. A Análise de hoje continua embaixo, como está. Acima dela, só para Administrador e Gestor:

1. o período (mês; anterior e seguinte) e quatro números: margem, custo por hora, horas, cobertura;
2. "Por recurso" e "Por INVA", com o custo por hora, e a linha **sem valor** visível;
3. "Tempo", com o parado por categoria e a montagem, cada um com a sua ressalva;
4. "Fora da conta": datas não aprovadas, cancelados por motivo, unidades sem valor;
5. para o Administrador, "Valores por hora".

Para os outros perfis a tela de hoje não muda.

## 8. A construção, em PRs pequenos

Cada um: testes primeiro, para a `previa`, revisão do outro lado; 1 e 2 não se tocam.

1. **`js/valor.js` puro** (unidades, vigência, totais, cobertura), sem tela. *Unitários:* o exemplo da seção 3 inteiro;
   cada linha da seção 6; centavos (as linhas somam o total); homônimos por `insId`; ida e volta do Noturno em meses
   diferentes; sem valor ≠ zero; vigência na véspera, no dia e no empate.
2. **Migração** `valores_por_hora`, `le_valores()`, `salvar_valores()`. *test:db:* os cinco perfis (leitura e gravação
   recusadas a Operador, Secretaria, Painel e anônimo; Gestor lê e não grava; Administrador grava); escrita direta
   recusada; limites. O espelho local segue o servidor. Pedro aplica em produção.
3. **Backends e o painel "Valores por hora"** (Administrador). *Unitários* do backend local; *e2e:* digitar, corrigir,
   encerrar, e os outros perfis sem o painel e sem a chamada.
4. **A Análise com dinheiro:** recurso, INVA, cobertura e fora da conta. *e2e:* Administrador e Gestor veem, Operador e
   Secretaria não; celular; teclado e leitor de tela; a Análise de hoje igual.
5. **O tempo parado** e o período-base. *Unitários:* Noturno, atraso, Ground sobreposto, sem base, piora negativa.
6. **A medição de montagem:** a tabela, o registro e a faixa. *test:db* e unitários (menos de 3 medidas: sem número).
7. **Manual** e a nota de "como ler", depois da aprovação da diretoria.

Os passos 1 a 4 já atendem custo e margem; 5 e 6 são independentes entre si e podem esperar.

## 9. O que foi verificado sobre a publicação

`docs/` **não vai para o ar**: `scripts/pasta-publicada.mjs` copia só `index.html`, `painel.html`, `planilha.html`,
`css`, `js`, `img` e `modelos`; `.github/workflows/publicar.yml` monta essa pasta e o `wrangler.jsonc` publica só
`./publicar`, nos dois ambientes; `test/unit/pasta-publicada.test.js` falha se aparecer qualquer outra coisa. O esboço
não é referenciado por nenhuma página, e as cores dele são uma cópia, não um link para `css/`.

## 10. Decisões do Pedro

1. **O que é "ganho"?** *Recomendo:* a **margem das horas escaladas** (receita − custo do recurso − INVA), com esse nome,
   sem atribuí-la ao AutoEscala. Alternativa: só custo, sem receita, se a escola não quiser digitar preço.
2. **Quais voos contam?** *Recomendo:* passados, não cancelados, de escala aprovada (ou já em andamento), com a
   porcentagem marcada Pousou ao lado. Só os Pousou é mais rígido, mas depende de a operação marcar todos.
3. **Como definir os valores?** *Recomendo:* recurso, o custo variável por hora (combustível, manutenção, reserva), sem
   INVA nem custo fixo; INVA, um padrão da escola por atividade (voo, simulador, Ground) e exceções por pessoa; receita,
   por categoria, e Ground por aluno. Voo Solo e a volta do Noturno valem como voo.
4. **Quem digita e quem vê?** *Recomendo:* digita só o Administrador; veem o Administrador e o Gestor (a diretoria).
   Operador e Secretaria não. Confirme que **toda conta Gestor** pode ver quanto cada INVA recebe; se não, o Gestor lê
   só custo de recurso e receita, e a margem (que pede o valor do INVA) fica só para o Administrador, na política da tabela.
5. **Onde guardar?** *Recomendo:* a opção B (tabela própria, com vigência, formato 31 mantido) e o painel único na Análise.
6. **O período-base e a medição do tempo?** *Recomendo:* para o parado, as quatro semanas completas anteriores a
   30/11 (se a produção as tiver aprovadas; uma contagem só de leitura, sua), com o rótulo "v1"; para a montagem, as 5 + 5
   datas cronometradas. Sem elas, a tela sai sem "tempo poupado", não com um número declarado.
7. **O esboço está aprovado?** Se sim, começa pelo PR 1, depois que o lançamento estiver estável.

