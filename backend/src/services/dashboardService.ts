import { DeviationStatus, Priority } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { getSettings } from "./settingsService";
import { computeSla } from "./deviationService";
import { deviationCode } from "./deviationCode";
import { computeFarolFromDeviations } from "./farolRules";
import { getVehicleFrotaMap } from "./vehicleService";
import { addUtcDays, calendarMonthKey, parseCalendarDate } from "../utils/calendarDate";

interface DashboardFilters {
  departmentId?: string;
  priority?: Priority;
  typeId?: string;
  dateStart?: string; // "YYYY-MM-DD"
  dateEnd?: string; // "YYYY-MM-DD", inclusivo
}

const monthKey = calendarMonthKey;

export async function getDashboard(filters: DashboardFilters) {
  const settings = await getSettings();

  const where = {
    deletedAt: null as null,
    departmentId: filters.departmentId || undefined,
    priority: filters.priority || undefined,
    typeId: filters.typeId || undefined,
    ...(filters.dateStart || filters.dateEnd
      ? {
          occurredAt: {
            ...(filters.dateStart ? { gte: parseCalendarDate(filters.dateStart) } : {}),
            // "lt" o dia seguinte ao final, para a data final escolhida ser inclusiva.
            ...(filters.dateEnd
              ? {
                  lt: addUtcDays(parseCalendarDate(filters.dateEnd), 1),
                }
              : {}),
          },
        }
      : {}),
  };

  const [filteredDevs, totalCount] = await Promise.all([
    prisma.deviation.findMany({
      where,
      include: { driver: true, department: true, type: true, action: true },
      orderBy: { occurredAt: "desc" },
    }),
    prisma.deviation.count({ where: { deletedAt: null } }),
  ]);

  const total = filteredDevs.length;
  const aberto = filteredDevs.filter((d) => d.status === "ABERTO").length;
  const tratativa = filteredDevs.filter((d) => d.status === "EM_TRATATIVA").length;
  const fechado = filteredDevs.filter((d) => d.status === "FECHADO").length;
  const pendentes = aberto + tratativa;

  const distinctMonths = new Set(filteredDevs.map((d) => monthKey(d.occurredAt)));
  const avgPerMonth = total / Math.max(1, distinctMonths.size);

  const driverCounts: Record<string, number> = {};
  filteredDevs.forEach((d) => {
    driverCounts[d.driverId] = (driverCounts[d.driverId] ?? 0) + 1;
  });
  const driversWithDev = Object.keys(driverCounts).length;
  const recidivistDrivers = Object.values(driverCounts).filter((c) => c > 1).length;
  const repeatedOccurrences = Object.values(driverCounts).reduce((acc, c) => acc + (c > 1 ? c - 1 : 0), 0);
  const reincPct = total > 0 ? (repeatedOccurrences / total) * 100 : 0;
  const conclusaoPct = total > 0 ? (fechado / total) * 100 : 0;

  const onTimeCount = filteredDevs.filter((d) => {
    const sla = computeSla(d, settings.slaDays);
    return d.status === "FECHADO" && sla.onTime;
  }).length;
  const slaPct = total > 0 ? (onTimeCount / total) * 100 : 0;

  const overdue = filteredDevs.filter((d) => computeSla(d, settings.slaDays).overdue);

  // Farol de condutores: a pontuação de cada condutor sempre soma TODO o histórico dele (por isso
  // allDeviationsLite não aplica o filtro de contrato) — mas quais condutores entram na contagem
  // respeita o filtro de Contrato/Operação quando selecionado (faz sentido "ver só os críticos
  // deste contrato"; gravidade/data não entram aqui porque mudariam o que o farol representa).
  // Uma única query para todos os desvios (agrupados por condutor em memória) em vez de 1 query por
  // condutor — com centenas de condutores isso era um N+1 real.
  const [allDriverRows, allDeviationsLite] = await Promise.all([
    prisma.driver.findMany({
      where: { deletedAt: null, departmentId: filters.departmentId || undefined },
      select: { id: true },
    }),
    prisma.deviation.findMany({ where: { deletedAt: null }, select: { driverId: true, priority: true, status: true } }),
  ]);
  const deviationsByDriver = new Map<string, { priority: Priority; status: DeviationStatus }[]>();
  allDeviationsLite.forEach((d) => {
    const list = deviationsByDriver.get(d.driverId) ?? [];
    list.push({ priority: d.priority, status: d.status });
    deviationsByDriver.set(d.driverId, list);
  });

  const farolCounts = { Crítico: 0, Atenção: 0, Normal: 0 };
  allDriverRows.forEach(({ id }) => {
    const { farol } = computeFarolFromDeviations(deviationsByDriver.get(id) ?? [], settings);
    farolCounts[farol] += 1;
  });

  // Séries mensais (últimos 6 meses com dados + mês atual, no mínimo)
  const now = new Date();
  const monthSet = new Set<string>();
  for (let i = 5; i >= 0; i--) {
    // Mês corrente no fuso do servidor; a chave é montada direto, sem passar por Date em UTC.
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  filteredDevs.forEach((d) => monthSet.add(monthKey(d.occurredAt)));
  const sortedMonths = [...monthSet].sort();

  const monthlySeries = sortedMonths.map((ym) => {
    const mDevs = filteredDevs.filter((d) => monthKey(d.occurredAt) === ym);
    const count = mDevs.length;
    const mDriverCounts: Record<string, number> = {};
    mDevs.forEach((d) => (mDriverCounts[d.driverId] = (mDriverCounts[d.driverId] ?? 0) + 1));
    const repeated = Object.values(mDriverCounts).reduce((acc, c) => acc + (c > 1 ? c - 1 : 0), 0);
    const closed = mDevs.filter((d) => d.status === "FECHADO").length;
    const onTime = mDevs.filter((d) => d.status === "FECHADO" && computeSla(d, settings.slaDays).onTime).length;
    return {
      month: ym,
      count,
      reincPct: count ? Math.round((repeated / count) * 100) : 0,
      closedPct: count ? Math.round((closed / count) * 100) : 100,
      slaPct: count ? Math.round((onTime / count) * 100) : 100,
    };
  });

  const topDriversMap = new Map<string, { driver: typeof filteredDevs[number]["driver"]; total: number }>();
  filteredDevs.forEach((d) => {
    const entry = topDriversMap.get(d.driverId) ?? { driver: d.driver, total: 0 };
    entry.total += 1;
    topDriversMap.set(d.driverId, entry);
  });
  const topDriversRaw = [...topDriversMap.values()].sort((a, b) => b.total - a.total).slice(0, 10);
  const topDrivers = topDriversRaw.map((entry) => {
    const farolData = computeFarolFromDeviations(deviationsByDriver.get(entry.driver.id) ?? [], settings);
    return {
      id: entry.driver.id,
      name: entry.driver.name,
      registration: entry.driver.registration,
      // Desligados continuam no ranking (o histórico conta), mas a tela os marca como tal.
      status: entry.driver.status,
      dismissedAt: entry.driver.dismissedAt,
      total: entry.total,
      points: farolData.points,
      farol: farolData.farol,
      criticalCount: farolData.criticalCount,
    };
  });

  const plateMap = new Map<string, { plate: string; department: string; total: number; critical: number; drivers: Set<string>; types: Record<string, number> }>();
  filteredDevs.forEach((d) => {
    const entry = plateMap.get(d.plate) ?? {
      plate: d.plate,
      department: d.department.name,
      total: 0,
      critical: 0,
      drivers: new Set<string>(),
      types: {},
    };
    entry.total += 1;
    if (d.priority === "CRITICA" || d.priority === "ALTA") entry.critical += 1;
    entry.drivers.add(d.driverId);
    entry.types[d.typeId] = (entry.types[d.typeId] ?? 0) + 1;
    plateMap.set(d.plate, entry);
  });
  const topVehiclesRaw = [...plateMap.values()].sort((a, b) => b.total - a.total || b.critical - a.critical).slice(0, 8);
  const vehicleFrotaMap = await getVehicleFrotaMap(topVehiclesRaw.map((v) => v.plate));
  const topVehicles = topVehiclesRaw.map((v) => ({
    ...v,
    driverCount: v.drivers.size,
    drivers: undefined,
    frota: vehicleFrotaMap.get(v.plate.toUpperCase()) ?? null,
  }));

  const byStatus = { ABERTO: aberto, EM_TRATATIVA: tratativa, FECHADO: fechado };

  const byDepartment: Record<string, number> = {};
  filteredDevs.forEach((d) => (byDepartment[d.department.name] = (byDepartment[d.department.name] ?? 0) + 1));

  const byPriority: Record<string, number> = { BAIXA: 0, MEDIA: 0, ALTA: 0, CRITICA: 0 };
  filteredDevs.forEach((d) => (byPriority[d.priority] += 1));

  const byType: Record<string, number> = {};
  filteredDevs.forEach((d) => (byType[d.type.name] = (byType[d.type.name] ?? 0) + 1));

  const recentActivity = filteredDevs.slice(0, 5).map((d) => ({
    id: d.id,
    code: deviationCode(d.id, d.createdAt),
    title: d.title,
    driver: d.driver.name,
    plate: d.plate,
    status: d.status,
    occurredAt: d.occurredAt,
  }));

  return {
    scope: { totalInSystem: totalCount, totalInFilter: total },
    kpis: {
      total,
      avgPerMonth,
      driversWithDev,
      recidivistDrivers,
      conclusaoPct,
      pendentes,
      slaPct,
      slaDays: settings.slaDays,
      reincPct,
      repeatedOccurrences,
      criticalDrivers: farolCounts["Crítico"],
      attentionDrivers: farolCounts["Atenção"],
      monitorDrivers: farolCounts["Normal"],
    },
    overdueAlert: {
      count: overdue.length,
      oldestDays: overdue.length ? Math.max(...overdue.map((d) => computeSla(d, settings.slaDays).diffDays)) : 0,
    },
    monthlySeries,
    topDrivers,
    topVehicles,
    byStatus,
    byDepartment,
    byPriority,
    byType,
    recentActivity,
  };
}
