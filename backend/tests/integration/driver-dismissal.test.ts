import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, auth, Fixture, prisma, request, seedFixture } from "../helpers";

// Condutor desligado: sai da operação, mas cadastro, desvios e ranking continuam.
let f: Fixture;
let driverId: string;
beforeAll(async () => {
  f = await seedFixture();
  const drv = await request(app).post("/api/drivers").set(auth(f.tokens.operador)).send({ name: "Carlos Desligado", registration: "RE-D1", departmentId: f.departmentId });
  driverId = drv.body.id;
  for (const day of ["2026-11-01", "2026-11-15"]) {
    const dev = await request(app).post("/api/deviations").set(auth(f.tokens.operador)).send({
      title: "Excesso de velocidade",
      plate: "abc1d23",
      owner: "CCO",
      priority: "ALTA",
      occurredAt: day,
      driverId,
      departmentId: f.departmentId,
      typeId: f.typeId,
    });
    expect(dev.status).toBe(201);
  }
});
afterAll(() => prisma.$disconnect());

describe("condutor desligado", () => {
  it("desligar sem data usa hoje e mantém os desvios", async () => {
    const res = await request(app).put(`/api/drivers/${driverId}`).set(auth(f.tokens.operador)).send({ status: "DESLIGADO" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("DESLIGADO");
    expect(res.body.dismissedAt).toMatch(/T00:00:00\.000Z$/);

    const devs = await request(app).get(`/api/drivers/${driverId}/deviations`).set(auth(f.tokens.operador));
    expect(devs.body).toHaveLength(2);
  });

  it("aceita a data do desligamento informada", async () => {
    const res = await request(app).put(`/api/drivers/${driverId}`).set(auth(f.tokens.operador)).send({ status: "DESLIGADO", dismissedAt: "2026-12-05" });
    expect(res.body.dismissedAt).toBe("2026-12-05T00:00:00.000Z");
  });

  it("filtra a lista por desligados e por quem não foi desligado", async () => {
    const desligados = await request(app).get("/api/drivers").query({ status: "DESLIGADO" }).set(auth(f.tokens.operador));
    expect(desligados.body.data.map((d: { id: string }) => d.id)).toContain(driverId);
    expect(desligados.body.data.every((d: { status: string }) => d.status === "DESLIGADO")).toBe(true);

    const naEmpresa = await request(app).get("/api/drivers").query({ status: "NAO_DESLIGADO" }).set(auth(f.tokens.operador));
    expect(naEmpresa.body.data.map((d: { id: string }) => d.id)).not.toContain(driverId);

    expect((await request(app).get("/api/drivers").query({ status: "QUALQUER" }).set(auth(f.tokens.operador))).status).toBe(422);
  });

  it("continua no top 10 do dashboard, marcado como desligado", async () => {
    const dash = await request(app).get("/api/dashboard").set(auth(f.tokens.operador));
    const entry = dash.body.topDrivers.find((d: { id: string }) => d.id === driverId);
    expect(entry).toMatchObject({ status: "DESLIGADO", total: 2, dismissedAt: "2026-12-05T00:00:00.000Z" });
  });

  it("reativar limpa a data e registra a mudança na auditoria", async () => {
    const res = await request(app).put(`/api/drivers/${driverId}`).set(auth(f.tokens.operador)).send({ status: "ATIVO" });
    expect(res.body).toMatchObject({ status: "ATIVO", dismissedAt: null });
    const logs = await prisma.auditLog.findMany({ where: { entity: "Driver", entityId: driverId, action: "UPDATE" } });
    expect(logs.some((l) => (l.metadata as { statusTo?: string } | null)?.statusTo === "DESLIGADO")).toBe(true);
  });
});
