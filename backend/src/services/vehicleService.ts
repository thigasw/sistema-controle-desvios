import { Db, prisma, withTransaction } from "../lib/prisma";
import { logAudit } from "./auditService";

export function normalizePlate(plate: string) {
  return plate.trim().toUpperCase();
}

// Idempotente: gravar a mesma frota de novo não altera nada nem gera auditoria. Usa upsert (INSERT
// ... ON CONFLICT no PostgreSQL), então duas gravações simultâneas da mesma placa nova não colidem.
async function setVehicleFrotaTx(plateRaw: string, frota: string | null, userId: string | undefined, db: Db) {
  const plate = normalizePlate(plateRaw);
  const trimmed = frota?.trim() || null;
  const existing = await db.vehicle.findUnique({ where: { plate } });
  if (existing && existing.frota === trimmed) return trimmed;

  await db.vehicle.upsert({
    where: { plate },
    create: { plate, frota: trimmed },
    update: { frota: trimmed },
  });
  await logAudit(
    {
      action: existing ? "UPDATE" : "CREATE",
      entity: "Vehicle",
      entityId: plate,
      userId,
      metadata: { frotaAnterior: existing?.frota ?? null, frotaNova: trimmed },
    },
    db,
  );
  return trimmed;
}

export async function setVehicleFrota(plateRaw: string, frota: string | null, userId?: string, db?: Db) {
  if (db) return setVehicleFrotaTx(plateRaw, frota, userId, db);
  return withTransaction((tx) => setVehicleFrotaTx(plateRaw, frota, userId, tx));
}

// Usado ao salvar um desvio: só grava se o usuário realmente preencheu o campo Frota, pra não
// apagar uma frota já cadastrada por deixar o campo em branco numa edição que não mexe nisso.
export async function maybeSetVehicleFrotaFromDeviation(plateRaw: string, frota: string | undefined, userId: string | undefined, db: Db) {
  if (!frota || !frota.trim()) return;
  await setVehicleFrotaTx(plateRaw, frota, userId, db);
}

export async function getVehicleFrota(plateRaw: string) {
  const vehicle = await prisma.vehicle.findUnique({ where: { plate: normalizePlate(plateRaw) } });
  return vehicle?.frota ?? null;
}

export async function getVehicleFrotaMap(plates: string[]) {
  const unique = [...new Set(plates.map(normalizePlate))];
  if (unique.length === 0) return new Map<string, string | null>();
  const rows = await prisma.vehicle.findMany({ where: { plate: { in: unique } } });
  return new Map(rows.map((v) => [v.plate, v.frota]));
}
