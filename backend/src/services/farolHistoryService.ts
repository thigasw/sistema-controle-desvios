import { FarolLevel, FarolReason, Prisma } from "@prisma/client";
import { Db, prisma, withTransaction } from "../lib/prisma";
import { computeFarolFromDeviations, FAROL_TO_LEVEL, replayFarolTimeline } from "./farolRules";
import { deviationCode } from "./deviationCode";
import { addUtcDays, parseCalendarDate } from "../utils/calendarDate";

// ---------------------------------------------------------------------------------------------
// Registro: chamado DENTRO da transação de toda operação que muda os desvios de um condutor
// (registrar, editar, concluir, reabrir, excluir, importar) ou as regras do farol. Recalcula o
// farol dos condutores afetados e grava um evento para cada um cujo farol ou pontuação mudou.
// ---------------------------------------------------------------------------------------------
export async function syncDriverFarol(
  tx: Prisma.TransactionClient,
  driverIds: Iterable<string | null | undefined>,
  reason: FarolReason,
  context: { deviationId?: number; userId?: string } = {},
) {
  // Ordenados: todas as transações travam os condutores na mesma ordem → sem deadlock entre elas.
  const ids = [...new Set([...driverIds].filter((id): id is string => !!id))].sort();
  if (ids.length === 0) return;

  // Trava as linhas dos condutores até o fim da transação: duas operações simultâneas no mesmo
  // condutor gravam o histórico uma depois da outra (a segunda já vê o evento da primeira), em vez
  // de as duas compararem com o mesmo "último evento" e gravarem uma mudança duplicada.
  //
  // FOR NO KEY UPDATE, e não FOR UPDATE: ao inserir/alterar o desvio, o PostgreSQL já pôs uma trava
  // FOR KEY SHARE no condutor (checagem da chave estrangeira). Duas transações com KEY SHARE pedindo
  // FOR UPDATE esperariam uma pela outra (deadlock — pego pelo teste de 50 criações simultâneas).
  // NO KEY UPDATE não conflita com KEY SHARE, mas conflita consigo mesma: enfileira sem travar.
  // Query parametrizada (Prisma.join) — sem concatenação de texto.
  await tx.$queryRaw`SELECT id FROM drivers WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR NO KEY UPDATE`;

  const [settings, deviations, lastEvents] = await Promise.all([
    loadFarolSettings(tx),
    tx.deviation.findMany({ where: { driverId: { in: ids }, deletedAt: null }, select: { driverId: true, priority: true, status: true } }),
    tx.driverFarolEvent.findMany({
      where: { driverId: { in: ids } },
      orderBy: [{ driverId: "asc" }, { occurredAt: "desc" }, { id: "desc" }],
      distinct: ["driverId"],
      select: { driverId: true, toFarol: true, toPoints: true },
    }),
  ]);
  const lastByDriver = new Map(lastEvents.map((e) => [e.driverId, e]));

  const now = new Date();
  const rows: Prisma.DriverFarolEventCreateManyInput[] = [];
  for (const driverId of ids) {
    const current = computeFarolFromDeviations(deviations.filter((d) => d.driverId === driverId), settings);
    const level = FAROL_TO_LEVEL[current.farol];
    // Sem histórico ainda = ponto de partida Normal com 0 pontos.
    const last = lastByDriver.get(driverId) ?? { toFarol: "NORMAL" as FarolLevel, toPoints: 0 };
    if (last.toFarol === level && last.toPoints === current.points) continue;
    rows.push({
      driverId,
      fromFarol: last.toFarol,
      toFarol: level,
      fromPoints: last.toPoints,
      toPoints: current.points,
      pendingCount: current.pendingCount,
      reason,
      deviationId: context.deviationId,
      userId: context.userId,
      occurredAt: now,
    });
  }
  if (rows.length) await tx.driverFarolEvent.createMany({ data: rows });
}

// Motivo do evento numa edição de desvio, a partir da mudança de status.
export function reasonForStatusChange(before: string, after: string): FarolReason {
  if (before !== "FECHADO" && after === "FECHADO") return "TRATATIVA_CONCLUIDA";
  if (before === "FECHADO" && after !== "FECHADO") return "DESVIO_REABERTO";
  return "DESVIO_ALTERADO";
}

// ---------------------------------------------------------------------------------------------
// Reconstrução do passado: na primeira subida com esta versão, a tabela de histórico está vazia.
// Recalcula a evolução de cada condutor a partir das datas dos desvios já cadastrados.
// ---------------------------------------------------------------------------------------------
// Lê as regras do farol direto pelo cliente da transação (sem importar o settingsService, que por
// sua vez chama syncDriverFarol — evita importação circular).
async function loadFarolSettings(db: Db) {
  return (
    (await db.settings.findUnique({ where: { id: "default" } })) ??
    db.settings.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} })
  );
}

