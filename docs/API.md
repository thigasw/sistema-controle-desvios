# Referência da API

Base URL local: `http://localhost:3001/api`. Todas as rotas (exceto `/auth/login`) exigem o header:

```
Authorization: Bearer <token>
```

## Autenticação

| Método | Rota | Descrição | Permissão |
|---|---|---|---|
| POST | `/auth/login` | `{ email, password }` → `{ token, user }` | pública |
| GET | `/auth/me` | Retorna o payload do usuário autenticado | qualquer usuário logado |
| PUT | `/auth/me/password` | Autoatendimento: `{ currentPassword, newPassword }` — troca a própria senha, exige confirmar a atual | qualquer usuário logado |
| GET | `/auth/users` | Lista todos os usuários (`id, name, email, role, active, createdAt`) | `ADMIN` |
| POST | `/auth/users` | Cria novo usuário `{ name, email, password, role }` | `ADMIN` |
| PUT | `/auth/users/:id` | Atualiza `{ name?, role?, active?, password? }` (campos parciais) | `ADMIN` |
| DELETE | `/auth/users/:id` | Remove o acesso (soft delete: `active=false`, não apaga o registro — preserva o histórico em `AuditLog`). Não é possível remover o próprio usuário logado. | `ADMIN` |

## Condutores

Todas as listagens abaixo aceitam os parâmetros de filtro `search` (nome/matrícula), `departmentId`
e `status` (um status do condutor, ou `NAO_DESLIGADO` para todos que ainda estão na empresa).

