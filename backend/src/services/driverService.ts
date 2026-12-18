import { DriverStatus, Priority } from "@prisma/client";
import { prisma, withTransaction } from "../lib/prisma";
import { AppError } from "../utils/AppError";
import { logAudit } from "./auditService";
import { getSettings } from "./settingsService";
import { deviationCode } from "./deviationService";

type Farol = "Crítico" | "Atenção" | "Normal";
type FarolSettings = Awaited<ReturnType<typeof getSettings>>;

// Pura: calcula pontos/farol a partir de uma lista de desvios já carregada em memória.
// Extraída para não repetir uma query por condutor (ver listDrivers/dashboardService, que
// antes chamavam isso em loop — um N+1 real com centenas de condutores).
export function computeFarolFromDeviations(deviations: { priority: Priority }[], settings: FarolSettings) {
  const weights: Record<Priority, number> = {
    CRITICA: settings.farolWeightCritica,
    ALTA: settings.farolWeightAlta,
    MEDIA: settings.farolWeightMedia,
    BAIXA: settings.farolWeightBaixa,
  };

  const points = deviations.reduce((acc, d) => acc + (weights[d.priority] ?? 0), 0);
  const criticalCount = deviations.filter((d) => d.priority === "CRITICA" || d.priority === "ALTA").length;
  const total = deviations.length;

  let farol: Farol = "Normal";
  if (points >= settings.farolCriticoThreshold || criticalCount >= 2 || total >= 4) {
    farol = "Crítico";
  } else if (points >= settings.farolAtencaoThreshold || total >= 2) {
    farol = "Atenção";
  }

  return { points, farol, total, criticalCount };
}

export async function computeDriverFarol(driverId: string) {
  const settings = await getSettings();
  const deviations = await prisma.deviation.findMany({ where: { driverId, deletedAt: null } });
  return computeFarolFromDeviations(deviations, settings);
}

export interface ListDriversParams {
  search?: string;
  departmentId?: string;
  page?: number;
  pageSize?: number;
}

async function driversWithMetricsSorted(params: { search?: string; departmentId?: string }) {
  const where = {
    deletedAt: null as null,
    departmentId: params.departmentId || undefined,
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
    select: { driverId: true, priority: true },
  });
  const grouped = new Map<string, { priority: Priority }[]>();
  deviationsByDriver.forEach((d) => {
    const list = grouped.get(d.driverId) ?? [];
    list.push({ priority: d.priority });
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
export async function listAllDriversRanked(params: { search?: string; departmentId?: string }) {
  return driversWithMetricsSorted(params);
}

// Lista enxuta (sem farol/paginação) para preencher dropdowns de seleção de condutor —
// evita forçar os componentes de formulário a lidar com paginação só para montar um <select>.
export async function listAllDriversLite() {
  return prisma.driver.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, registration: true, departmentId: true },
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
}

export async function createDriver(data: DriverInput, userId?: string) {
  return withTransaction(async (tx) => {
    const driver = await tx.driver.create({
      data: {
        name: data.name.trim(),
        registration: data.registration.trim(),
        departmentId: data.departmentId,
        status: data.status ?? "ATIVO",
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
    const driver = await tx.driver.update({
      where: { id },
      data: {
        name: data.name?.trim(),
        registration: data.registration?.trim(),
        departmentId: data.departmentId,
        status: data.status,
      },
    });
    await logAudit({ action: "UPDATE", entity: "Driver", entityId: id, userId }, tx);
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
