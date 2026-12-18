# Arquitetura

![Mapa de arquitetura](architecture/v1.png)

> Mapa gerado por `docs/architecture/draw.py` (renderize com `docs/architecture/render.sh`). Ao mudar a arquitetura, edite o script e renderize de novo.

## Visão geral

```
┌─────────────────┐       HTTPS/JSON        ┌──────────────────┐       SQL        ┌────────────┐
│  React (Vite)    │ ───────────────────────▶ │  Express API      │ ───────────────▶ │ PostgreSQL  │
│  :5173            │ ◀─────────────────────── │  :3001             │ ◀─────────────── │ :5433 (host)│
└─────────────────┘      JWT no header        └──────────────────┘    via Prisma     └────────────┘
                                                        │
                                                        ▼
                                                 backend/uploads/
                                                 (arquivos anexados)
```

- O frontend nunca acessa o banco diretamente — tudo passa pela API REST do backend.
- Autenticação via JWT: o token fica em `localStorage` no navegador e é enviado no header
  `Authorization: Bearer <token>` em toda chamada (ver `frontend/src/api/client.ts`).
- Os anexos de desvios são arquivos reais salvos em `backend/uploads/<deviationId>/`, não apenas
  metadados — isso corrige um bug da v1 (ver `docs/BUSINESS_RULES.md`).

## Por que esse stack

- **PostgreSQL via Docker**: banco relacional real, compartilhado entre todos os usuários do CCO
  (ao contrário da v1, que guardava tudo em `localStorage` do navegador — sem compartilhamento,
  sem backup, perdido ao limpar o navegador).
- **Prisma**: migrations versionadas, enums validados no nível do banco (crucial para o bug de
  prioridades da v1), e tipos TypeScript gerados automaticamente a partir do schema.
- **Express**: simples, maduro, suficiente para a superfície de API deste projeto. Não há
  necessidade de um framework mais pesado (NestJS, etc.) no tamanho atual do sistema.
- **React + Vite**: SPA com JSX, que escapa HTML automaticamente — elimina a classe de bug de
  XSS por `innerHTML` presente na v1 (texto de condutor/título/descrição inserido direto no DOM).
- **React Query**: cache e invalidação de dados do servidor sem precisar escrever manualmente
  loading/error/refetch em cada tela (a v1 tinha ~15 funções `render*()` chamadas manualmente
  depois de cada mutação).
- **Tailwind v4**: mesma linguagem visual da v1 (tokens de cor `brand-lime`/`brand-dark` etc.),
  migrada para o plugin oficial do Vite em vez do script CDN (que o próprio Tailwind desaconselha
  para produção).

## Estrutura do backend (`backend/src`) — arquitetura em camadas

```mermaid
flowchart LR
    C[Cliente<br/>React] -->|HTTP + JWT<br/>+ Idempotency-Key| M

    subgraph API[Express API]
      direction LR
      M[Middlewares<br/>helmet · CORS · rate limit<br/>requireAuth · requireRole<br/>idempotency · multer] --> R[Rotas<br/>validação zod de<br/>params / query / body]
      R --> S[Services<br/>regras de negócio<br/>transações]
      S --> P[Prisma ORM<br/>queries parametrizadas]
      E[errorHandler<br/>Zod / Prisma / Multer → HTTP]
    end

    P -->|pool de conexões| DB[(PostgreSQL 16)]
    S -->|anexos| FS[(uploads/)]
```

Cada camada tem uma responsabilidade única e só conversa com a camada de baixo:

| Camada | Pasta | Responsabilidade | Não faz |
|---|---|---|---|
| Middlewares | `middleware/` | Autenticação (JWT + checagem no banco), autorização por papel, idempotência, rate limit, upload, tradução de erros | Regra de negócio |
| Rotas | `routes/` | Ler a requisição, **validar tudo com zod** (`validation/common.ts`), chamar o service, escolher o status HTTP | Acessar o Prisma diretamente |
| Services | `services/` | Regras de negócio, transações, auditoria | Ler `req`/`res` |
| Acesso a dados | `lib/prisma.ts` | Cliente Prisma único, `withTransaction` (retry de deadlock), tipo `Db` | — |

