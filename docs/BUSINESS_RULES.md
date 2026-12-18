# Regras de negócio

Este documento tem duas partes: (1) o que estava errado na v1 e como foi corrigido, e (2) como as
regras de negócio funcionam hoje na v2, como referência para discussões futuras.

## 1. Bugs da v1 e a correção aplicada na v2

| # | Problema na v1 | Correção na v2 |
|---|---|---|
| 1 | Gravidade era texto livre editável em "Parâmetros" (`Grave/Gravíssimo/Médio/Leve`), mas toda a lógica de criticidade comparava com valores diferentes (`Crítica/Alta/Média/Baixa`) — qualquer desvio cadastrado manualmente nunca era classificado corretamente. | `Priority` e `DeviationStatus` viraram **enums fixos no banco** (`backend/prisma/schema.prisma`), usados consistentemente em todo o backend e frontend. Não são mais editáveis em "Parâmetros" — ver seção 2.3. |
| 2 | Anexos de evidência só guardavam nome/tamanho do arquivo; "baixar"/"visualizar" era decorativo (um toast). | Upload real em disco via multer (`POST /api/deviations/:id/files`), com download autenticado (`GET /api/deviations/:id/files/:fileId/download`). |
| 3 | `slaOnTime` não era calculado — ficava `undefined` em todo desvio criado pela UI, e `undefined !== false` era tratado como "dentro do prazo". O KPI de SLA mentia para qualquer dado real. | SLA agora é **derivado** (`computeSla` em `deviationService.ts`): compara `closedAt` (preenchido quando o status muda para `FECHADO`) contra `occurredAt`, usando o prazo configurável em `Settings.slaDays`. |
| 4 | A importação de planilha anunciava reconhecer colunas de Gravidade/Status/Medida/Turno/Responsável/Descrição, mas ignorava todas e usava valores fixos. | `ImportSpreadsheetModal` lê de fato todas essas colunas e mapeia para os enums corretos (`importService.ts`, `PRIORITY_MAP`/`STATUS_MAP`). |
| 5 | Reimportar a mesma planilha duplicava todos os registros. | Deduplicação por chave natural (condutor + placa + tipo + data) contra o banco e dentro do próprio arquivo (`importService.ts`). |
| 6 | IDs gerados por `array.length + 1`; excluir um registro do meio causava colisão de ID no próximo cadastro. | IDs são `autoincrement()` do Postgres (nunca reaproveitados); o código legível (`DEV-2026-014`) é derivado do ID real + ano de criação, nunca de contagem de linhas. |
| 7 | Pesos do "farol" de criticidade (10/6/3/1 pontos, limiares 15/6) e o prazo de SLA (7 dias) eram constantes fixas no JS. | Vivem na tabela `Settings` (singleton), editáveis na seção "Regras de SLA / Farol" da navbar lateral, só por `ADMIN`/`GESTOR`. |
| 8 | Ano "2026" hardcoded em vários lugares (prefixo de ID, meses dos gráficos, copyright do rodapé). | Tudo calculado dinamicamente a partir da data atual (`new Date()`), nunca fixo. |
| 9 | Exclusão de desvio/condutor era definitiva, sem trilha de auditoria — arriscado para um sistema de medidas disciplinares. | Soft delete (`deletedAt`) em `Deviation` e `Driver` + tabela `AuditLog` registrando toda criação/edição/exclusão/importação/login. |
| 10 | `innerHTML` com dados de usuário (título, descrição, nome de condutor, nome de arquivo) sem sanitização — risco de XSS armazenado. | React/JSX escapa texto por padrão; não há mais `innerHTML` manual em nenhum lugar do frontend. |
| 11 | Sem autenticação — qualquer pessoa com a URL via e editava tudo. | Login obrigatório (JWT); rotas de API protegidas por `requireAuth`; alteração de parâmetros sensíveis (Settings, remoção de parâmetros) restrita a `ADMIN`/`GESTOR`. |
| 12 | Lógica de cor de badge de status/prioridade duplicada em ~5 lugares do `app.js`. | Fonte única em `frontend/src/utils/labels.ts` + componentes `<StatusBadge>`/`<PriorityBadge>`/`<FarolBadge>`. |

