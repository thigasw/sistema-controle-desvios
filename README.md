# Sistema de Controle de Desvios de Segurança

Sistema web para registrar, tratar e acompanhar **desvios de segurança na condução** de uma frota
(excesso de velocidade, uso de celular, fadiga…), com histórico por condutor, prazos de tratativa (SLA)
e indicadores de reincidência.

Começou como uma planilha + página HTML usada no dia a dia de um centro de controle operacional e foi
reescrito do zero como uma aplicação full-stack. **Esta é a versão de portfólio:** todos os nomes,
placas, contratos e números são fictícios (LGPD) e não há marca de nenhuma empresa.

![Painel gerencial](docs/screenshots/painel.png)

## O que o sistema faz

- **Painel gerencial** — total de desvios, % de tratativas concluídas e no prazo, reincidência e
  condutores críticos, com filtros por período, gravidade, tipo e contrato.
- **Histórico do condutor** — tudo o que aconteceu com cada motorista, um "farol" de risco
  (crítico / atenção / monitorar) e uma ação recomendada.
- **Registro de desvio** com anexos (fotos, PDFs). A gravidade e a medida sugerida são preenchidas
  automaticamente a partir do tipo de desvio.
- **Regras de escalonamento** — se o condutor repete o mesmo desvio, a medida sobe de nível
  (feedback → advertência → suspensão).
- **Importação de planilha** (.xlsx) com validação linha a linha.
- **Usuários com papéis** (Administrador, Gestor, Operador) e **trilha de auditoria**.

| Histórico do condutor | Registro de desvio |
|---|---|
| ![Histórico do condutor](docs/screenshots/historico-condutor.png) | ![Registro de desvio](docs/screenshots/registro-desvio.png) |

## Arquitetura

![Mapa de arquitetura](docs/architecture/v1.png)

Camadas bem separadas: **rotas** (validam a entrada com zod) → **serviços** (regras de negócio) →
**Prisma ORM** → **PostgreSQL**. Detalhes em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

| Camada | Tecnologia |
|---|---|
| Frontend | React 19 · TypeScript · Vite · Tailwind CSS v4 · React Query · Chart.js |
| Backend | Node.js · Express · TypeScript · Prisma ORM · zod |
| Banco | PostgreSQL 16 (Docker) |
| Segurança | JWT · bcrypt · helmet · rate limit |
| Testes | Vitest · Supertest (125 testes) |

## Pontos técnicos de que eu mais gosto

- **Sem SQL injection:** todo acesso ao banco passa pelo Prisma, com consultas parametrizadas e
  nenhum SQL montado à mão.
- **Idempotência:** se a internet cair e o usuário clicar em "Salvar" de novo, o desvio **não** é
  duplicado. O front manda um `Idempotency-Key` e o back devolve a mesma resposta da primeira vez.
- **Concorrência e deadlocks:** operações críticas rodam em transações. Quando o banco detecta um
  deadlock, a operação é repetida automaticamente com espera progressiva.
- **Segurança:** senha com hash bcrypt, login com tempo constante (não revela se o e-mail existe),
  upload só de extensões permitidas e limite de tentativas de login. Ver
  [`docs/SECURITY.md`](docs/SECURITY.md).
- **Testes automatizados** de regras, segurança, idempotência, concorrência (incluindo um deadlock real)
  e do fluxo completo, rodando contra um banco de teste isolado.

## Como rodar

Pré-requisitos: Node 20+, Docker.

```bash
# 1. Banco de dados
docker compose up -d

# 2. Backend
cd backend
cp .env.example .env
npm install
npx prisma migrate deploy
npm run seed
npm run dev            # API em http://localhost:3001

# 3. Frontend (outro terminal)
cd frontend
npm install
npm run dev            # App em http://localhost:5173
```

Login de demonstração criado pelo seed: `admin@exemplo.com` / `Demo@2026!`.
Passo a passo completo em [`docs/SETUP.md`](docs/SETUP.md).

### Testes

```bash
cd backend
npm test        # cria e usa o banco desvios_test automaticamente
npm run typecheck
```

## Como usei IA neste projeto

Desenvolvi este sistema com o **Claude Code (Anthropic)** como par de programação. A IA acelerou a
escrita de código, sugeriu padrões (idempotência, retry de transações) e revisou segurança. As decisões
de produto, as regras de negócio (que vêm do dia a dia da operação) e a validação de cada mudança no
sistema rodando ficaram comigo. Estou estudando cada conceito usado aqui para conseguir explicá-lo e
mantê-lo sem depender da ferramenta.

## Documentação

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): camadas, idempotência, concorrência e testes
- [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md): regras de negócio
- [`docs/API.md`](docs/API.md): endpoints da API
- [`docs/SECURITY.md`](docs/SECURITY.md): controles de segurança
- [`docs/SETUP.md`](docs/SETUP.md): ambiente local
- [`docs/ROADMAP.md`](docs/ROADMAP.md): próximos passos