| Método | Rota | Descrição |
|---|---|---|
| GET | `/drivers?page=&pageSize=` | Lista paginada com farol/pontuação calculados, ordenados por criticidade (ver [Paginação](#paginação)) |
| GET | `/drivers?all=true` | Lista **completa, sem paginação e sem farol** (`id, name, registration, departmentId`) — uso interno para popular `<select>` de condutor em formulários |
| GET | `/drivers?ranking=true` | Lista **completa, sem paginação, com farol/pontos** — uso interno para calcular a posição de um condutor específico no ranking geral (ex: "#12 de 150") |
| GET | `/drivers/:id` | Detalhe de um condutor |
| GET | `/drivers/:id/deviations` | Todos os desvios do condutor |
| GET | `/drivers/:id/farol-history` | Evolução de farol/pontos do condutor, em ordem cronológica |
| POST | `/drivers` | Cria condutor `{ name, registration, departmentId, status?, dismissedAt? }`. `status: "DESLIGADO"` mantém cadastro e desvios; `dismissedAt` (AAAA-MM-DD) é a data do desligamento (padrão: hoje) |
| PUT | `/drivers/:id` | Atualiza condutor (campos parciais) |
| DELETE | `/drivers/:id` | Remove (soft delete) |

## Desvios

| Método | Rota | Descrição |
|---|---|---|
| GET | `/deviations?search=&departmentId=&driverId=&priority=&status=&typeId=&monthStart=&monthEnd=&page=&pageSize=` | Lista paginada com filtros (ver [Paginação](#paginação)) |
| GET | `/deviations/:id` | Detalhe (inclui `sla` calculado e `code` legível) |
| POST | `/deviations` | Cria um desvio |
| PUT | `/deviations/:id` | Atualiza (campos parciais) |
| DELETE | `/deviations/:id` | Remove (soft delete) |
| POST | `/deviations/:id/files` | Upload de anexos (`multipart/form-data`, campo `files`, até 10 arquivos/15MB cada) |
| GET | `/deviations/:id/files/:fileId/download` | Baixa o arquivo (autenticado) |
| DELETE | `/deviations/:id/files/:fileId` | Remove um anexo |
| POST | `/deviations/import` | Importa linhas de planilha já parseadas: `{ rows: [...], mode: "append" \| "replace" }` |

### Corpo de `POST /deviations` / `PUT /deviations/:id`

```json
{
  "title": "Excesso de velocidade",
  "description": "opcional",
  "plate": "RQM-4E12",
  "owner": "Equipe SSO",
  "priority": "ALTA",
  "status": "ABERTO",
  "occurredAt": "2026-11-14",
  "driverId": "cuid...",
  "departmentId": "cuid...",
  "typeId": "cuid...",
  "actionId": "cuid... (opcional)"
}
```

`priority` ∈ `BAIXA | MEDIA | ALTA | CRITICA`. `status` ∈ `ABERTO | EM_TRATATIVA | FECHADO`.

## Parâmetros (contratos, tipos de desvio, ações)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/parameters/:category` | `category` ∈ `departments \| types \| actions` |
| POST | `/parameters/:category` | `{ name }` |
| DELETE | `/parameters/:category/:id` | Remoção lógica (`active=false`); exige manter ao menos 1 item ativo | `ADMIN`/`GESTOR` |

## Dashboard

| Método | Rota | Descrição |
|---|---|---|
| GET | `/dashboard?departmentId=&priority=&typeId=&monthStart=&monthEnd=` | KPIs, séries mensais, top condutores/veículos, distribuições por status/departamento/prioridade/tipo, atividade recente |

## Histórico de farol

Qualquer usuário logado. Filtros comuns: `search`, `departmentId`, `dateStart`, `dateEnd` (AAAA-MM-DD, dias de Brasília).

| Método | Rota | Descrição |
|---|---|---|
| GET | `/farol-history/recurrence` | Resumo do período + ranking por condutor: entradas em Crítico/Atenção, recuperações, pico de pontos, farol atual |
| GET | `/farol-history/events?toFarol=&reason=&driverId=&page=&pageSize=` | Linha do tempo paginada (mais recente primeiro), com o código do desvio que provocou cada mudança |

## Configurações (Settings)

| Método | Rota | Descrição | Permissão |
|---|---|---|---|
| GET | `/settings` | Prazo de SLA, pesos/limiares do farol e os textos de "ação recomendada" por farol (`recommendationCritico`, `recommendationAtencao`, `recommendationNormal`) | qualquer usuário logado |
| PUT | `/settings` | Atualiza esses valores | `ADMIN`/`GESTOR` |

## Administração (ações destrutivas)

| Método | Rota | Descrição | Permissão |
|---|---|---|---|
| POST | `/admin/reset-data` | Apaga **permanentemente** todos os desvios, condutores e anexos (em disco também). Contratos/tipos/ações/usuários/settings não são afetados. Retorna `{ deviationsRemoved, driversRemoved }`. | `ADMIN` |
| POST | `/admin/reset-parameters` | Apaga todos os Contratos/Tipos/Ações e recria a lista padrão de fábrica. Retorna `409` se ainda existir qualquer desvio ou condutor cadastrado (rode `reset-data` antes). | `ADMIN` |

## Paginação

As rotas de listagem paginadas (`GET /deviations`, `GET /drivers`) aceitam `page` (padrão `1`) e
`pageSize` (padrão 25 para desvios, 12 para condutores; máximo 100) e respondem no formato:

```json
{ "data": [...], "total": 480, "page": 1, "pageSize": 25, "totalPages": 20 }
```

## Erros

Respostas de erro seguem o formato:

```json
{ "error": "Mensagem legível em português", "details": { ... opcional ... } }
```

- `400` — JSON malformado, referência inexistente (ex: `departmentId` que não existe), `Idempotency-Key` com formato inválido.
- `401` — não autenticado / token inválido ou expirado / usuário desativado.
- `403` — autenticado, mas sem permissão (role) para a ação.
- `404` — recurso não encontrado.
- `409` — conflito (ex: parâmetro já existe, e-mail já cadastrado, último ADMIN, requisição idêntica ainda em processamento, conflito de concorrência que persistiu após os retries). Pode repetir.
- `413` — arquivo ou corpo grande demais. `415` — tipo de anexo não permitido.
- `422` — params, query ou corpo não passaram na validação (Zod), ou `Idempotency-Key` reutilizada com outro corpo.
- `429` — rate limit (login: 10 falhas/15 min; API: 600 req/min por IP).

## Idempotência

| Método | Comportamento |
|---|---|
| `GET`, `PUT` | Idempotentes. Repetir um `PUT` com o mesmo corpo leva ao mesmo estado (fechar um desvio já fechado não altera `closedAt`). |
| `DELETE` | Idempotente: repetir a exclusão de um registro já excluído responde `204`. Só IDs que nunca existiram dão `404`. |
| `POST` | Envie o header `Idempotency-Key: <uuid>` (8-128 caracteres `A-Z a-z 0-9 - _`) e **reutilize a mesma chave em todas as tentativas da mesma ação**. A 1ª requisição executa; as repetições (por 24h) recebem a resposta original com o header `Idempotent-Replayed: true`, sem criar nada de novo. Mesma chave + corpo diferente → `422`. Sem o header, cada POST executa normalmente. |

`POST /deviations/import` também deduplica por chave natural (condutor + placa + tipo + data):
reimportar o mesmo arquivo não duplica registros. A importação é atômica (tudo ou nada) e o modo
`replace` exige `ADMIN` ou `GESTOR`.
