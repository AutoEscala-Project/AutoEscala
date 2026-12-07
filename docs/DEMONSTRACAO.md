# A demonstração da gestão de aeronaves

A gestão de aeronaves é uma página à parte do app da escola: `/gestao`. Ela só existe na prévia e no servidor local. O endereço da produção recusa a página e não cria cliente, sessão nem dados.

Todos os dados são fictícios: as matrículas (PS-YAA a PS-YAJ, conferidas fora do RAB), os pilotos, os proprietários (Proprietário A (holding), Proprietário B, Cotistas C1 e C2) e os fornecedores (Oficina Alfa, FBO Bravo, Hangar Charlie, Seguradora Delta, Comissaria Echo). Não há CPF, CNPJ, telefone nem e-mail nos dados. O gerador é `js/gestao/gerador/` e os cenários do roteiro estão em `js/gestao/gerador/cenarios.js`, contados a partir do dia de hoje.

## As duas entradas

### 1. Na prévia, com uma conta

`https://autoescala-previa.altiv.workers.dev/gestao`

- Entre com uma conta que é membro da organização "Demonstração — Gestão de Aeronaves":
  - **Administrador** e **operador** escalam;
  - **gestor** só vê ("Escalar tripulação" não aparece).
- A conta da demonstração é `demonstracao.a2@autoescala.invalid` (gestor). A senha fica fora do repositório: peça a quem administra a prévia.
- A faixa "Demonstração · dados fictícios" aparece em cima. As mudanças vão para o banco da prévia (esquema `gestao`) e todos os membros as veem.
- **Para reiniciar**, semeie de novo (abaixo). Não há botão: o banco é compartilhado.

### 2. Sem rede (o plano B)

`/gestao?local=1&hoje=2026-12-16`, na prévia ou no servidor local (`npm run serve`).

- `local=1`: os dados do gerador no navegador, sem login e sem nenhum pedido fora do próprio endereço. As fontes e o jsPDF vêm do mesmo endereço, então funciona sem internet depois de aberta.
- `hoje=AAAA-MM-DD`: fixa o dia. Sem ele, vale hoje em São Paulo. O roteiro abaixo usa **16/12/2026**: os cenários caem em qualquer data, mas os dias e as horas citados na fala são os dessa data.
- Entra como Administrador.
- As mudanças ficam só neste navegador. **"Reiniciar demonstração"**, na faixa, apaga essas mudanças e volta aos dados gerados.

## Semear a prévia de novo (na véspera de uma demonstração ao vivo)

```sh
node scripts/semear-gestao-previa.mjs --administrador <seu e-mail> --administrador <e-mail do Gabriel>
```

- Refaz só a organização da demonstração, com o dia de hoje.
- Só fala com a prévia: o projeto da produção é recusado antes de qualquer chamada.
- Usa o token do `supabase login`.
- Troca a senha da conta da demonstração e grava a nova em `~/AutoEscala-demonstracao/conta-demonstracao.txt` (modo 600).
- `SECO=1` faz um ensaio numa transação desfeita.

## O roteiro (8 passos, uns 3 minutos)

O roteiro está em `scripts/roteiro-da-demonstracao.mjs`. O teste `test/e2e/demonstracao.spec.js` confere cada passo, e `scripts/gravar-demonstracao.mjs` grava o vídeo com ele. A fala abaixo vale para `?local=1&hoje=2026-12-16`.

1. **Voos: hoje e a semana.**
   - *"Aqui é o dia a dia da operação: o que sai hoje e a semana da frota inteira. Em vermelho, quatro viagens ainda sem tripulação."*
2. **"Escalar tripulação".**
   - *"Um clique escala as viagens seguindo a Lei do Aeronauta, a Lei 13.475. Três foram preenchidas. A ida e volta longa de sábado ficou aberta: a jornada passa das 11 horas, e o sistema sugere o pernoite."*
   - Abra a viagem do PS-YAA de quinta: *"E mostra quem ficou de fora e por quê: o Rafael pousou tarde ontem e não tem as 12 horas de repouso; o CMA da Patrícia vence hoje."*
   - Abra a do PS-YAD de sábado: *"O Marcos perderia o último fim de semana de folga possível do mês."*
3. **A aeronave que não pode voar.**
   - *"O PS-YAC está na Oficina Alfa: os dias dele aparecem fora de operação."*
   - No alerta da viagem do PS-YAG: *"O CVA dele vence antes de uma viagem já marcada. O sistema bloqueia e diz o motivo, antes de alguém descobrir no hangar."*
