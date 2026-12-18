import fs from "fs";
import { Prisma } from "@prisma/client";
import { withTransaction } from "../lib/prisma";
import { AppError } from "../utils/AppError";
import { logAudit } from "./auditService";
import { uploadRoot } from "../middleware/upload";
import { DEFAULT_DEPARTMENTS, DEFAULT_TYPES, DEFAULT_ACTIONS } from "../constants/defaultParameters";

function clearUploadDir() {
  if (fs.existsSync(uploadRoot)) {
    fs.rmSync(uploadRoot, { recursive: true, force: true });
    fs.mkdirSync(uploadRoot, { recursive: true });
  }
}

// Ação destrutiva e irreversível: apaga TODOS os desvios (e seus anexos em disco) e TODOS os
// condutores. Usuários, parâmetros (contratos/tipos/ações) e configurações de SLA/farol não são
// afetados. Pensada para o caso de "os dados atuais são fictícios/de teste, quero começar do zero"
// — diferente do soft delete usado nas exclusões individuais (que preserva histórico/auditoria).
//
// Idempotente (rodar de novo remove 0 registros) e atômica: contagem, exclusões e auditoria numa
// única transação. A ordem de exclusão é sempre filho → pai (deviation_files em cascata, depois
// deviations, depois drivers) — mesma ordem de locks em todo o sistema, o que evita deadlock com
// escritas concorrentes. Os arquivos em disco só são apagados DEPOIS do commit: se a transação
// falhar, nenhum anexo é perdido.
export async function resetOperationalData(userId: string) {
  const result = await withTransaction(
    async (tx) => {
      const { count: deviationsRemoved } = await tx.deviation.deleteMany({});
      const { count: driversRemoved } = await tx.driver.deleteMany({});
      await logAudit(
        { action: "DELETE", entity: "SystemReset:OperationalData", userId, metadata: { deviationsRemoved, driversRemoved } },
        tx,
      );
      return { deviationsRemoved, driversRemoved };
    },
    { timeoutMs: 60_000 },
  );
  clearUploadDir();
  return result;
}

// Restaura Contratos/Tipos de Desvio/Ações para a lista padrão de fábrica, removendo quaisquer
// itens adicionados manualmente ou via importação de planilha. Só é seguro quando não há mais
// nenhum desvio no banco (eles referenciam essas tabelas) — por isso exige reset de dados antes.
// A escada de medidas (EscalationRule) também é limpa: ela referencia as ações removidas (FK
// RESTRICT — antes isso fazia o reset falhar sempre com erro 500) e não faria sentido apontando
// para ações que deixaram de existir.
//
// Serializable: a checagem "não há desvios" e as exclusões precisam enxergar o mesmo estado — sem
// isso, um desvio criado entre a checagem e o delete quebraria a FK no meio do reset.
export async function resetParametersToDefault(userId: string) {
  await withTransaction(
    async (tx) => {
      const [deviationCount, driverCount] = [await tx.deviation.count(), await tx.driver.count()];
      if (deviationCount > 0 || driverCount > 0) {
        throw new AppError(
          'Não é possível restaurar os parâmetros padrão enquanto existirem desvios ou condutores cadastrados (eles referenciam os contratos/tipos/ações atuais). Use primeiro "Limpar Dados".',
          409,
        );
      }

      await tx.escalationRule.deleteMany({});
      await tx.department.deleteMany({});
      await tx.deviationType.deleteMany({});
      await tx.actionType.deleteMany({});

      await tx.department.createMany({ data: DEFAULT_DEPARTMENTS.map((name) => ({ name })) });
      await tx.deviationType.createMany({ data: DEFAULT_TYPES.map((name) => ({ name })) });
      await tx.actionType.createMany({ data: DEFAULT_ACTIONS.map((name) => ({ name })) });

      await logAudit({ action: "DELETE", entity: "SystemReset:Parameters", userId }, tx);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeoutMs: 30_000 },
  );
}