## 2. Como as regras funcionam hoje

### 2.1 Farol de criticidade do condutor

Calculado em `backend/src/services/farolRules.ts::computeFarolFromDeviations` (função pura, a mesma
usada no cálculo ao vivo, no histórico e na reconstrução do passado), a partir dos desvios
**pendentes** (status Aberto ou Em Tratativa) e não excluídos do condutor:

```
pontos = Σ peso(gravidade de cada desvio PENDENTE)   // pesos em Settings (padrão: Crítica=10, Alta=6, Média=3, Baixa=1)

farol = "Crítico"  se pontos >= Settings.farolCriticoThreshold (padrão 15)
                     OU nº de desvios Crítica/Alta pendentes >= 2
                     OU desvios pendentes >= 4
farol = "Atenção"  se pontos >= Settings.farolAtencaoThreshold (padrão 6)
                     OU desvios pendentes >= 2
farol = "Normal"   caso contrário
```

**Concluir a tratativa retira os pontos do desvio**: o condutor desce de Crítico → Atenção → Normal
conforme conclui as tratativas. Reabrir um desvio devolve os pontos. Os contadores "Desvios" e
"Críticos" dos cards continuam contando todo o histórico (inclusive os concluídos).

### 2.1.1 Histórico de farol (reincidência)

Toda mudança de pontos ou de farol de um condutor grava uma linha em `DriverFarolEvent` (de/para,
pontos, motivo, desvio que provocou). A gravação acontece **na mesma transação** da operação que
mudou os desvios — registrar, editar, concluir, reabrir, excluir, importar planilha, ou alterar
pesos/limiares em Regras de SLA/Farol (`farolHistoryService.ts::syncDriverFarol`). A tabela só cresce.

- Concorrência: antes de comparar com o último evento, a transação trava as linhas dos condutores
  com `FOR NO KEY UPDATE`, sempre em ordem de id. Não usa `FOR UPDATE` porque inserir o desvio já
  deixou uma trava `FOR KEY SHARE` no condutor (chave estrangeira); `FOR UPDATE` faria duas
  transações esperarem uma pela outra (deadlock pego pelo teste de 50 criações simultâneas).
- Passado: na primeira subida com esta versão a tabela está vazia, e o backend reconstrói a evolução
  de cada condutor pelas datas dos desvios já cadastrados **antes** de começar a atender requisições
  (`rebuildFarolHistoryIfEmpty`). Os pontos entram na data do evento (ou no registro, se antes) e
  saem na data de conclusão. Usa os pesos/limiares atuais, porque os antigos não eram guardados.
  Esses eventos ficam marcados como `reconstructed`.
- Reincidência: "entrada em Crítico" = evento que leva a Crítico vindo de outro farol; "entrada em
  Atenção" = de Normal para Atenção; "recuperação" = volta ao Normal. Condutor com 2+ entradas em
  Crítico no período é reincidente. Tela: **Histórico de Farol** (menu) e a seção "Evolução do Farol"
  na página do condutor.

O ranking de condutores (Top 10, Dashboard, página de Condutores) ordena sempre do maior para o
menor número de pontos.

O KPI "Condutores Críticos/Atenção/Monitorar" do Dashboard usa a mesma lógica, e a pontuação de
cada condutor sempre considera **todos** os desvios pendentes dele (não só os dentro do filtro de
data atual) — a única coisa que o filtro de Contrato/Operação muda é **quais condutores entram na
contagem** (faz sentido "ver só os críticos deste contrato"; filtrar a pontuação em si pelo período
mudaria o que o farol representa).

Cada farol também tem um texto de "ação recomendada" associado (`Settings.recommendationCritico`,
`recommendationAtencao`, `recommendationNormal`), exibido na Visão por Condutor. Esses textos eram
fixos no componente de frontend; agora são editáveis em Regras de SLA/Farol por `ADMIN`/`GESTOR`.

### 2.2 SLA de tratativa

`Settings.slaDays` (padrão 7 dias). Para cada desvio:

