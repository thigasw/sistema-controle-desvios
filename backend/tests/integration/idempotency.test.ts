import { randomUUID } from "crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app, auth, deviationPayload, Fixture, prisma, request, seedFixture } from "../helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seedFixture();
});
afterAll(() => prisma.$disconnect());

const post = (url: string, token: string, key?: string) => {
  const r = request(app).post(url).set(auth(token));
  return key ? r.set("Idempotency-Key", key) : r;
};

describe("Idempotency-Key em POST", () => {
  it("repetir a mesma requisição devolve a resposta original sem criar outro registro", async () => {
    const key = randomUUID();
    const first = await post("/api/deviations", f.tokens.operador, key).send(deviationPayload(f));
    const second = await post("/api/deviations", f.tokens.operador, key).send(deviationPayload(f));

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(await prisma.deviation.count()).toBe(1);
    expect(await prisma.auditLog.count({ where: { entity: "Deviation", action: "CREATE" } })).toBe(1);
  });

  it("10 requisições SIMULTÂNEAS com a mesma chave criam exatamente 1 registro", async () => {
    const key = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => post("/api/deviations", f.tokens.operador, key).send(deviationPayload(f))),
    );
    expect(await prisma.deviation.count()).toBe(1);
    // As que chegaram enquanto a 1ª processava recebem 409 (pode repetir); as demais, o replay.
    results.forEach((r) => expect([201, 409]).toContain(r.status));
    expect(results.filter((r) => r.status === 201 && !r.headers["idempotent-replayed"]).length).toBe(1);
  });

  it("mesma chave com corpo diferente → 422", async () => {
    const key = randomUUID();
    await post("/api/deviations", f.tokens.operador, key).send(deviationPayload(f));
    const res = await post("/api/deviations", f.tokens.operador, key).send(deviationPayload(f, { title: "Outro título" }));
    expect(res.status).toBe(422);
    expect(await prisma.deviation.count()).toBe(1);
  });

  it("a chave é escopada por usuário (outro usuário com a mesma chave executa normalmente)", async () => {
    const key = randomUUID();
    await post("/api/deviations", f.tokens.operador, key).send(deviationPayload(f));
    const other = await post("/api/deviations", f.tokens.gestor, key).send(deviationPayload(f));
    expect(other.headers["idempotent-replayed"]).toBeUndefined();
    expect(await prisma.deviation.count()).toBe(2);
  });

  it("erros de validação (4xx) também são memorizados; a resposta repetida é idêntica", async () => {
    const key = randomUUID();
    const a = await post("/api/deviations", f.tokens.operador, key).send({ title: "x" });
    const b = await post("/api/deviations", f.tokens.operador, key).send({ title: "x" });
    expect(a.status).toBe(422);
    expect(b.status).toBe(422);
    expect(b.headers["idempotent-replayed"]).toBe("true");
  });

  it("chave com formato inválido → 400", async () => {
    const res = await post("/api/deviations", f.tokens.operador, "curta").send(deviationPayload(f));
    expect(res.status).toBe(400);
  });

  it("sem chave, POSTs repetidos criam registros distintos (comportamento padrão)", async () => {
    await post("/api/deviations", f.tokens.operador).send(deviationPayload(f));
    await post("/api/deviations", f.tokens.operador).send(deviationPayload(f));
    expect(await prisma.deviation.count()).toBe(2);
  });

  it("vale para condutores também", async () => {
    const key = randomUUID();
    const body = { name: "Maria", registration: "RE-2", departmentId: f.departmentId };
    await post("/api/drivers", f.tokens.operador, key).send(body);
    await post("/api/drivers", f.tokens.operador, key).send(body);
    expect(await prisma.driver.count({ where: { name: "Maria" } })).toBe(1);
  });
});

