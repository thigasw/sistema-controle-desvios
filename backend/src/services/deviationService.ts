import { Prisma, Priority, DeviationStatus } from "@prisma/client";
import { Db, prisma, withTransaction } from "../lib/prisma";
import { AppError } from "../utils/AppError";
import { logAudit } from "./auditService";
import { getSettings } from "./settingsService";
import { getVehicleFrotaMap, maybeSetVehicleFrotaFromDeviation } from "./vehicleService";
import { addUtcMonths, calendarDayOf, localDayOf, parseCalendarDate, parseCalendarMonth } from "../utils/calendarDate";
import { deviationCode } from "./deviationCode";
import { reasonForStatusChange, syncDriverFarol } from "./farolHistoryService";


export { deviationCode };

// SLA real: comparado a data de fechamento (ou "agora", se ainda aberto) contra a data do evento.
// Substitui o campo "slaOnTime" fixo da versão legada, que nunca refletia o prazo verdadeiro.
export function computeSla(d: { occurredAt: Date; closedAt: Date | null; status: DeviationStatus }, slaDays: number) {
  // Conta dias de calendário: o dia em que foi fechado (ou hoje), no fuso do servidor, menos a data
  // do evento. Comparar instantes direto contaria um dia a mais a partir das 21h (UTC-3).
  const referenceDay = localDayOf(d.closedAt ?? new Date());
  const diffDays = Math.round((referenceDay - calendarDayOf(d.occurredAt)) / 86_400_000);
  const isClosed = d.status === "FECHADO";
  return {
    diffDays: Math.max(0, diffDays),
    onTime: isClosed ? diffDays <= slaDays : null,
    overdue: !isClosed && diffDays > slaDays,
  };
}

interface DeviationFilters {
  departmentId?: string;
  driverId?: string;
  priority?: Priority;
  status?: DeviationStatus;
  typeId?: string;
  search?: string;
  monthStart?: string; // "YYYY-MM"
  monthEnd?: string; // "YYYY-MM"
  page?: number;
  pageSize?: number;
}

function buildWhere(filters: DeviationFilters): Prisma.DeviationWhereInput {
  const where: Prisma.DeviationWhereInput = { deletedAt: null };
  if (filters.departmentId) where.departmentId = filters.departmentId;
  if (filters.driverId) where.driverId = filters.driverId;
  if (filters.priority) where.priority = filters.priority;
  if (filters.status) where.status = filters.status;
  if (filters.typeId) where.typeId = filters.typeId;
  if (filters.monthStart) where.occurredAt = { ...(where.occurredAt as object), gte: parseCalendarMonth(filters.monthStart) };
  if (filters.monthEnd) {
    const end = addUtcMonths(parseCalendarMonth(filters.monthEnd), 1);
    where.occurredAt = { ...(where.occurredAt as object), lt: end };
  }
  if (filters.search) {
    where.OR = [
      { title: { contains: filters.search, mode: "insensitive" } },
      { plate: { contains: filters.search, mode: "insensitive" } },
      { sapId: { contains: filters.search, mode: "insensitive" } },
      { driver: { name: { contains: filters.search, mode: "insensitive" } } },
    ];
  }
  return where;
}

const includeRelations = {
  driver: true,
  department: true,
  type: true,
  action: true,
  files: true,
} satisfies Prisma.DeviationInclude;