- Se `status = FECHADO`: SLA cumprido se `closedAt - occurredAt <= slaDays`.
- Se ainda aberto/em tratativa: "vencido" (overdue) se `hoje - occurredAt > slaDays`.

`closedAt` é definido automaticamente pelo backend no momento em que o status muda para `FECHADO`
(`deviationService.ts::updateDeviation`), e limpo se o status for revertido — não é um campo que o
usuário edita manualmente.

### 2.3 Por que Gravidade e Status não são mais editáveis em "Parâmetros"

Departamentos, Tipos de Desvio e Ações de Tratativa são listas de apoio — nenhuma regra do sistema
depende do texto exato desses valores, então seguem editáveis livremente (tabelas `Department`,
`DeviationType`, `ActionType`).

Gravidade (`Priority`) e Status (`DeviationStatus`) **governam** cálculo de SLA, farol de
criticidade e cores de toda a interface. Deixá-los como texto livre foi exatamente o bug #1 desta
lista. Por isso viraram enums fixos no schema do banco — mudar esse vocabulário agora exige uma
migration de código, não um clique na tela de Parâmetros. Isso é intencional.

**Nota sobre os rótulos exibidos**: o enum de `Priority` continua `BAIXA | MEDIA | ALTA | CRITICA`
no banco — mas o **texto mostrado na interface** é "Leve / Médio / Grave / Gravíssimo"
(`PRIORITY_LABEL` em `frontend/src/utils/labels.ts`), a pedido do usuário. Sim, esse é o mesmo
vocabulário que causava o bug #1 na v1 — a diferença é que aqui ele é só um rótulo de exibição
mapeado a partir do enum fixo, nunca um valor armazenado ou comparado em lógica de negócio. Todo
`<select>` de Gravidade no frontend deriva suas opções de `PRIORITY_LABEL` (nunca duplica o texto),
então trocar esse vocabulário de novo no futuro é editar um único arquivo.

### 2.4 Classificação automática de Gravidade e sugestão de Medida (2026-11)

Cada `DeviationType` pode ter uma `defaultPriority` (Gravidade padrão) — campo opcional, configurável
em Parâmetros → Tipos de Desvio (`PUT /api/parameters/types/:id/default-priority`, ADMIN/GESTOR). Tipos
sem gravidade padrão continuam funcionando como sempre: a Gravidade é escolhida manualmente no
cadastro do desvio.

Quando o tipo **tem** gravidade padrão, o cadastro de desvio (`DeviationFormModal.tsx`) chama
`GET /api/deviations/suggest-action?driverId=&typeId=` assim que Condutor e Tipo de Desvio estão
ambos selecionados, e preenche automaticamente:

1. **Gravidade** = `defaultPriority` do tipo escolhido.
2. **Medida/Tratativa** = posição do condutor numa escada de escalonamento por gravidade
   (`EscalationRule`, também editável por ADMIN/GESTOR em Regras de SLA/Farol): a ordinal é
   `1 + quantos desvios dessa mesma gravidade o condutor já tem no histórico` (todo o histórico,
   não só um período; e excluindo o próprio registro quando está editando um desvio existente).
   Depois do último nível configurado para aquela gravidade, a sugestão repete a medida do último
   nível em vez de parar de sugerir (a escada "trava" na mais severa).

Isso é só uma **sugestão que pré-preenche** os campos — ambos continuam sendo `<select>` normais,
editáveis manualmente para qualquer caso que fuja da regra. Se o tipo não tem gravidade padrão, ou a
gravidade não tem nenhum nível de escalonamento configurado ainda, os campos simplesmente não são
tocados (sem erro, sem bloqueio).

Exemplo configurado por padrão (a pedido do usuário): **Fadiga = Gravíssimo**, com 1ª ocorrência →
Advertência Verbal, 2ª → Advertência Escrita, 3ª → Suspensão Disciplinar; e a gravidade
**Leve**, com 1ª ocorrência → conversa formal com o líder, 2ª → Advertência Verbal, 3ª → Advertência
escrita/formal. Outros tipos/gravidades ficam sem configuração até o ADMIN/GESTOR decidir os valores.