```
config/env.ts        Variáveis de ambiente tipadas; recusa JWT_SECRET fraco em produção
lib/prisma.ts        Prisma Client único + withTransaction() + tipo Db (cliente global ou de transação)
validation/common.ts Schemas zod compartilhados (IDs, enums, datas, paginação, senha)
middleware/          auth.ts, idempotency.ts, upload.ts, rateLimit.ts, errorHandler.ts
routes/              Um arquivo por domínio — nenhuma rota fala com o Prisma diretamente
services/            auth, deviation, driver, import, file, parameter, escalation, settings,
                     vehicle, dashboard, admin, audit
utils/               AppError, asyncHandler
```

**Nota sobre `parameterService.ts`**: departamentos, tipos de desvio e ações de tratativa são três
tabelas com o mesmo formato (`id`, `name`, `active`). Os delegates do Prisma de cada uma têm tipos
distintos, então o service usa um `switch` que devolve o delegate de `Department` como forma comum.
A categoria vem da URL e é validada como enum fechado (`departments | types | actions`).

## Banco de dados e SQL injection

Todo acesso ao banco passa pelo **Prisma ORM** — o código não tem nenhum `$queryRaw`,
`$executeRaw` ou SQL montado com strings. O Prisma envia todos os valores como **parâmetros
vinculados** (prepared statements), então um texto como `'; DROP TABLE deviations; --` é sempre
tratado como dado, nunca como comando. Isso é verificado por testes automatizados
(`tests/integration/security.test.ts`). Se algum dia for necessário SQL manual, use apenas a forma
com template tag (`` prisma.$queryRaw`... ${valor}` ``), que também parametriza — **nunca**
`$queryRawUnsafe` com concatenação.

Além disso, a validação zod nas rotas impede que tipos inesperados cheguem ao Prisma (ex:
`?search[]=a` vira 422, `?priority=XYZ` vira 422, `/deviations/abc` vira 422).

## Idempotência

| Método | Como é garantida |
|---|---|
| `GET` | Somente leitura. |
| `PUT` | Idempotente por natureza: grava o estado final enviado. Casos especiais tratados: fechar um desvio já fechado não altera `closedAt`; gravar a mesma frota não gera auditoria nova. |
| `DELETE` | Soft delete idempotente: repetir responde `204` sem regravar `deletedAt` nem duplicar auditoria. A transição usa `updateMany({ where: { id, deletedAt: null } })`, então mesmo DELETEs **simultâneos** produzem um único efeito. Só um ID que nunca existiu responde `404`. |
| `POST` | Header **`Idempotency-Key`** (`middleware/idempotency.ts`), detalhado abaixo. |
| Importação | Além da chave, deduplica por chave natural (condutor + placa + tipo + data): reimportar o mesmo arquivo não duplica nada. |
| Resets (admin) | Repetir leva ao mesmo estado final (o 2º "Limpar Dados" remove 0 registros). |

**Protocolo da `Idempotency-Key`** (mesmo modelo do Stripe):

```mermaid
sequenceDiagram
    participant C as Cliente
    participant API
    participant DB as idempotency_keys
    C->>API: POST /deviations (Idempotency-Key: K)
    API->>DB: INSERT (userId, K, hash do corpo)  — PK garante unicidade
    API->>API: executa a criação
    API->>DB: grava status + resposta
    API-->>C: 201 {id: 42}
    Note over C: resposta perdida / clique duplo / retry
    C->>API: POST /deviations (Idempotency-Key: K)
    API->>DB: INSERT falha (P2002) → lê a linha existente
    API-->>C: 201 {id: 42} + Idempotent-Replayed: true
```

- A chave é escopada por usuário e expira em 24h.
- Mesma chave com corpo diferente → `422`. Chave ainda em processamento → `409` (pode repetir).
- Respostas transitórias (`5xx`, `409`, `429`) não são memorizadas — a próxima tentativa executa de novo.
- A reserva da chave é um `INSERT` na chave primária, não um "SELECT e depois INSERT": duas
  requisições simultâneas com a mesma chave nunca executam as duas (há teste com 10 em paralelo).
