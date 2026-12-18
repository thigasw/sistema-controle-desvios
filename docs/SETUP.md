# Guia de Setup Local

## Pré-requisitos

- Node.js 20+ (testado com v24)
- Docker Desktop (para o PostgreSQL)

## 1. Banco de dados

```bash
docker compose up -d
```

Isso sobe um container `desvios_postgres` com usuário `desvios`, senha `dev_password_troque`, banco
`desvios`.

**Atenção à porta**: o `docker-compose.yml` mapeia o Postgres do container para a porta **5433** do
seu computador (não 5432). Isso foi necessário porque esta máquina já tinha um PostgreSQL nativo do
Windows instalado e ouvindo em 5432 — se o Prisma tentasse usar 5432, ele se conectaria no Postgres
errado (foi exatamente o erro que apareceu durante o setup: `P1000: Authentication failed`, porque
a conexão caía no serviço `postgres.exe` nativo, não no Docker). Se no seu ambiente a porta 5432
estiver livre, você pode voltar o mapeamento para `5432:5432` e ajustar `DATABASE_URL` de acordo.

## 2. Backend

```bash
cd backend
cp .env.example .env
npm install
npx prisma migrate dev      # cria as tabelas
npm run seed                 # cria usuário admin + dados de exemplo
npm run dev                  # API em http://localhost:3001
```

Variáveis de ambiente (`backend/.env`):

| Variável | Descrição |
|---|---|
| `DATABASE_URL` | String de conexão do Postgres |
| `JWT_SECRET` | Segredo para assinar os tokens — **troque antes de produção** |
| `JWT_EXPIRES_IN` | Validade do token (padrão `8h`) |
| `PORT` | Porta da API (padrão `3001`) |
| `CORS_ORIGIN` | Origem permitida para CORS (URL do frontend) |
| `UPLOAD_DIR` | Pasta onde os anexos são salvos (padrão `uploads`) |

Login criado pelo seed: `admin@exemplo.com` / `Demo@2026!`.

## 3. Frontend

```bash
cd frontend
npm install
npm run dev     # App em http://localhost:5173
```

O Vite já está configurado para fazer proxy de `/api` para `http://localhost:3001` (ver
`frontend/vite.config.ts`), então não é preciso configurar CORS manualmente em desenvolvimento.

## Comandos úteis do backend

| Comando | O que faz |
|---|---|
| `npm run dev` | Sobe a API com hot-reload (`tsx watch`) |
| `npm run build` / `npm start` | Compila para `dist/` e roda a versão de produção |
| `npm run prisma:studio` | Abre o Prisma Studio (navegador visual do banco) |
| `npm run prisma:migrate` | Cria/aplica uma nova migration a partir de mudanças no `schema.prisma` |
| `npm run seed` | Repopula dados de exemplo (idempotente para parâmetros/usuário admin) |
| `npm test` | Roda toda a suíte de testes (unitários + integração) |
| `npm run test:unit` | Só os testes unitários (não precisam de banco) |
| `npm run test:watch` | Testes em modo watch |
| `npm run typecheck` | Checagem de tipos do código e dos testes |

## Testes automatizados

```bash
docker compose up -d   # o Postgres precisa estar rodando
cd backend
npm test
```

Os testes de integração usam um banco separado, **`desvios_test`**, no mesmo servidor
PostgreSQL. Ele é criado e migrado automaticamente (`prisma migrate deploy`) no início da suíte, e
**cada teste apaga e recria os dados dele**. Por segurança, o setup se recusa a rodar se o nome do
banco não terminar em `_test` — o banco de desenvolvimento (`desvios`) nunca é tocado.

Para usar outro servidor, defina `TEST_DATABASE_URL` (o nome do banco precisa terminar em `_test`).
O que cada arquivo cobre está em [`ARCHITECTURE.md`](ARCHITECTURE.md#testes-automatizados).

## Resetar tudo do zero

```bash
docker compose down -v   # remove o container E o volume de dados do Postgres
docker compose up -d
cd backend && npx prisma migrate dev && npm run seed
```
