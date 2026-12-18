import { DeviationStatus, DriverStatus, Priority } from "@prisma/client";
import { prisma, withTransaction } from "../lib/prisma";
import { AppError } from "../utils/AppError";
import { logAudit } from "./auditService";
import { getSettings } from "./settingsService";
import { deviationCode } from "./deviationCode";
import { localDayOf, parseCalendarDate } from "../utils/calendarDate";
import { computeFarolFromDeviations } from "./farolRules";

// A regra do farol mora em farolRules.ts (pura, compartilhada com o histórico de farol).
export { computeFarolFromDeviations };

export async function computeDriverFarol(driverId: string) {
  const settings = await getSettings();
  const deviations = await prisma.deviation.findMany({ where: { driverId, deletedAt: null } });
  return computeFarolFromDeviations(deviations, settings);
}

export type DriverStatusFilter = DriverStatus | "NAO_DESLIGADO";

export interface ListDriversParams {
  search?: string;
  departmentId?: string;
  status?: DriverStatusFilter;
  page?: number;
  pageSize?: number;
}

function statusWhere(status?: DriverStatusFilter) {
  if (!status) return undefined;
  return status === "NAO_DESLIGADO" ? { not: "DESLIGADO" as const } : status;
}

async function driversWithMetricsSorted(params: { search?: string; departmentId?: string; status?: DriverStatusFilter }) {
  const where = {
    deletedAt: null as null,
    departmentId: params.departmentId || undefined,
    status: statusWhere(params.status),
    ...(params.search
      ? {
          OR: [
            { name: { contains: params.search, mode: "insensitive" as const } },
            { registration: { contains: params.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [drivers, settings] = await Promise.all([
    prisma.driver.findMany({ where, include: { department: true } }),
    getSettings(),
  ]);

  // Uma única query para os desvios de todos os condutores do filtro, em vez de 1 query por condutor.
  const deviationsByDriver = await prisma.deviation.findMany({
    where: { driverId: { in: drivers.map((d) => d.id) }, deletedAt: null },
    select: { driverId: true, priority: true, status: true },
  });
  const grouped = new Map<string, { priority: Priority; status: DeviationStatus }[]>();
  deviationsByDriver.forEach((d) => {
    const list = grouped.get(d.driverId) ?? [];
    list.push({ priority: d.priority, status: d.status });
    grouped.set(d.driverId, list);
  });

  const withMetrics = drivers.map((drv) => ({
    ...drv,
    ...computeFarolFromDeviations(grouped.get(drv.id) ?? [], settings),
  }));

  // Ordenado do mais crítico para o menos crítico (paridade com o comportamento legado).
  withMetrics.sort((a, b) => b.points - a.points);
  return withMetrics;
}

export async function listDrivers(params: ListDriversParams) {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 12));

  const withMetrics = await driversWithMetricsSorted(params);
  const total = withMetrics.length;
  const start = (page - 1) * pageSize;
  const data = withMetrics.slice(start, start + pageSize);

  return { data, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

// Lista completa (sem paginação) com farol/pontos já calculados — usada para rankings onde a
// posição de um condutor específico precisa ser calculada sobre a base inteira, não só a página
// atual (ex: "#12 de 150" na tela de Histórico do Condutor).
export async function listAllDriversRanked(params: { search?: string; departmentId?: string; status?: DriverStatusFilter }) {
  return driversWithMetricsSorted(params);
}

// Lista enxuta (sem farol/paginação) para preencher dropdowns de seleção de condutor —
// evita forçar os componentes de formulário a lidar com paginação só para montar um <select>.
export async function listAllDriversLite() {
  return prisma.driver.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, registration: true, departmentId: true, status: true },
    orderBy: { name: "asc" },
  });
}

export async function getDriverById(id: string) {
  const driver = await prisma.driver.findFirst({
    where: { id, deletedAt: null },
    include: { department: true },
  });
  if (!driver) throw new AppError("Condutor não encontrado.", 404);
  const metrics = await computeDriverFarol(id);
  return { ...driver, ...metrics };
}

export async function getDriverDeviations(driverId: string) {
  const deviations = await prisma.deviation.findMany({
    where: { driverId, deletedAt: null },
    include: { type: true, action: true, department: true, files: true },
    orderBy: { occurredAt: "desc" },
  });
  // Mesmo código exibido na lista de desvios (DEV-AAAA-NNN), para o histórico do condutor bater com ela.
  return deviations.map((d) => ({ ...d, code: deviationCode(d.id, d.createdAt) }));
}

export interface DriverInput {
  name: string;
  registration: string;
  departmentId: string;
  status?: DriverStatus;
  dismissedAt?: string | null; // "AAAA-MM-DD"
}

// Desligado sempre tem data de desligamento (a informada ou hoje); qualquer outro status não tem.
// Reativar um condutor desligado limpa a data. O cadastro e os desvios nunca são apagados.
function resolveDismissedAt(status: DriverStatus, informed: string | null | undefined, current: Date | null): Date | null {
  if (status !== "DESLIGADO") return null;
  if (informed) return parseCalendarDate(informed);
  return current ?? new Date(localDayOf(new Date()));
}

export async function createDriver(data: DriverInput, userId?: string) {
  return withTransaction(async (tx) => {
    const driver = await tx.driver.create({
      data: {
        name: data.name.trim(),
        registration: data.registration.trim(),
        departmentId: data.departmentId,
        status: data.status ?? "ATIVO",
        dismissedAt: resolveDismissedAt(data.status ?? "ATIVO", data.dismissedAt, null),
      },
    });
    await logAudit({ action: "CREATE", entity: "Driver", entityId: driver.id, userId }, tx);
    return driver;
  });
}

export async function updateDriver(id: string, data: Partial<DriverInput>, userId?: string) {
  return withTransaction(async (tx) => {
    const existing = await tx.driver.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new AppError("Condutor não encontrado.", 404);

    // Campos explícitos (sem repassar o objeto inteiro) — evita mass assignment de colunas que o
    // cliente não deveria controlar (deletedAt, createdAt...), mesmo que o schema zod mude.
    const status = data.status ?? existing.status;
    const driver = await tx.driver.update({
      where: { id },
      data: {
        name: data.name?.trim(),
        registration: data.registration?.trim(),
        departmentId: data.departmentId,
        status: data.status,
        dismissedAt: resolveDismissedAt(status, data.dismissedAt, existing.dismissedAt),
      },
    });
    // Mudança de situação fica registrada na auditoria (ex: quem desligou/reativou e quando).
    const metadata = status !== existing.status ? { statusFrom: existing.status, statusTo: status } : undefined;
    await logAudit({ action: "UPDATE", entity: "Driver", entityId: id, userId, metadata }, tx);
    return driver;
  });
}

// DELETE idempotente — mesmo padrão de softDeleteDeviation.
export async function softDeleteDriver(id: string, userId?: string) {
  await withTransaction(async (tx) => {
    const { count } = await tx.driver.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
    if (count === 0) {
      const exists = await tx.driver.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw new AppError("Condutor não encontrado.", 404);
      return;
    }
    await logAudit({ action: "DELETE", entity: "Driver", entityId: id, userId }, tx);
  });
}