### 2.5 Importação de planilha

O parsing do `.xlsx`/`.xlsb`/`.csv` acontece no navegador (biblioteca SheetJS,
`ImportSpreadsheetModal.tsx`), que gera uma lista de linhas já no formato esperado pela API. O
backend (`POST /api/deviations/import`):

1. Mapeia rótulos em português (`Alta`, `Fechado`, etc.) para os enums corretos, com fallback seguro
   (`ALTA`/`ABERTO`) para valores não reconhecidos.
2. Cria automaticamente departamentos/tipos/ações/condutores que não existirem ainda.
3. Ignora linhas duplicadas (mesma combinação condutor+placa+tipo+data) já existentes no banco ou
   repetidas dentro do próprio arquivo.
4. Registra o resultado (`imported`/`skipped`/`newDrivers`) em `AuditLog`.

**Mapeamento de colunas (2026-11):** ao carregar o arquivo, o frontend tenta adivinhar qual coluna
da planilha corresponde a cada campo (Condutor, Placa, Matrícula, Contrato, etc.) comparando o nome
do cabeçalho contra uma lista de apelidos conhecidos (`FIELD_DEFS` em `ImportSpreadsheetModal.tsx`).
Isso é só um ponto de partida: o usuário sempre vê e pode corrigir esse mapeamento antes de
confirmar a importação, porque cada empresa/contrato nomeia colunas de um jeito (ex: "Frota"/
"Prefixo" em vez de "Placa", "Cracha" em vez de "Matrícula"). Um aviso aparece quando Placa ou
Matrícula não foram mapeadas, já que nesse caso o desvio entra com placa `"SEM-PLACA"` e o
condutor novo entra sem matrícula. Esse problema (detecção automática falhando silenciosamente,
sem opção de corrigir) foi a causa raiz de 94% dos desvios e 99% dos condutores da base real
importada ficarem sem essa informação.

### 2.6 Papéis de usuário

- `OPERADOR`: uso normal do sistema (CRUD de desvios/condutores, upload de arquivos). Não vê nem
  acessa Parâmetros nem Regras de SLA/Farol — esses itens somem da navbar para esse papel.
- `GESTOR`: tudo do operador + ver/editar/remover parâmetros + editar Regras de SLA/Farol.
- `ADMIN` ("superadmin"): tudo do gestor + gerenciar usuários (criar, editar papel/senha, remover
  acesso) + ações destrutivas de "Zona de Risco" (limpar dados, restaurar parâmetros padrão).

O frontend esconde (não só bloqueia) os itens de navegação e ações que o usuário logado não tem
permissão de usar: "Parâmetros" e "Regras de SLA/Farol" só aparecem na navbar para `ADMIN`/`GESTOR`;
"Gestão de Usuários" e "Zona de Risco" só aparecem para `ADMIN` (ver `NAV_ITEMS` em
`frontend/src/components/layout/navItems.ts`, com um campo `roles` por item). Além de sumir da
navbar, essas rotas também são protegidas por um guard (`RequireRole`) que redireciona quem não tem
o papel certo de volta para o painel, caso tente acessar a URL diretamente. A permissão real
continua sendo validada no backend (`requireRole`) em todos os casos — o frontend só evita que
alguém sem permissão veja uma tela ou clique num botão e receba um erro 403 sem explicação.

Remover um usuário (`DELETE /auth/users/:id`) é soft delete: desativa o login (`active=false`) sem
apagar o registro, porque `AuditLog.userId` referencia usuários e apagar de verdade quebraria o
histórico de quem fez o quê. Por isso um usuário também não pode remover a própria conta enquanto
está logado com ela (evita se autobloquear sem querer).

Isso ainda é uma granularidade simples — ver `docs/ROADMAP.md` para ideias de evolução (ex:
permissão por contrato/departamento).

### 2.7 Proteção contra força bruta no login

