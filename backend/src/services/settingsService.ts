import { Prisma } from "@prisma/client";
import { Db, prisma, withTransaction } from "../lib/prisma";
import { syncDriverFarol } from "./farolHistoryService";
import { AppError } from "../utils/AppError";
import { logAudit } from "./auditService";

export type SettingsUpdate = Partial<{
  slaDays: number;
  farolWeightCritica: number;
  farolWeightAlta: number;
  farolWeightMedia: number;
  farolWeightBaixa: number;
  farolCriticoThreshold: number;
  farolAtencaoThreshold: number;
  recommendationCritico: string;
  recommendationAtencao: string;
  recommendationNormal: string;
}>;

// Singleton: o caminho comum (linha já existe) é só uma leitura. Se não existir, usa upsert em vez
// de create — antes, duas requisições simultâneas no primeiro acesso tentavam criar a mesma linha
// e uma delas estourava com erro de chave duplicada.
export async function getSettings(db: Db = prisma) {
  const existing = await db.settings.findUnique({ where: { id: "default" } });
  if (existing) return existing;
  return db.settings.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} });
}

export async function updateSettings(data: SettingsUpdate, userId?: string) {
  return withTransaction(
    async (tx) => {
      const current = await getSettings(tx);
      const merged = { ...current, ...data };
      if (merged.farolAtencaoThreshold >= merged.farolCriticoThreshold) {
        throw new AppError("O limiar de Atenção deve ser menor que o limiar Crítico.", 422);
      }
      const updated = await tx.settings.update({ where: { id: "default" }, data });
      await logAudit({ action: "UPDATE", entity: "Settings", entityId: "default", userId, metadata: data as Prisma.InputJsonValue }, tx);
      // Pesos/limiares do farol mudaram → recalcula todos os condutores e registra quem mudou.
      const farolKeys = ["farolWeightCritica", "farolWeightAlta", "farolWeightMedia", "farolWeightBaixa", "farolCriticoThreshold", "farolAtencaoThreshold"] as const;
      if (farolKeys.some((k) => data[k] !== undefined && data[k] !== current[k])) {
        const drivers = await tx.driver.findMany({ where: { deletedAt: null }, select: { id: true } });
        await syncDriverFarol(tx, drivers.map((d) => d.id), "PARAMETROS", { userId });
      }
      return updated;
    },
    // Serializable: a validação acima depende de valores lidos; duas edições simultâneas de
    // limiares diferentes não podem, juntas, deixar Atenção >= Crítico.
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