4. **Documentos.**
   - *"Todas as validades, da frota e dos pilotos, numa tela. Filtro: vence em até 60 dias."*
   - Abra o CVA do PS-YAG: *"Cada dado diz de onde veio. O CVA vem do RAB da ANAC. Aqui é uma resposta simulada, e a tela diz isso."*
   - Também exporta para CSV.
5. **Pilotos.**
   - *"A Juliana voou jato e turbo-hélice no mês: vale o limite menor de horas, o do art. 33."*
   - O Marcos: *"Aqui, as folgas do mês e o fim de semana livre que ainda resta."*
6. **Financeiro (Protótipo).**
   - *"Isto é um protótipo, com valores ilustrativos, para mostrar o caminho. O mês passado: uma conta vencida, e o PS-YAA acima do orçado. Ele fez viagens extras, e o combustível passou."*
   - Mostre o custo por hora.
   - No PS-YAF: *"O King Air dos cotistas, dividido 60/40, centavo a centavo."*
7. **Fornecedores (Protótipo).**
   - *"A Oficina Alfa, a ordem de serviço aberta do PS-YAC e a cotação: três propostas. A mais barata é de quem não tem RBAC 145."*
8. **Análise.**
   - *"O relatório do mês para o proprietário: voos e rotas, horas, custos contra o orçado, documentos que vencem em 90 dias e as ordens de serviço."*
   - "Exportar PDF": *"Sai pronto para mandar."*

## O que é real, o que é protótipo, o que é fictício

| | Hoje | Observação |
|---|---|---|
| Voos, a escala e as regras da Lei 13.475 (jornada, repouso, horas no mês e no ano, folgas, CMA, habilitações) | **Real**: funciona com dados de verdade | As regras estão em `js/gestao/regras/`, com testes |
| Pilotos, Aeronaves (o que bloqueia uma aeronave), Documentos (filtros, CSV) | **Real** | — |
| Os dados do RAB (CA, CVA, situação) | **Simulados** nesta demonstração ("resposta simulada") | A integração com a rab-api é o caminho; a tela sempre diz a fonte |
| A próxima inspeção | **Informada pela oficina** | Não é controle de manutenção |
| Financeiro e Fornecedores | **Protótipo** | Os números saem de uma tabela de valores ilustrativos, que a tela mostra |
| Relatório do proprietário e o PDF | **Real** sobre os dados; os custos vêm do Financeiro (protótipo) | — |
| Matrículas, pessoas, proprietários, fornecedores, valores | **Fictícios** | Nada do ACPM, nenhum dado pessoal |

## Checklist do Gabriel

- [ ] Na véspera: a prévia semeada de novo com o dia (acima) e o login testado com a conta que vai usar.
- [ ] Aberta numa aba, por garantia: `https://autoescala-previa.altiv.workers.dev/gestao?local=1&hoje=2026-12-16`. Se a rede cair, siga nela; ela não precisa de internet depois de carregada.
- [ ] Antes de começar: "Reiniciar demonstração" na aba sem rede, se ela já foi usada.
- [ ] Dizer logo no começo: **dados fictícios**; Financeiro e Fornecedores são **protótipos**; o RAB aqui é **simulado**.
- [ ] Citar a **Lei 13.475/2017** (Lei do Aeronauta).
- [ ] Na Análise, escolher "Proprietário A (holding)" e o mês passado, e exportar o PDF.
- [ ] O vídeo, se não der para mostrar ao vivo: `~/Altiv/demos/autoescala-demonstracao.mp4`.

## Gravar o vídeo

```sh
node scripts/gravar-demonstracao.mjs                      # ~/Altiv/demos/autoescala-demonstracao.mp4
node scripts/gravar-demonstracao.mjs --saida ~/outro.mp4 --ritmo 1.3
```

- Sobe o servidor local numa porta livre e grava o roteiro na demonstração sem rede, a 1920×1080, com o cursor e as legendas (do script, não do app).
- Converte para MP4 (H.264, `ffmpeg -preset veryfast`).
- Precisa do `ffmpeg`.
- O vídeo nunca fica dentro do repositório.
- Se o Google Drive para computador estiver instalado, copia o vídeo para `AutoEscala/comercial`.
