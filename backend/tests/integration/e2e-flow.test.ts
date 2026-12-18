import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, auth, Fixture, PASSWORD, prisma, request, seedFixture } from "../helpers";

// Fluxo completo de ponta a ponta, na ordem em que um usuário real usa o sistema.
let f: Fixture;
let token: string;
let adminToken: string;
beforeAll(async () => {
  f = await seedFixture();
});
afterAll(() => prisma.$disconnect());

describe("fluxo de ponta a ponta", () => {
  let driverId: string;
  let deviationId: number;

  it("1. login do operador e do admin", async () => {
    const op = await request(app).post("/api/auth/login").send({ email: "operador@test.com", password: PASSWORD });
    const adm = await request(app).post("/api/auth/login").send({ email: "admin@test.com", password: PASSWORD });
    expect(op.status).toBe(200);
    token = op.body.token;
    adminToken = adm.body.token;
    expect((await request(app).get("/api/auth/me").set(auth(token))).body.user.role).toBe("OPERADOR");
  });

  it("2. gestor configura gravidade padrão do tipo e a escada de medidas", async () => {
    const p = await request(app).put(`/api/parameters/types/${f.typeId}/default-priority`).set(auth(f.tokens.gestor)).send({ defaultPriority: "ALTA" });
    expect(p.status).toBe(200);
    const rules = await request(app)
      .put("/api/escalation-rules")
      .set(auth(f.tokens.gestor))
      .send([{ priority: "ALTA", ordinal: 1, actionId: f.actionId }]);
    expect(rules.status).toBe(200);
    expect(rules.body).toHaveLength(1);
  });

  it("3. cadastra um condutor", async () => {
    const res = await request(app).post("/api/drivers").set(auth(token)).send({ name: "Pedro Lima", registration: "RE-77", departmentId: f.departmentId });
    expect(res.status).toBe(201);
    driverId = res.body.id;
  });

  it("4. sistema sugere gravidade e medida", async () => {
    const res = await request(app).get("/api/deviations/suggest-action").query({ driverId, typeId: f.typeId }).set(auth(token));
    expect(res.body).toMatchObject({ priority: "ALTA", ordinal: 1, actionId: f.actionId });
  });

  it("5. registra o desvio", async () => {
    const res = await request(app).post("/api/deviations").set(auth(token)).send({
      title: "Velocidade 92km/h em via de 60",
      plate: "qwe1r23",
      frota: "F-200",
      owner: "CCO Noite",
      priority: "ALTA",
      occurredAt: "2026-12-10",
      driverId,
      departmentId: f.departmentId,
      typeId: f.typeId,
      actionId: f.actionId,
    });
    expect(res.status).toBe(201);
    expect(res.body.plate).toBe("QWE1R23");
    deviationId = res.body.id;
  });

  it("6. lista, filtra e busca", async () => {
    const all = await request(app).get("/api/deviations").set(auth(token));
    expect(all.body.total).toBe(1);
    expect(all.body.data[0].frota).toBe("F-200");
    expect(all.body.data[0].code).toMatch(/^DEV-\d{4}-\d{3,}$/);
    const filtered = await request(app).get("/api/deviations").query({ status: "FECHADO" }).set(auth(token));
    expect(filtered.body.total).toBe(0);
    const searched = await request(app).get("/api/deviations").query({ search: "pedro" }).set(auth(token));
    expect(searched.body.total).toBe(1);
  });

  it("7. fecha a tratativa (registra closedAt) e reabre (limpa closedAt)", async () => {
    const closed = await request(app).put(`/api/deviations/${deviationId}`).set(auth(token)).send({ status: "FECHADO" });
    expect(closed.body.closedAt).toBeTruthy();
    const reopened = await request(app).put(`/api/deviations/${deviationId}`).set(auth(token)).send({ status: "EM_TRATATIVA" });
    expect(reopened.body.closedAt).toBeNull();
  });

  it("8. histórico e farol do condutor", async () => {
    const d = await request(app).get(`/api/drivers/${driverId}`).set(auth(token));
    expect(d.body).toMatchObject({ total: 1, points: 6, farol: "Atenção" });
    const hist = await request(app).get(`/api/drivers/${driverId}/deviations`).set(auth(token));
    expect(hist.body).toHaveLength(1);
    const ranking = await request(app).get("/api/drivers").query({ ranking: "true" }).set(auth(token));
    expect(ranking.body[0].id).toBe(driverId);
  });

  it("9. painel gerencial reflete os dados", async () => {
    const res = await request(app).get("/api/dashboard").set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.kpis.total).toBe(1);
    expect(res.body.byStatus.EM_TRATATIVA).toBe(1);
    const filtered = await request(app).get("/api/dashboard").query({ dateStart: "2026-12-11" }).set(auth(token));
    expect(filtered.body.kpis.total).toBe(0);
  });

  it("10. exclui o desvio (soft delete) — some das telas mas fica na auditoria", async () => {
    expect((await request(app).delete(`/api/deviations/${deviationId}`).set(auth(token))).status).toBe(204);
    expect((await request(app).get(`/api/deviations/${deviationId}`).set(auth(token))).status).toBe(404);
    expect(await prisma.deviation.count()).toBe(1);
    const trail = await prisma.auditLog.findMany({ where: { entity: "Deviation", entityId: String(deviationId) } });
    expect(trail.map((t) => t.action).sort()).toEqual(["CREATE", "DELETE", "UPDATE", "UPDATE"]);
  });

  it("11. admin limpa os dados e restaura os parâmetros padrão (antes falhava por causa da escada de medidas)", async () => {
    const reset = await request(app).post("/api/admin/reset-data").set(auth(adminToken));
    expect(reset.status).toBe(200);
    expect((await request(app).post("/api/admin/reset-data").set(auth(adminToken))).body).toEqual({ deviationsRemoved: 0, driversRemoved: 0 });
    const params = await request(app).post("/api/admin/reset-parameters").set(auth(adminToken));
    expect(params.status).toBe(204);
    expect(await prisma.escalationRule.count()).toBe(0);
    expect(await prisma.department.count()).toBeGreaterThan(1);
  });
});