describe("PUT e DELETE idempotentes", () => {
  it("DELETE repetido responde 204 e audita uma única vez", async () => {
    const { body } = await post("/api/deviations", f.tokens.operador).send(deviationPayload(f));
    const a = await request(app).delete(`/api/deviations/${body.id}`).set(auth(f.tokens.operador));
    const b = await request(app).delete(`/api/deviations/${body.id}`).set(auth(f.tokens.operador));
    expect([a.status, b.status]).toEqual([204, 204]);
    expect(await prisma.auditLog.count({ where: { entity: "Deviation", action: "DELETE" } })).toBe(1);
  });

  it("DELETE de ID que nunca existiu → 404", async () => {
    expect((await request(app).delete("/api/deviations/987654").set(auth(f.tokens.operador))).status).toBe(404);
  });

  it("DELETEs simultâneos do mesmo condutor: um só efeito/auditoria", async () => {
    await Promise.all(Array.from({ length: 5 }, () => request(app).delete(`/api/drivers/${f.driverId}`).set(auth(f.tokens.operador))));
    expect(await prisma.auditLog.count({ where: { entity: "Driver", action: "DELETE" } })).toBe(1);
  });

  it("fechar um desvio duas vezes não altera a data de fechamento", async () => {
    const { body } = await post("/api/deviations", f.tokens.operador).send(deviationPayload(f));
    const first = await request(app).put(`/api/deviations/${body.id}`).set(auth(f.tokens.operador)).send({ status: "FECHADO" });
    const second = await request(app).put(`/api/deviations/${body.id}`).set(auth(f.tokens.operador)).send({ status: "FECHADO" });
    expect(first.body.closedAt).toBeTruthy();
    expect(second.body.closedAt).toBe(first.body.closedAt);
  });

  it("gravar a mesma frota duas vezes gera uma única auditoria", async () => {
    await request(app).put("/api/vehicles/abc1d23").set(auth(f.tokens.operador)).send({ frota: "F-10" });
    await request(app).put("/api/vehicles/ABC1D23").set(auth(f.tokens.operador)).send({ frota: "F-10" });
    expect(await prisma.auditLog.count({ where: { entity: "Vehicle" } })).toBe(1);
  });
});

describe("importação de planilha idempotente", () => {
  const rows = [
    { date: "2026-03-01", driverName: "Carlos Souza", plate: "xyz9a87", departmentName: "Contrato Teste", typeName: "Excesso de Velocidade", priorityLabel: "Grave" },
    { date: "2026-03-02", driverName: "Carlos Souza", plate: "XYZ9A87", departmentName: "Contrato Novo", typeName: "Uso de Celular", actionLabel: "Advertência Verbal" },
    // duplicata da 1ª linha dentro do próprio arquivo (caixa/acentos diferentes)
    { date: "2026-03-01", driverName: "CARLOS SOUZA", plate: "XYZ9A87", departmentName: "Contrato Teste", typeName: "excesso de velocidade" },
  ];

  it("importar o mesmo arquivo duas vezes não duplica nada", async () => {
    const first = await post("/api/deviations/import", f.tokens.operador).send({ rows });
    expect(first.body).toEqual({ imported: 2, skipped: 1, newDrivers: 1 });

    const second = await post("/api/deviations/import", f.tokens.operador).send({ rows });
    expect(second.body).toEqual({ imported: 0, skipped: 3, newDrivers: 0 });
    expect(await prisma.deviation.count()).toBe(2);
    expect(await prisma.driver.count({ where: { name: { equals: "carlos souza", mode: "insensitive" } } })).toBe(1);
    expect(await prisma.department.count({ where: { name: "Contrato Novo" } })).toBe(1);
  });

  it("duas importações SIMULTÂNEAS do mesmo arquivo não duplicam (Serializable + retry)", async () => {
    const results = await Promise.all([
      post("/api/deviations/import", f.tokens.operador).send({ rows }),
      post("/api/deviations/import", f.tokens.gestor).send({ rows }),
    ]);
    results.forEach((r) => expect(r.status).toBe(201));
    expect(await prisma.deviation.count()).toBe(2);
    expect(await prisma.driver.count({ where: { name: { equals: "carlos souza", mode: "insensitive" } } })).toBe(1);
    expect(results.map((r) => r.body.imported).sort()).toEqual([0, 2]);
  });

  it("data inexistente na planilha → 422 antes de tocar no banco", async () => {
    const bad = [...rows, { date: "2026-13-45", driverName: "X", plate: "Y", departmentName: "D", typeName: "T" }];
    const res = await post("/api/deviations/import", f.tokens.operador).send({ rows: bad });
    expect(res.status).toBe(422);
    expect(await prisma.deviation.count()).toBe(0);
  });
});
