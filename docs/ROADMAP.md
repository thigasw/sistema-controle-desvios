# Roadmap — o que estruturar a seguir

Este documento lista o que a v2 **ainda não cobre** e que vale decidirmos juntos, em ordem sugerida
de prioridade.

## Concluído desde a primeira versão da v2

- [x] **Paginação** em `/deviations` e `/drivers` (server-side), com tela de paginação no frontend —
      necessário assim que a base passou de algumas dezenas para centenas de desvios e condutores reais.
- [x] **Gestão de usuários pelo ADMIN** ("superadmin"): item próprio "Gestão de Usuários" na navbar
      lateral para criar, editar papel/senha e remover (desativar) acesso de usuários.
- [x] **Reset de dados** para descartar a base fictícia/de teste: item "Zona de Risco" na navbar
      lateral → "Limpar Dados / Iniciar do Zero" (apaga desvios/condutores/anexos) e "Restaurar
      Parâmetros Padrão" (reseta contratos/tipos/ações para a lista de fábrica).
- [x] **Permissões de UI alinhadas com o backend**: quem não é `ADMIN`/`GESTOR` não vê mais os
      botões de remover parâmetro nem o formulário de Regras de SLA/Farol (antes aparecia e só
      falhava com 403 ao tentar salvar); "Gestão de Usuários" e "Zona de Risco" só aparecem na
      navbar para `ADMIN`.
- [x] **Navegação principal como sidebar**: as 4 abas originais (Painel Gerencial, Desvios &
      Tratativas, Condutores, Parâmetros) + Regras de SLA/Farol, Gestão de Usuários e Zona de Risco
      viraram itens de uma navbar lateral fixa (em telas `lg+`; menores mantêm abas horizontais),
      em vez de ficarem agrupados dentro da aba Parâmetros.
- [x] **Auditoria de ponta a ponta (2026-11)**: revisão completa do sistema em uso real, que gerou
      as correções abaixo:
  - Rate limiting em `/auth/login` (10 tentativas/15min por IP) contra brute-force — ver
    `backend/src/middleware/rateLimit.ts`.
  - `JWT_SECRET` de desenvolvimento trocado do placeholder original para um valor aleatório — ainda
    assim, gerar um novo antes de qualquer deploy em produção (ver item abaixo).
  - KPI "Condutores Críticos" do painel agora respeita o filtro de Contrato/Operação (antes contava
    condutores de todos os contratos mesmo com um contrato específico selecionado).
  - Gestão de Usuários ganhou layout de cards em telas pequenas (a tabela escondia Papel/Status/Ações
    fora da área visível sem nenhuma pista disso).
  - Upload de anexo em desvio já existente agora atualiza a lista na hora (antes só aparecia após
    recarregar a página, embora o arquivo já estivesse salvo no backend).
  - Importação de planilha ganhou uma etapa de **mapeamento manual de colunas**: a detecção
    automática (por nome de coluna) falhava silenciosamente em planilhas reais com nomenclatura
    diferente da esperada — isso explicava por que 94% dos desvios e 99% dos condutores importados
    ficaram sem placa/matrícula na base real. Ver `docs/BUSINESS_RULES.md` seção 2.5.
- [x] **Frota do veículo, filtro de Tipo e gráficos com valores visíveis (2026-11)**:
  - Gráficos do Dashboard mostram os valores diretamente (contagens/porcentagens), sem precisar
    passar o mouse em cima (`chartjs-plugin-datalabels`).
  - Nova entidade `Vehicle` (placa → frota): Ranking de Veículos mostra placa + frota com atalho de
    edição, e o cadastro de desvio ganhou campo Frota com auto-preenchimento. Ver
    `docs/BUSINESS_RULES.md` seção 2.9.
  - Filtro de Tipo de Desvio adicionado em Registro e Tratativa de Desvios (já existia no Dashboard,
    faltava nessa tela).
  - ID SAP: campo opcional no cadastro de desvio, exibido na lista/visualização e incluído na busca.
