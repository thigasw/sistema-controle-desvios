import { Prisma, Priority } from "@prisma/client";
import { prisma, withTransaction } from "../lib/prisma";
import { AppError } from "../utils/AppError";
import { logAudit } from "./auditService";

// Departamentos (contratos), tipos de desvio e tipos de ação/medida são listas configuráveis com o
// mesmo formato (id, name, active). Os três delegates do Prisma têm tipos distintos, então usamos o
// de Department como "forma" comum — as operações usadas aqui são idênticas nos três.
export const CATEGORIES = ["departments", "types", "actions"] as const;
export type Category = (typeof CATEGORIES)[number];
type Delegate = Prisma.TransactionClient["department"];

function delegate(db: Prisma.TransactionClient | typeof prisma, category: Category): Delegate {
  switch (category) {
    case "departments":
      return db.department;
    case "types":
      return db.deviationType as unknown as Delegate;
    case "actions":
      return db.actionType as unknown as Delegate;
  }
}

export async function listParameters(category: Category) {
  return delegate(prisma, category).findMany({ where: { active: true }, orderBy: { name: "asc" } });
}

// Criar um item que já existe ATIVO → 409. Se existir INATIVO (foi "removido" antes), ele é
// reativado em vez de bloquear com "já existe" um item que o usuário não enxerga na lista.
export async function createParameter(category: Category, rawName: string, userId?: string) {
  const name = rawName.trim();
  return withTransaction(async (tx) => {
    const model = delegate(tx, category);
    const existing = await model.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
    if (existing?.active) throw new AppError("Este item já existe.", 409);

    const item = existing
      ? await model.update({ where: { id: existing.id }, data: { active: true } })
      : await model.create({ data: { name } });
    await logAudit({ action: existing ? "UPDATE" : "CREATE", entity: `Parameter:${category}`, entityId: item.id, userId }, tx);
    return { item, reactivated: Boolean(existing) };
  });
}

export async function setTypeDefaultPriority(id: string, defaultPriority: Priority | null, userId?: string) {
  return withTransaction(async (tx) => {
    const item = await tx.deviationType.update({ where: { id }, data: { defaultPriority } });
    await logAudit({ action: "UPDATE", entity: "Parameter:types", entityId: id, userId, metadata: { defaultPriority } }, tx);
    return item;
  });
}

// Remoção lógica (active=false) em vez de exclusão física: preserva o histórico de desvios que já
// referenciam este item. Idempotente: remover de novo um item já inativo responde sucesso.
// Serializable: a regra "manter pelo menos um item ativo" depende de uma contagem — sem isso, duas
// remoções simultâneas dos dois últimos itens passariam juntas e a categoria ficaria vazia.
export async function deactivateParameter(category: Category, id: string, userId?: string) {
  await withTransaction(
    async (tx) => {
      const model = delegate(tx, category);
      const item = await model.findUnique({ where: { id } });
      if (!item) throw new AppError("Item não encontrado.", 404);
      if (!item.active) return;

      const remainingActive = await model.count({ where: { active: true } });
      if (remainingActive <= 1) {
        throw new AppError("É necessário manter pelo menos um item ativo nesta categoria.", 400);
      }
      await model.update({ where: { id }, data: { active: false } });
      await logAudit({ action: "DELETE", entity: `Parameter:${category}`, entityId: id, userId }, tx);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