export async function listDeviations(filters: DeviationFilters) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 25));
  const where = buildWhere(filters);

  const [deviations, total, settings] = await Promise.all([
    prisma.deviation.findMany({
      where,
      include: includeRelations,
      orderBy: { occurredAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.deviation.count({ where }),
    getSettings(),
  ]);

  const frotaMap = await getVehicleFrotaMap(deviations.map((d) => d.plate));
  const data = deviations.map((d) => ({
    ...d,
    code: deviationCode(d.id, d.createdAt),
    sla: computeSla(d, settings.slaDays),
    frota: frotaMap.get(d.plate.toUpperCase()) ?? null,
  }));

  return { data, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function getDeviationById(id: number) {
  const settings = await getSettings();
  const d = await prisma.deviation.findFirst({
    where: { id, deletedAt: null },
    include: includeRelations,
  });
  if (!d) throw new AppError("Desvio não encontrado.", 404);
  const frotaMap = await getVehicleFrotaMap([d.plate]);
  return { ...d, code: deviationCode(d.id, d.createdAt), sla: computeSla(d, settings.slaDays), frota: frotaMap.get(d.plate.toUpperCase()) ?? null };
}

export interface DeviationInput {
  title: string;
  description?: string;
  plate: string;
  frota?: string; // etiqueta do veículo (não é coluna de Deviation — ver vehicleService)
  sapId?: string;
  owner: string;
  priority: Priority;
  status?: DeviationStatus;
  occurredAt: string; // ISO date
  driverId: string;
  departmentId: string;
  typeId: string;
  actionId?: string;
}

// Confere as referências antes de gravar: a FK do banco garante que o ID existe, mas não que o
// condutor não foi removido (soft delete) — sem essa checagem, um desvio novo podia ser vinculado a
// um condutor excluído e "sumir" das telas.
async function assertReferences(db: Db, data: Partial<DeviationInput>) {
  if (data.driverId) {
    const driver = await db.driver.findFirst({ where: { id: data.driverId, deletedAt: null }, select: { id: true } });
    if (!driver) throw new AppError("Condutor não encontrado.", 400);
  }
}

export async function createDeviation(data: DeviationInput, userId?: string) {
  return withTransaction(async (tx) => {
    await assertReferences(tx, data);
    const closedAt = data.status === "FECHADO" ? new Date() : null;
    const deviation = await tx.deviation.create({
      data: {
        title: data.title,
        description: data.description,
        plate: data.plate.trim().toUpperCase(),
        sapId: data.sapId || undefined,
        owner: data.owner,
        priority: data.priority,
        status: data.status ?? "ABERTO",
        occurredAt: parseCalendarDate(data.occurredAt),
        closedAt,
        driverId: data.driverId,
        departmentId: data.departmentId,
        typeId: data.typeId,
        actionId: data.actionId || undefined,
      },
      include: includeRelations,
    });
    await maybeSetVehicleFrotaFromDeviation(deviation.plate, data.frota, userId, tx);
    await logAudit({ action: "CREATE", entity: "Deviation", entityId: String(deviation.id), userId }, tx);
    await syncDriverFarol(tx, [deviation.driverId], "DESVIO_REGISTRADO", { deviationId: deviation.id, userId });
    return deviation;
  });
}

export async function updateDeviation(id: number, data: Partial<DeviationInput>, userId?: string) {
  return withTransaction(async (tx) => {
    const existing = await tx.deviation.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError("Desvio não encontrado.", 404);
    await assertReferences(tx, data);

    // closedAt só é definido na transição para FECHADO; se o status mudar para outro valor,
    // o registro de fechamento é limpo para refletir que a tratativa foi reaberta. Reenviar o
    // mesmo status FECHADO não altera closedAt (PUT idempotente).
    let closedAt = existing.closedAt;
    if (data.status === "FECHADO" && existing.status !== "FECHADO") {
      closedAt = new Date();
    } else if (data.status && data.status !== "FECHADO") {
      closedAt = null;
    }

    const deviation = await tx.deviation.update({
      where: { id },
      data: {
        title: data.title,
        description: data.description,
        plate: data.plate?.trim().toUpperCase(),
        // "undefined" = campo não enviado, não mexe; "" enviado = usuário limpou o campo de verdade,
        // grava null. Usar "|| undefined" aqui (como actionId fazia antes) apagava o "" antes de
        // chegar no Prisma, então nunca era possível limpar um ID SAP ou uma Medida já definidos.
        sapId: data.sapId === undefined ? undefined : data.sapId || null,
        owner: data.owner,
        priority: data.priority,
        status: data.status,
        occurredAt: data.occurredAt ? parseCalendarDate(data.occurredAt) : undefined,
        closedAt,
        driverId: data.driverId,
        departmentId: data.departmentId,
        typeId: data.typeId,
        actionId: data.actionId === undefined ? undefined : data.actionId || null,
      },
      include: includeRelations,
    });
    await maybeSetVehicleFrotaFromDeviation(deviation.plate, data.frota, userId, tx);
    await logAudit({ action: "UPDATE", entity: "Deviation", entityId: String(id), userId }, tx);
    // Os dois condutores, se o desvio mudou de condutor (um perde os pontos, o outro ganha).
    await syncDriverFarol(tx, [existing.driverId, deviation.driverId], reasonForStatusChange(existing.status, deviation.status), {
      deviationId: id,
      userId,
    });
    return deviation;
  });
}

// DELETE idempotente: excluir de novo um desvio já excluído responde sucesso (o estado final é o
// mesmo) sem regravar deletedAt nem duplicar a auditoria. Só um ID que nunca existiu dá 404.
// O updateMany com "deletedAt: null" no WHERE torna a transição atômica: se duas exclusões
// concorrentes chegarem juntas, só uma altera a linha (count = 1) e só ela audita.
export async function softDeleteDeviation(id: number, userId?: string) {
  await withTransaction(async (tx) => {
    const { count } = await tx.deviation.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
    if (count === 0) {
      const exists = await tx.deviation.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw new AppError("Desvio não encontrado.", 404);
      return;
    }
    await logAudit({ action: "DELETE", entity: "Deviation", entityId: String(id), userId }, tx);
    const { driverId } = await tx.deviation.findUniqueOrThrow({ where: { id }, select: { driverId: true } });
    await syncDriverFarol(tx, [driverId], "DESVIO_EXCLUIDO", { deviationId: id, userId });
  });
}
