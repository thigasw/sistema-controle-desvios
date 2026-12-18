import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, auth, deviationPayload, Fixture, prisma, request, seedFixture } from "../helpers";
import { rebuildFarolHistoryIfEmpty } from "../../src/services/farolHistoryService";

// Farol dinâmico: concluir tratativas retira pontos; cada mudança fica no histórico de farol.
let f: Fixture;
const ids: number[] = [];
beforeAll(async () => {
  f = await seedFixture();
});
afterAll(() => prisma.$disconnect());

const history = async () =>
  (await request(app).get(`/api/drivers/${f.driverId}/farol-history`).set(auth(f.tokens.operador))).body as Array<{
    fromFarol: string;
    toFarol: string;
    toPoints: number;
    reason: string;
    deviationCode: string | null;
  }>;
const farolNow = async () => (await request(app).get(`/api/drivers/${f.driverId}`).set(auth(f.tokens.operador))).body;
const setStatus = (id: number, status: string) => request(app).put(`/api/deviations/${id}`).set(auth(f.tokens.operador)).send({ status });

describe("farol dinâmico + histórico", () => {
  it("registrar desvios sobe o farol e grava cada passo", async () => {
    for (const day of ["2026-12-01", "2026-12-02"]) {
      const res = await request(app).post("/api/deviations").set(auth(f.tokens.operador)).send(deviationPayload(f, { occurredAt: day }));
      expect(res.status).toBe(201);
      ids.push(res.body.id);
    }
    expect((await farolNow()).farol).toBe("Crítico");
    const h = await history();
    expect(h.map((e) => [e.fromFarol, e.toFarol, e.reason])).toEqual([
      ["NORMAL", "ATENCAO", "DESVIO_REGISTRADO"],
      ["ATENCAO", "CRITICO", "DESVIO_REGISTRADO"],
    ]);
    expect(h[0].deviationCode).toMatch(/^DEV-\d{4}-\d{3,}$/);
  });

  it("concluir as tratativas retira os pontos até voltar ao Normal", async () => {
    await setStatus(ids[0], "FECHADO");
    expect((await farolNow()).farol).toBe("Atenção");
    await setStatus(ids[1], "FECHADO");
    const now = await farolNow();
    expect(now).toMatchObject({ farol: "Normal", points: 0, total: 2 });
    expect((await history()).slice(-2).map((e) => [e.toFarol, e.reason])).toEqual([
      ["ATENCAO", "TRATATIVA_CONCLUIDA"],
      ["NORMAL", "TRATATIVA_CONCLUIDA"],
    ]);
  });

  it("reenviar o mesmo status não duplica o histórico (PUT idempotente)", async () => {
    const before = (await history()).length;
    await setStatus(ids[1], "FECHADO");
    expect((await history()).length).toBe(before);
  });

  it("reabrir devolve os pontos; voltar a Crítico conta como reincidência", async () => {
    await setStatus(ids[0], "EM_TRATATIVA");
    await setStatus(ids[1], "ABERTO");
    expect((await farolNow()).farol).toBe("Crítico");
    expect((await history()).at(-1)!.reason).toBe("DESVIO_REABERTO");

    const rec = await request(app).get("/api/farol-history/recurrence").set(auth(f.tokens.operador));
    expect(rec.status).toBe(200);
    expect(rec.body.drivers[0]).toMatchObject({ criticalEntries: 2, recoveries: 1, currentFarol: "CRITICO", driver: { id: f.driverId } });
    expect(rec.body.summary).toMatchObject({ driversEverCritical: 1, recurrentCritical: 1, criticalEntries: 2, recoveries: 1 });
  });

  it("excluir um desvio retira os pontos dele", async () => {
    expect((await request(app).delete(`/api/deviations/${ids[1]}`).set(auth(f.tokens.operador))).status).toBe(204);
    const last = (await history()).at(-1)!;
    expect(last).toMatchObject({ toFarol: "ATENCAO", toPoints: 6, reason: "DESVIO_EXCLUIDO" });
  });

  it("mudar os limiares do farol recalcula e registra quem mudou", async () => {
    const res = await request(app).put("/api/settings").set(auth(f.tokens.gestor)).send({ farolAtencaoThreshold: 10, farolCriticoThreshold: 20 });
    expect(res.status).toBe(200);
    expect((await history()).at(-1)).toMatchObject({ fromFarol: "ATENCAO", toFarol: "NORMAL", reason: "PARAMETROS" });
  });

  it("linha do tempo geral filtra por farol e motivo", async () => {
    const res = await request(app).get("/api/farol-history/events").query({ toFarol: "CRITICO" }).set(auth(f.tokens.operador));
    expect(res.body.total).toBe(2);
    expect(res.body.data.every((e: { toFarol: string }) => e.toFarol === "CRITICO")).toBe(true);
    const bad = await request(app).get("/api/farol-history/events").query({ reason: "INVENTADO" }).set(auth(f.tokens.operador));
    expect(bad.status).toBe(422);
  });

  it("reconstrução do passado: não roda com histórico existente; com a tabela vazia, refaz pelas datas", async () => {
    expect((await rebuildFarolHistoryIfEmpty()).rebuilt).toBe(false);

    await prisma.driverFarolEvent.deleteMany();
    const r = await rebuildFarolHistoryIfEmpty();
    expect(r.rebuilt).toBe(true);
    const rebuilt = await prisma.driverFarolEvent.findMany({ where: { driverId: f.driverId }, orderBy: { occurredAt: "asc" } });
    expect(rebuilt.every((e) => e.reconstructed)).toBe(true);
    // O estado final reconstruído bate com o farol calculado ao vivo.
    const now = await farolNow();
    expect(rebuilt.at(-1)!.toPoints).toBe(now.points);
  });

  it("exige login", async () => {
    expect((await request(app).get("/api/farol-history/recurrence")).status).toBe(401);
  });
});