- [x] **Segunda auditoria de ponta a ponta (2026-11)**:
  - Corrige bug real: limpar Medida/Tratativa ou ID SAP ao editar um desvio não persistia (o backend
    descartava o "" antes de montar o update do Prisma) — confirmado com teste automatizado antes e
    depois da correção. Ver `docs/BUSINESS_RULES.md` seção 2.5 (importação) e `deviationService.ts`.
  - Corrige placa não normalizada com `trim()` ao salvar (só maiúsculas) — ver seção 2.9.
  - Mudanças de frota do veículo passam a gerar `AuditLog`.
  - `zod` atualizado de v3 para v4.6.7, corrigindo vulnerabilidade de alta severidade
    (GHSA-mrhx-c7xc-m3w5). Sem mudança de código necessária — uso da lib era só API básica.
- [x] **Classificação automática de Gravidade e sugestão de Medida (2026-11)**: cada Tipo de Desvio
      pode ter uma Gravidade padrão (Parâmetros → Tipos de Desvio); selecionar Condutor + Tipo no
      cadastro de desvio pré-preenche a Gravidade e sugere a Medida/Tratativa com base numa escada de
      escalonamento por gravidade (1ª, 2ª, 3ª... ocorrência no histórico do condutor), editável por
      ADMIN/GESTOR em Regras de SLA/Farol. Ver `docs/BUSINESS_RULES.md` seção 2.4.

## Curto prazo (antes de um primeiro uso real pelo CCO)

- [ ] **Trocar `JWT_SECRET` e a senha do usuário `admin@exemplo.com`** para um deploy em produção —
      o `JWT_SECRET` atual já não é mais o placeholder original (foi trocado por um valor aleatório
      em 2026-11), mas ainda é um valor de desenvolvimento local; gerar outro no momento do deploy.
- [x] **Testes automatizados** (2026-12): 125 testes com vitest + supertest em `backend/tests/` —
      regras de negócio, autenticação/RBAC, SQL injection, idempotência, deadlock e concorrência, e um
      fluxo de ponta a ponta. Próximo passo: testes de componentes no frontend e rodar a suíte em CI.
- [ ] **Fluxo de recuperação de senha ("esqueci minha senha").** Já existe autoatendimento para quem
      *sabe* a senha atual e só quer trocá-la (menu de conta no header → "Alterar Senha"). Falta o
      caso de esquecimento de verdade (sem saber a senha atual) — hoje só um `ADMIN` consegue ajudar,
      resetando a senha de outro usuário pela tela de Gestão de Usuários.

## Médio prazo

- [ ] **Deploy em produção.** Decidir onde hospedar: backend + Postgres (Railway, Render, Fly.io,
      uma VM própria) e o frontend (Vercel, Netlify, ou servido como estático pelo próprio backend).
      Isso também define como `uploads/` vai persistir (disco local não sobrevive a redeploys em
      a maioria dos PaaS — nesse caso, migrar para armazenamento de objetos, ex. S3/R2/Backblaze).
- [ ] **CI/CD.** Pipeline no GitHub Actions: lint + type-check + build em todo PR; deploy automático
      ao mergear na branch principal.
- [ ] **Permissões mais granulares.** Hoje os papéis são globais (`ADMIN`/`GESTOR`/`OPERADOR`). Se
      fizer sentido, evoluir para permissão por contrato/departamento (ex: um gestor só vê/edita
      desvios do seu próprio contrato).
- [ ] **Notificações de SLA vencido.** Hoje o alerta só aparece quando alguém abre o dashboard.
      Poderia virar um e-mail/Slack diário para os responsáveis por tratativas em atraso.
- [ ] **Otimização de bundle do frontend.** O build atual gera um chunk único de ~1.1MB — vale
      dividir rotas com `React.lazy()`/code-splitting conforme o app crescer.

## Longo prazo / nice-to-have

- [ ] Auditoria mais rica: tela dedicada para visualizar o histórico de `AuditLog` por registro.
- [ ] Exportação de relatórios (PDF/Excel) do dashboard filtrado.
- [ ] Versão mobile nativa ou PWA para registro de desvios em campo.
- [ ] Internacionalização (caso a empresa precise do sistema em outro idioma/país).
- [ ] Testes de carga, já que hoje o PostgreSQL roda num único container sem réplica.

## Decisões já tomadas (para não revisitar sem motivo)

- Banco: **PostgreSQL** via Docker Compose.
- Repositório: **público**, como projeto de portfólio (versão sem dados reais nem marca de empresa).
- Autenticação: **JWT simples** (sem refresh token ainda) desde a primeira versão da v2.
- Gravidade/Status são **enums fixos no backend**, não mais editáveis como "Parâmetros" — ver
  `docs/BUSINESS_RULES.md` seção 2.3.