const REBUILD_LOCK_KEY = 772_001; // chave do advisory lock (qualquer número fixo e único no sistema)

export async function rebuildFarolHistoryIfEmpty() {
  return withTransaction(
    async (tx) => {
      // Advisory lock: se duas instâncias subirem juntas, só uma reconstrói; a outra espera e vê a
      // tabela já preenchida.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${REBUILD_LOCK_KEY})`;
      if ((await tx.driverFarolEvent.count()) > 0) return { rebuilt: false, events: 0 };

      const [settings, deviations] = await Promise.all([
        loadFarolSettings(tx),
        tx.deviation.findMany({
          where: { deletedAt: null, driver: { deletedAt: null } },
          select: { id: true, driverId: true, priority: true, status: true, occurredAt: true, createdAt: true, updatedAt: true, closedAt: true },
        }),
      ]);

      const byDriver = new Map<string, typeof deviations>();
      deviations.forEach((d) => byDriver.set(d.driverId, [...(byDriver.get(d.driverId) ?? []), d]));

      const rows: Prisma.DriverFarolEventCreateManyInput[] = [];
      for (const [driverId, list] of byDriver) {
        const timeline = replayFarolTimeline(
          list.map((d) => {
            // Os pontos entram na data do evento (meio-dia de Brasília = 15h UTC) ou no registro, o
            // que vier primeiro — planilhas importadas têm registro muito depois do evento.
            const eventDay = new Date(d.occurredAt.getTime() + 15 * 3_600_000);
            const registeredAt = d.createdAt < eventDay ? d.createdAt : eventDay;
            const closedAt = d.status === "FECHADO" ? (d.closedAt ?? d.updatedAt) : null;
            return { id: d.id, priority: d.priority, registeredAt, closedAt };
          }),
          settings,
        );
        timeline.forEach((e) => rows.push({ ...e, driverId, reconstructed: true }));
      }
      for (let i = 0; i < rows.length; i += 1000) {
        await tx.driverFarolEvent.createMany({ data: rows.slice(i, i + 1000) });
      }
      return { rebuilt: true, events: rows.length };
    },
    { timeoutMs: 120_000 },
  );
}

// ---------------------------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------------------------
export interface FarolHistoryFilters {
  driverId?: string;
  departmentId?: string;
  search?: string;
  toFarol?: FarolLevel;
  reason?: FarolReason;
  dateStart?: string; // "AAAA-MM-DD"
  dateEnd?: string; // inclusivo
  page?: number;
  pageSize?: number;
}

// Período em datas de calendário de Brasília: de 00:00 do início até 00:00 do dia seguinte ao fim.
const BRT_OFFSET_MS = 3 * 3_600_000;
function periodWhere(dateStart?: string, dateEnd?: string): Prisma.DateTimeFilter | undefined {
  if (!dateStart && !dateEnd) return undefined;
  return {
    ...(dateStart ? { gte: new Date(parseCalendarDate(dateStart).getTime() + BRT_OFFSET_MS) } : {}),
    ...(dateEnd ? { lt: new Date(addUtcDays(parseCalendarDate(dateEnd), 1).getTime() + BRT_OFFSET_MS) } : {}),
  };
}

function eventsWhere(f: FarolHistoryFilters): Prisma.DriverFarolEventWhereInput {
  return {
    driverId: f.driverId,
    toFarol: f.toFarol,
    reason: f.reason,
    occurredAt: periodWhere(f.dateStart, f.dateEnd),
    driver: {
      deletedAt: null,
      departmentId: f.departmentId || undefined,
      ...(f.search
        ? { OR: [{ name: { contains: f.search, mode: "insensitive" } }, { registration: { contains: f.search, mode: "insensitive" } }] }
        : {}),
    },
  };
}

const eventSelect = {
  id: true,
  fromFarol: true,
  toFarol: true,
  fromPoints: true,
  toPoints: true,
  pendingCount: true,
  reason: true,
  deviationId: true,
  reconstructed: true,
  occurredAt: true,
  driver: { select: { id: true, name: true, registration: true, status: true, dismissedAt: true } },
} satisfies Prisma.DriverFarolEventSelect;