`POST /auth/login` tem rate limiting por IP (`backend/src/middleware/rateLimit.ts`): até 10
tentativas a cada 15 minutos, sem contar logins bem-sucedidos (`skipSuccessfulRequests: true`) —
então um usuário real errando a senha algumas vezes não é penalizado, só uma tentativa repetida de
adivinhar senha.

### 2.8 Campos removidos: CNH do condutor e Turno do desvio

Depois do primeiro uso real do sistema, esses dois campos foram removidos (não só escondidos) a
pedido do usuário: coluna `cnh` da tabela `drivers` e coluna `shift` da tabela `deviations` saíram
do `schema.prisma` por migration (`20261114185536_remove_cnh_and_shift`), e todo código que lia ou
gravava esses campos foi removido (formulários, tipos, seed, mapeamento de importação de planilha).
Se precisar readicionar algum dos dois no futuro, é uma migration nova + reverter essas remoções —
não existe um jeito de "só reativar" sem mexer no schema.

### 2.9 Frota do veículo

A partir de 2026-11, cada placa pode ter uma "frota" (identificação interna do veículo) atribuída,
guardada numa tabela própria (`Vehicle`, chaveada pela placa normalizada em maiúsculas) — não como
uma coluna em `Deviation`. Essa escolha é proposital: frota é uma característica do **veículo**, não
do desvio, então atribuí-la/editá-la vale para todo o histórico daquela placa, passado e futuro, sem
precisar editar desvio por desvio.

- No cadastro/edição de um desvio, o campo Frota preenche sozinho se a placa digitada já tiver uma
  frota cadastrada (`GET /api/vehicles/:plate`); o valor só é salvo no registro do veículo se o
  usuário realmente preencher algo (deixar em branco não apaga uma frota já cadastrada).
- O Ranking de Veículos do Dashboard mostra a frota de cada placa e tem um atalho "Atribuir frota"
  por card (`PUT /api/vehicles/:plate`), que também permite limpar a etiqueta (enviando vazio).
- Como `Vehicle` não é uma relação de `Deviation`, o enriquecimento com a frota acontece na camada
  de serviço (`deviationService`/`dashboardService` buscam a frota por placa depois de montar a
  lista), não via `include` do Prisma.
- Toda atribuição/edição de frota gera `CREATE`/`UPDATE` em `AuditLog` (entidade `Vehicle`, com o
  valor anterior e novo em `metadata`), igual ao resto do sistema — salvar o mesmo valor que já
  estava não gera entrada duplicada.
- A placa é normalizada com `trim()` + maiúsculas antes de salvar um desvio (cadastro manual e
  importação de planilha), para sempre bater com a chave normalizada de `Vehicle` — antes só tinha
  `toUpperCase()`, e uma placa com espaço residual fragmentaria o Ranking de Veículos em duas
  entradas para o mesmo veículo (bug latente, corrigido em 2026-11 antes de afetar dados reais).

### 2.10 Reset de dados ("Zona de Risco")

Diferente do soft delete usado nas exclusões individuais (que preserva histórico), as duas ações da
seção "Zona de Risco" (item próprio na navbar lateral, não mais dentro de Parâmetros) são
**destrutivas e permanentes** — pensadas para descartar dados fictícios/de teste antes de um uso real:

- **"Limpar Dados / Iniciar do Zero"** (`POST /admin/reset-data`): apaga todos os desvios (e os
  arquivos de anexo correspondentes, tanto no banco quanto em disco) e todos os condutores.
  Contratos/tipos/ações, usuários e configurações de SLA/farol **não** são afetados.
- **"Restaurar Parâmetros Padrão"** (`POST /admin/reset-parameters`): apaga os Contratos/Tipos/Ações
  atuais e recria a lista padrão de fábrica (a mesma usada no seed inicial, ver
  `backend/src/constants/defaultParameters.ts`). Só funciona se não houver nenhum desvio/condutor
  no banco (eles referenciam essas tabelas) — o backend recusa com `409` e uma mensagem explicando
  para rodar "Limpar Dados" primeiro.

Ambas ficam registradas em `AuditLog` (entidade `SystemReset:OperationalData` /
`SystemReset:Parameters`), mesmo apagando os dados que elas próprias removem.