- **Frontend**: todo POST sai com uma chave (interceptor em `api/client.ts`). Os formulários de
  desvio, condutor e importação usam `useIdempotencyKey`: uma chave por sessão do modal, reutilizada
  em todas as tentativas, e trocada quando o servidor rejeita definitivamente (4xx).

## Concorrência, transações e prevenção de deadlocks

1. **Uma transação por operação de escrita**, via `withTransaction()` (`lib/prisma.ts`). Registro,
   efeitos colaterais (frota do veículo) e auditoria são gravados juntos: ou tudo, ou nada.
2. **Nenhuma query fora da transação enquanto ela está aberta.** Todo service que escreve recebe o
   `tx` e o repassa (`logAudit(..., tx)`, `setVehicleFrota(..., tx)`). Uma função que usasse o
   `prisma` global dentro de uma transação pediria uma segunda conexão ao pool enquanto segura a
   primeira — sob carga, com o pool esgotado, isso é um **deadlock de pool**. Há teste com 50
   criações simultâneas.
3. **Transações curtas e com timeout** (`timeout` 10s por padrão, `maxWait` 5s para obter conexão):
   nenhum lock fica preso indefinidamente. Sem chamadas de rede ou de disco dentro de transações;
   arquivos são apagados só **depois** do commit.
4. **Retry automático em deadlock/conflito de serialização.** Quando o PostgreSQL detecta um ciclo
   de locks, ele aborta uma das transações (`40P01`/`40001`, que o Prisma expõe como `P2034`).
   `withTransaction` repete a vítima com backoff exponencial + jitter (até 3 vezes). Há um teste que
   **provoca um deadlock real** (duas transações travando duas linhas em ordem inversa) e confirma
   que as duas terminam com sucesso.
5. **Ordem de locks consistente**: exclusões sempre de filho para pai (anexos → desvios → condutores).
6. **Isolamento `Serializable` onde uma regra depende de uma contagem/leitura**, em vez de locks
   manuais: "manter pelo menos um ADMIN ativo", "manter pelo menos um item ativo por categoria",
   "Atenção < Crítico" nas configurações, reset de parâmetros e importação de planilha (duas
   importações simultâneas do mesmo arquivo não duplicam: uma é abortada pelo banco, repetida, e na
   nova tentativa já enxerga as linhas da outra).
7. **Unicidade garantida pelo banco**, não por "verificar e depois inserir": e-mail de usuário,
   placa de veículo (`upsert` → `INSERT ... ON CONFLICT`), chave de idempotência. Violações viram `409`.
8. **Desligamento gracioso** (`index.ts`): em `SIGTERM`/`SIGINT` o servidor para de aceitar conexões,
   espera as requisições em andamento terminarem e só então fecha o pool.

## Segurança

Resumo dos controles — detalhes, riscos corrigidos e pendências em [`SECURITY.md`](SECURITY.md):
JWT com algoritmo fixo e checagem do usuário no banco a cada requisição · RBAC por papel no backend ·
validação zod de toda entrada · ORM com queries parametrizadas · helmet (CSP, nosniff,
X-Frame-Options, HSTS) · rate limit (login e global) · upload com lista de extensões permitidas e
proteção contra path traversal · login com tempo constante (sem enumeração de e-mails) · erros sem
stack trace · auditoria de todas as escritas.

## Testes automatizados

`backend/tests/` (vitest + supertest), executados contra um banco PostgreSQL de testes real
(`desvios_test`, criado e migrado automaticamente; o setup se recusa a rodar se o nome do banco
não terminar em `_test`, para nunca apagar o banco de desenvolvimento).

