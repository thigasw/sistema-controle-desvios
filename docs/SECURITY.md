# Segurança

Auditoria de segurança de ponta a ponta realizada em 17/12/2026. Este documento lista os controles
ativos, o que foi encontrado e corrigido, e o que ainda depende do ambiente de produção.

## Controles ativos

| Área | Controle | Onde |
|---|---|---|
| Autenticação | JWT HS256 com algoritmo fixo (rejeita `alg: none` e confusão de algoritmo) | `middleware/auth.ts` |
| Autenticação | A cada requisição o usuário é conferido no banco: desativado → 401 na hora; o papel usado é o **atual**, não o gravado no token | `middleware/auth.ts` |
| Autenticação | Login em tempo constante (bcrypt roda mesmo para e-mail inexistente) — não revela quais e-mails existem | `services/authService.ts` |
| Autenticação | Rate limit de login: 10 falhas / 15 min por IP | `middleware/rateLimit.ts` |
| Autenticação | `JWT_SECRET` fraco (< 32 caracteres ou o valor de exemplo) derruba a API em produção | `config/env.ts` |
| Autorização | RBAC no backend por rota (`requireRole`), nunca só escondendo botões no frontend | `routes/*` |
| Autorização | Sistema nunca fica sem ADMIN ativo (rebaixar/desativar o último → 409, à prova de corrida) | `services/authService.ts` |
| Entrada | Todo `params`/`query`/`body` validado com zod: tipos, enums, formatos, tamanhos máximos | `routes/*`, `validation/common.ts` |
| Banco | Somente Prisma ORM, queries parametrizadas — zero SQL montado com strings | todo o backend |
| Upload | Lista de **extensões permitidas** (sem HTML/SVG/JS/executáveis), 15MB por arquivo, 10 por envio | `middleware/upload.ts` |
| Upload | ID do desvio validado antes de virar nome de diretório (bloqueia path traversal); nome em disco aleatório | `middleware/upload.ts` |
| Upload | Download sempre como anexo (`Content-Disposition: attachment`) + `nosniff` | `routes/deviations.routes.ts` |
| HTTP | helmet: CSP, `X-Content-Type-Options`, `X-Frame-Options`, HSTS, `Referrer-Policy`; sem `X-Powered-By` | `app.ts` |
| HTTP | Rate limit global: 600 req/min por IP | `middleware/rateLimit.ts` |
| HTTP | CORS restrito à origem configurada em `CORS_ORIGIN` | `app.ts` |
| Erros | Respostas nunca contêm stack trace, SQL ou detalhes internos (só no log do servidor) | `middleware/errorHandler.ts` |
| Auditoria | Toda escrita (desvios, condutores, anexos, parâmetros, usuários, configurações, resets) gera `AuditLog` na mesma transação; senhas nunca vão para a auditoria | `services/*` |
| XSS | React escapa todo texto renderizado (sem `dangerouslySetInnerHTML`) | `frontend/` |

## Problemas encontrados e corrigidos nesta auditoria

| Severidade | Problema | Correção |
|---|---|---|
| Alta | **Path traversal no upload**: o `:id` da URL virava nome de diretório sem validação (`/deviations/..%2F..%2Fx/files` criava pastas fora de `uploads/`) | ID validado como inteiro antes do multer; caminho final verificado |
| Alta | **OPERADOR podia apagar toda a base** pela importação em modo `replace` | Modo `replace` restrito a ADMIN/GESTOR (backend + opção escondida no frontend) |
| Alta | **Token continuava válido após desativar/rebaixar o usuário** (até 8h) | Usuário conferido no banco a cada requisição |
| Média | Upload aceitava qualquer tipo de arquivo (ex: `.html` com script) | Lista de extensões permitidas → 415 |
| Média | Enumeração de usuários pelo tempo de resposta do login | Comparação bcrypt com hash fictício |
| Média | Possível remover/rebaixar o último ADMIN (sistema ficaria sem administrador) | Bloqueado com isolamento Serializable |
| Média | Sem headers de segurança HTTP | helmet |
| Baixa | Entradas inválidas (`?priority=X`, `/deviations/abc`, query duplicada, categoria `constructor`) davam 500 | Validação zod → 422; erros Prisma mapeados para 400/404/409 |
| Baixa | Desvio podia ser vinculado a um condutor excluído | Checagem na criação/edição |
| Baixa | Upload para desvio inexistente gravava arquivos órfãos em disco antes do 404 | Existência checada antes do multer; arquivos removidos se o banco falhar |
| Baixa | Senha mínima de 6 caracteres | 8 caracteres (frontend e backend) |
| Baixa | Exclusão de anexo e alterações de usuários/configurações sem auditoria | Auditadas |

## Pendências que dependem da produção

- **Trocar a senha do admin do seed** (`admin@exemplo.com` / `Demo@2026!`) e gerar um `JWT_SECRET`
  forte (`openssl rand -hex 32`).
- **HTTPS obrigatório** no proxy reverso (o token trafega no header `Authorization`). Atrás de proxy,
  definir `TRUST_PROXY=1` para o rate limit enxergar o IP real.
- **Token em `localStorage`**: é a escolha atual por simplicidade; uma falha de XSS permitiria
  roubá-lo. A mitigação é o React escapar tudo + CSP. Para endurecer: cookie `HttpOnly` +
  `SameSite=Strict` (exige proteção CSRF) — ver `ROADMAP.md`.
- **Revogação imediata de sessões**: desativar o usuário já derruba o acesso; não há "logout de todas
  as sessões" sem desativar.
- **Antivírus nos anexos** (ex: ClamAV) se os arquivos forem baixados por muitas pessoas.
- **Backup do PostgreSQL e da pasta `uploads/`**.
- Rodar `npm audit` periodicamente (hoje: 0 vulnerabilidades no backend).
