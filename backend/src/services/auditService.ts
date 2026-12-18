import { AuditAction, Prisma } from "@prisma/client";
import { Db, prisma } from "../lib/prisma";

// Recebe o `db` da transação quando chamado dentro de uma: assim a trilha de auditoria é gravada
// atomicamente com a alteração (ou as duas acontecem, ou nenhuma) e não usa uma segunda conexão.
export async function logAudit(
  params: {
    action: AuditAction;
    entity: string;
    entityId?: string;
    userId?: string;
    metadata?: Prisma.InputJsonValue;
  },
  db: Db = prisma,
) {
  await db.auditLog.create({
    data: {
      action: params.action,
      entity: params.entity,
      entityId: params.entityId,
      userId: params.userId,
      metadata: params.metadata,
    },
  });
}