| Arquivo | Cobre |
|---|---|
| `unit/rules.test.ts` | SLA, farol, código do desvio, mapeamento da planilha, chave natural, defesas de upload |
| `integration/auth.test.ts` | Login, tokens forjados/`alg: none`/expirados, usuário desativado/rebaixado, RBAC, último ADMIN |
| `integration/security.test.ts` | SQL injection, validação de entrada, path traversal, upload de HTML, headers de segurança |
| `integration/idempotency.test.ts` | `Idempotency-Key` (inclusive 10 requisições simultâneas), DELETE/PUT idempotentes, reimportação |
| `integration/concurrency.test.ts` | Deadlock real com retry, atomicidade, 50 criações simultâneas, corridas de regras de negócio |
| `integration/e2e-flow.test.ts` | Fluxo completo: login → parâmetros → condutor → desvio → tratativa → painel → exclusão → resets |

Rodar: `cd backend && npm test` (ver [`SETUP.md`](SETUP.md)).

## Estrutura do frontend (`frontend/src`)

```
api/            Um arquivo por domínio, funções puras que chamam a API (axios)
types/          Tipos espelhando os enums/shapes do backend
context/        AuthContext (sessão/JWT) e ToastContext (notificações)
hooks/          useParametersList, useConfirm (diálogo de confirmação reutilizável)
components/
  layout/        Header, Sidebar (navbar lateral, telas lg+), NavTabs (fallback mobile), AppLayout, navItems.ts (lista compartilhada)
  ui/            Badge (status/prioridade/farol — fonte única de verdade), KpiCard, Modal, ConfirmDialog, Pagination
  charts/        Wrappers finos sobre Chart.js (MonthlyEvolutionChart, SlaTrendChart, SimpleBar, SimpleDoughnut)
  deviations/    Formulário de desvio (criar/editar), modal de visualização, importação de planilha
  drivers/       Formulário de condutor
  parameters/    Card de lista editável (contratos/tipos/ações), painel de configurações de SLA/farol, zona de risco
  users/         Gestão de usuários (lista + formulário)
pages/          Uma página por rota (Dashboard, Deviations, Drivers, DriverHistory, Parameters, Settings,
                Users, DangerZone, Login)
routes/         ProtectedRoute (autenticação) e RequireRole (rotas restritas por papel, ex: só ADMIN/GESTOR)
```

A navegação principal (Painel Gerencial, Desvios & Tratativas, Condutores, Parâmetros, Regras de
SLA/Farol, Gestão de Usuários, Zona de Risco) vive numa única lista (`navItems.ts`), consumida tanto
pelo `Sidebar` (navbar lateral, visível em telas `lg+`) quanto pelo `NavTabs` (abas horizontais,
fallback para telas menores) — os dois filtram os itens marcados `adminOnly` pelo papel do usuário
logado antes de renderizar.

**Decisão deliberada**: `types/index.ts` duplica manualmente os enums/formas que existem no
`backend/prisma/schema.prisma`. Não criamos um pacote `shared/` num monorepo com apenas 2 serviços —
o custo de manter 3 `package.json` e resolver paths/build entre eles não compensa para este tamanho
de projeto. Se o projeto crescer (ex: um app mobile consumindo a mesma API), vale revisitar essa
decisão e extrair um pacote de tipos compartilhado ou gerar um client a partir de um schema OpenAPI.

## Fluxo de dados de um desvio (exemplo)

1. Usuário abre "Novo Desvio" → `DeviationFormModal` busca listas de condutores/contratos/tipos/ações
   via React Query (`useParametersList`, `listDrivers`).
2. Ao salvar, `createDeviation()` faz `POST /api/deviations` com o header `Idempotency-Key` da
   sessão do formulário; o backend valida o payload com Zod.
3. O backend, numa única transação, grava o registro, calcula `closedAt` se o status enviado for
   `FECHADO`, atualiza a frota do veículo, registra uma entrada em `AuditLog` e retorna o desvio
   criado. Se o upload dos anexos falhar depois, o próximo "Salvar" atualiza esse mesmo desvio em
   vez de criar outro.
4. Se havia arquivos pendentes, o frontend chama `POST /api/deviations/:id/files` (multipart) para
   cada anexo, que o multer grava em `backend/uploads/<id>/`.
5. `queryClient.invalidateQueries()` força o React Query a re-buscar dashboard/listas afetadas.