// Acrescenta o código DEV-AAAA-NNN do desvio que provocou cada evento (uma query para a página toda).
async function withDeviationCodes<T extends { deviationId: number | null }>(events: T[], db: Db = prisma) {
  const ids = [...new Set(events.map((e) => e.deviationId).filter((id): id is number => id != null))];
  const devs = ids.length ? await db.deviation.findMany({ where: { id: { in: ids } }, select: { id: true, createdAt: true } }) : [];
  const codes = new Map(devs.map((d) => [d.id, deviationCode(d.id, d.createdAt)]));
  return events.map((e) => ({ ...e, deviationCode: e.deviationId != null ? (codes.get(e.deviationId) ?? null) : null }));
}

export async function listFarolEvents(f: FarolHistoryFilters) {
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, f.pageSize ?? 20));
  const where = eventsWhere(f);
  const [total, events] = await Promise.all([
    prisma.driverFarolEvent.count({ where }),
    prisma.driverFarolEvent.findMany({
      where,
      select: eventSelect,
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return { data: await withDeviationCodes(events), total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

// Linha do tempo completa de um condutor (ordem cronológica) — gráfico e lista da página dele.
export async function getDriverFarolHistory(driverId: string) {
  const events = await prisma.driverFarolEvent.findMany({
    where: { driverId },
    select: eventSelect,
    orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
  });
  return withDeviationCodes(events);
}

const RANK: Record<FarolLevel, number> = { NORMAL: 0, ATENCAO: 1, CRITICO: 2 };

// Reincidência de farol por condutor no período: quantas vezes entrou em Crítico, em Atenção
// (vindo do Normal) e quantas vezes se recuperou até o Normal.
export async function getFarolRecurrence(f: Omit<FarolHistoryFilters, "toFarol" | "reason" | "page" | "pageSize">) {
  const events = await prisma.driverFarolEvent.findMany({
    where: eventsWhere(f),
    select: { driverId: true, fromFarol: true, toFarol: true, toPoints: true, occurredAt: true },
    orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
  });

  type Row = { criticalEntries: number; attentionEntries: number; recoveries: number; peakPoints: number; lastCriticalAt: Date | null; events: number };
  const byDriver = new Map<string, Row>();
  for (const e of events) {
    const r = byDriver.get(e.driverId) ?? { criticalEntries: 0, attentionEntries: 0, recoveries: 0, peakPoints: 0, lastCriticalAt: null, events: 0 };
    r.events += 1;
    r.peakPoints = Math.max(r.peakPoints, e.toPoints);
    if (e.toFarol === "CRITICO" && e.fromFarol !== "CRITICO") {
      r.criticalEntries += 1;
      r.lastCriticalAt = e.occurredAt;
    }
    if (e.toFarol === "ATENCAO" && e.fromFarol === "NORMAL") r.attentionEntries += 1;
    if (e.toFarol === "NORMAL" && e.fromFarol !== "NORMAL") r.recoveries += 1;
    byDriver.set(e.driverId, r);
  }

  const driverIds = [...byDriver.keys()];
  const [drivers, lastEvents] = await Promise.all([
    prisma.driver.findMany({
      where: { id: { in: driverIds } },
      select: { id: true, name: true, registration: true, status: true, dismissedAt: true, department: { select: { name: true } } },
    }),
    // Farol atual = último evento de cada condutor (fora do filtro de período).
    prisma.driverFarolEvent.findMany({
      where: { driverId: { in: driverIds } },
      orderBy: [{ driverId: "asc" }, { occurredAt: "desc" }, { id: "desc" }],
      distinct: ["driverId"],
      select: { driverId: true, toFarol: true, toPoints: true },
    }),
  ]);
  const current = new Map(lastEvents.map((e) => [e.driverId, e]));

  const rows = drivers
    .map((d) => {
      const r = byDriver.get(d.id)!;
      const now = current.get(d.id);
      return { driver: d, ...r, currentFarol: now?.toFarol ?? "NORMAL", currentPoints: now?.toPoints ?? 0 };
    })
    .sort(
      (a, b) =>
        b.criticalEntries - a.criticalEntries ||
        b.attentionEntries - a.attentionEntries ||
        RANK[b.currentFarol] - RANK[a.currentFarol] ||
        b.peakPoints - a.peakPoints ||
        a.driver.name.localeCompare(b.driver.name),
    );

  return {
    summary: {
      driversEverCritical: rows.filter((r) => r.criticalEntries > 0).length,
      recurrentCritical: rows.filter((r) => r.criticalEntries >= 2).length,
      criticalEntries: rows.reduce((acc, r) => acc + r.criticalEntries, 0),
      recoveries: rows.reduce((acc, r) => acc + r.recoveries, 0),
    },
    drivers: rows,
  };
}
