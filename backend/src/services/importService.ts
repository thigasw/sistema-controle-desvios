import { Priority, DeviationStatus, Prisma } from "@prisma/client";
import { withTransaction } from "../lib/prisma";
import { logAudit } from "./auditService";
import { parseCalendarDate } from "../utils/calendarDate";
import { syncDriverFarol } from "./farolHistoryService";

export interface ImportRow {
  date: string; // ISO "YYYY-MM-DD"
  driverName: string;
  registration?: string;
  plate: string;
  departmentName: string;
  typeName: string;
  priorityLabel?: string;
  statusLabel?: string;
  actionLabel?: string;
  owner?: string;
  title?: string;
  description?: string;
}

export function normalize(str: string) {
  return str
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

const PRIORITY_MAP: Record<string, Priority> = {
  critica: "CRITICA",
  gravissimo: "CRITICA",
  alta: "ALTA",
  grave: "ALTA",
  media: "MEDIA",
  medio: "MEDIA",
  baixa: "BAIXA",
  leve: "BAIXA",
};

const STATUS_MAP: Record<string, DeviationStatus> = {
  aberto: "ABERTO",
  "em tratativa": "EM_TRATATIVA",
  tratativa: "EM_TRATATIVA",
  fechado: "FECHADO",
  concluido: "FECHADO",
};

// Mapeamento tolerante: aceita variações comuns dos rótulos em português usados na planilha;
// qualquer valor não reconhecido cai em um default seguro (Alta / Aberto), igual à versão legada,
// mas agora resolve sempre para um enum válido (corrige o bug de prioridades inconsistentes).
export function mapPriority(label?: string): Priority {
  if (!label) return "ALTA";
  return PRIORITY_MAP[normalize(label)] ?? "ALTA";
}

export function mapStatus(label?: string): DeviationStatus {
  if (!label) return "ABERTO";
  return STATUS_MAP[normalize(label)] ?? "ABERTO";
}

export function naturalKey(driverName: string, plate: string, typeName: string, isoDay: string) {
  return `${normalize(driverName)}|${plate.trim().toUpperCase()}|${normalize(typeName)}|${isoDay}`;
}

// Chave de lookup dos cadastros (contrato/tipo/ação/condutor): mesma semântica do antigo
// `equals ... mode: "insensitive"` — ignora maiúsculas/minúsculas e espaços nas pontas.
const lookupKey = (name: string) => name.trim().toLowerCase();

// Importação idempotente, atômica e segura sob concorrência:
//  - Idempotente: deduplica por chave natural (condutor + placa + tipo + data) contra o banco e
//    dentro do próprio arquivo — importar o mesmo arquivo duas vezes não duplica nada.
//  - Atômica: tudo numa única transação. Antes, um erro na linha 300 deixava 299 linhas gravadas
//    (e, no modo "replace", a base antiga já apagada); agora ou importa tudo, ou nada muda.
//  - Concorrência: isolamento SERIALIZABLE. Duas importações simultâneas do mesmo arquivo liam a
//    mesma "lista de existentes" e as duas inseriam tudo. Com Serializable, o PostgreSQL detecta o
//    conflito e aborta uma delas (40001); withTransaction repete a vítima, que na nova tentativa
//    já enxerga as linhas da outra e as pula. Sem SQL manual, sem lock de tabela.
//  - Performance: cadastros pré-carregados em memória (antes eram ~5 queries por linha, incluindo
//    dois COUNT(*) de condutores por linha) e os desvios inseridos com um único createMany.
export async function importDeviations(rows: ImportRow[], mode: "append" | "replace", userId?: string) {
  return withTransaction(
    async (tx) => {
      // Condutores cujo farol pode mudar: no "substituir", todos que tinham desvios ativos.
      const affectedDrivers = new Set<string>();
      if (mode === "replace") {
        (await tx.deviation.findMany({ where: { deletedAt: null }, select: { driverId: true }, distinct: ["driverId"] })).forEach((d) =>
          affectedDrivers.add(d.driverId),
        );
        await tx.deviation.updateMany({ where: { deletedAt: null }, data: { deletedAt: new Date() } });
      }

      const [departments, types, actions, drivers, existing] = [
        await tx.department.findMany(),
        await tx.deviationType.findMany(),
        await tx.actionType.findMany(),
        await tx.driver.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "asc" } }),
        await tx.deviation.findMany({
          where: { deletedAt: null },
          select: { plate: true, occurredAt: true, driver: { select: { name: true } }, type: { select: { name: true } } },
        }),
      ];

      const deptMap = new Map(departments.map((d) => [lookupKey(d.name), d.id]));
      const typeMap = new Map(types.map((t) => [lookupKey(t.name), t.id]));
      const actionMap = new Map(actions.map((a) => [lookupKey(a.name), a.id]));
      const driverMap = new Map<string, string>();
      drivers.forEach((d) => {
        if (!driverMap.has(lookupKey(d.name))) driverMap.set(lookupKey(d.name), d.id);
      });
      const existingKeys = new Set(
        existing.map((d) => naturalKey(d.driver.name, d.plate, d.type.name, d.occurredAt.toISOString().slice(0, 10))),
      );

      // Reutiliza o cadastro existente com o mesmo nome (mesmo inativo) em vez de criar um
      // duplicado — a coluna name é UNIQUE, um create repetido quebraria a transação.
      async function resolveDepartment(name: string) {
        const k = lookupKey(name);
        const hit = deptMap.get(k);
        if (hit) return hit;
        const created = await tx.department.create({ data: { name: name.trim() } });
        deptMap.set(k, created.id);
        return created.id;
      }
      async function resolveType(name: string) {
        const k = lookupKey(name);
        const hit = typeMap.get(k);
        if (hit) return hit;
        const created = await tx.deviationType.create({ data: { name: name.trim() } });
        typeMap.set(k, created.id);
        return created.id;
      }
      async function resolveAction(name: string) {
        const k = lookupKey(name);
        const hit = actionMap.get(k);
        if (hit) return hit;
        const created = await tx.actionType.create({ data: { name: name.trim() } });
        actionMap.set(k, created.id);
        return created.id;
      }

      let skipped = 0;
      let newDrivers = 0;
      const seenInBatch = new Set<string>();
      const toCreate: Prisma.DeviationCreateManyInput[] = [];

      for (const row of rows) {
        const driverName = row.driverName.trim() || "Condutor Não Informado";
        const typeName = row.typeName.trim() || "Não Classificado";
        const key = naturalKey(driverName, row.plate, typeName, row.date);
        if (existingKeys.has(key) || seenInBatch.has(key)) {
          skipped += 1;
          continue;
        }
        seenInBatch.add(key);

        const departmentId = await resolveDepartment(row.departmentName.trim() || "Não Informado");
        const typeId = await resolveType(typeName);
        const actionId = row.actionLabel?.trim() ? await resolveAction(row.actionLabel) : undefined;

        let driverId = driverMap.get(lookupKey(driverName));
        if (!driverId) {
          const created = await tx.driver.create({
            data: { name: driverName, registration: row.registration?.trim() || "N/D", departmentId, status: "ATIVO" },
          });
          driverId = created.id;
          driverMap.set(lookupKey(driverName), driverId);
          newDrivers += 1;
        }

        const status = mapStatus(row.statusLabel);
        const occurredAt = parseCalendarDate(row.date);
        toCreate.push({
          title: row.title || typeName || "Desvio importado",
          description: row.description || "Importado via planilha",
          plate: row.plate.trim().toUpperCase(),
          owner: row.owner || "CCO",
          priority: mapPriority(row.priorityLabel),
          status,
          occurredAt,
          closedAt: status === "FECHADO" ? occurredAt : null,
          driverId,
          departmentId,
          typeId,
          actionId,
        });
      }

      if (toCreate.length) await tx.deviation.createMany({ data: toCreate });
      const imported = toCreate.length;
      toCreate.forEach((d) => affectedDrivers.add(d.driverId));

      await logAudit({ action: "IMPORT", entity: "Deviation", userId, metadata: { imported, skipped, newDrivers, mode } }, tx);
      await syncDriverFarol(tx, affectedDrivers, "IMPORTACAO", { userId });
      return { imported, skipped, newDrivers };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeoutMs: 120_000, maxRetries: 5 },
  );
}
