import { Priority } from "@prisma/client";
import { prisma, withTransaction } from "../lib/prisma";
import { AppError } from "../utils/AppError";
import { logAudit } from "./auditService";

export async function listEscalationRules() {
  return prisma.escalationRule.findMany({
    orderBy: [{ priority: "asc" }, { ordinal: "asc" }],
    include: { action: true },
  });
}

// Substitui a escada inteira a cada salvamento (apaga tudo e recria) numa única transação — PUT
// idempotente: enviar a mesma lista duas vezes resulta no mesmo estado. Duplicatas de
// (gravidade, ordem) na própria lista são rejeitadas antes de tocar no banco.
export async function replaceEscalationRules(rules: { priority: Priority; ordinal: number; actionId: string }[], userId?: string) {
  const seen = new Set<string>();
  for (const r of rules) {
    const k = `${r.priority}:${r.ordinal}`;
    if (seen.has(k)) throw new AppError(`Regra duplicada para ${r.priority}, ${r.ordinal}ª ocorrência.`, 422);
    seen.add(k);
  }

  await withTransaction(async (tx) => {
    const actionIds = [...new Set(rules.map((r) => r.actionId))];
    const found = await tx.actionType.count({ where: { id: { in: actionIds } } });
    if (found !== actionIds.length) throw new AppError("Uma das medidas selecionadas não existe.", 422);

    await tx.escalationRule.deleteMany({});
    if (rules.length) await tx.escalationRule.createMany({ data: rules });
    await logAudit({ action: "UPDATE", entity: "EscalationRule", userId, metadata: { count: rules.length } }, tx);
  });
  return listEscalationRules();
}

// Classifica automaticamente um desvio ao selecionar Condutor + Tipo de Desvio: a Gravidade vem da
// gravidade padrão do tipo (DeviationType.defaultPriority); a Medida vem da posição na escada de
// escalonamento daquela gravidade, contando quantos desvios dessa mesma gravidade o condutor já tem
// (sem contar o próprio desvio em edição, se houver). Se a ordinal calculada passar do último degrau
// configurado, usa o último (a escada "trava" na medida mais severa em vez de voltar a não sugerir nada).
export async function suggestClassification(driverId: string, typeId: string, excludeDeviationId?: number) {
  const type = await prisma.deviationType.findUnique({ where: { id: typeId } });
  if (!type?.defaultPriority) return null;

  const priority = type.defaultPriority;
  const count = await prisma.deviation.count({
    where: {
      driverId,
      priority,
      deletedAt: null,
      ...(excludeDeviationId ? { id: { not: excludeDeviationId } } : {}),
    },
  });
  const ordinal = count + 1;

  const rules = await prisma.escalationRule.findMany({
    where: { priority },
    orderBy: { ordinal: "asc" },
    include: { action: true },
  });
  if (rules.length === 0) return { priority, ordinal, actionId: null, actionName: null };

  const rule = rules.find((r) => r.ordinal === ordinal) ?? rules[rules.length - 1];
  return { priority, ordinal, actionId: rule.actionId, actionName: rule.action.name };
}
