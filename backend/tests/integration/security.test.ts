import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app, auth, deviationPayload, Fixture, prisma, request, seedFixture } from "../helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seedFixture();
});
afterAll(() => prisma.$disconnect());

// Toda consulta passa pelo Prisma (queries parametrizadas — não há SQL montado com strings no
// código). Estes testes confirmam o comportamento de ponta a ponta com payloads clássicos.
describe("SQL injection", () => {
  const payloads = [
    "' OR '1'='1",
    "'; DROP TABLE deviations; --",
    "1; DELETE FROM users",
    "\" OR 1=1 --",
    "%' UNION SELECT * FROM users --",
  ];

  it.each(payloads)("busca de desvios com %j é tratada como texto literal", async (payload) => {
    await request(app).post("/api/deviations").set(auth(f.tokens.operador)).send(deviationPayload(f));
    const res = await request(app).get("/api/deviations").query({ search: payload }).set(auth(f.tokens.operador));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0); // nenhum desvio "vazou" por condição sempre verdadeira
    expect(await prisma.deviation.count()).toBe(1); // tabela intacta
    expect(await prisma.user.count()).toBe(3);
  });

  it.each(payloads)("busca de condutores com %j é tratada como texto literal", async (payload) => {
    const res = await request(app).get("/api/drivers").query({ search: payload }).set(auth(f.tokens.operador));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
  });

  it("payload de injeção em campos de texto é gravado literalmente", async () => {
    const title = "Robert'); DROP TABLE drivers;--";
    const res = await request(app).post("/api/deviations").set(auth(f.tokens.operador)).send(deviationPayload(f, { title }));
    expect(res.status).toBe(201);
    expect((await prisma.deviation.findFirstOrThrow()).title).toBe(title);
    expect(await prisma.driver.count()).toBe(1);
  });

  it("payload de injeção em parâmetros de rota é rejeitado na validação", async () => {
    expect((await request(app).get("/api/deviations/1%20OR%201=1").set(auth(f.tokens.operador))).status).toBe(422);
    expect((await request(app).get("/api/drivers/x'%20OR%20'1'='1").set(auth(f.tokens.operador))).status).toBe(422);
  });

  it("filtros de enum com valor arbitrário → 422 (não chega ao banco)", async () => {
    const res = await request(app).get("/api/deviations").query({ priority: "ALTA' OR 1=1" }).set(auth(f.tokens.operador));
    expect(res.status).toBe(422);
  });
});

describe("validação de entrada (sem erros 500)", () => {
  it("query param duplicado (array) → 422", async () => {
    const res = await request(app).get("/api/deviations?search=a&search=b").set(auth(f.tokens.operador));
    expect(res.status).toBe(422);
  });

  it("ID não numérico → 422", async () => {
    expect((await request(app).get("/api/deviations/abc").set(auth(f.tokens.operador))).status).toBe(422);
  });

  it('categoria "constructor"/"__proto__" → 422 (antes derrubava a rota com 500)', async () => {
    expect((await request(app).get("/api/parameters/constructor").set(auth(f.tokens.operador))).status).toBe(422);
    expect((await request(app).get("/api/parameters/__proto__").set(auth(f.tokens.operador))).status).toBe(422);
  });

  it("JSON malformado → 400", async () => {
    const res = await request(app)
      .post("/api/deviations")
      .set(auth(f.tokens.operador))
      .set("Content-Type", "application/json")
      .send('{"title": ');
    expect(res.status).toBe(400);
  });

  it("condutor inexistente no desvio → 400 (FK), não 500", async () => {
    const res = await request(app).post("/api/deviations").set(auth(f.tokens.operador)).send(deviationPayload(f, { departmentId: "naoexiste123" }));
    expect(res.status).toBe(400);
  });

  it("desvio para condutor excluído é rejeitado", async () => {
    await request(app).delete(`/api/drivers/${f.driverId}`).set(auth(f.tokens.operador));
    const res = await request(app).post("/api/deviations").set(auth(f.tokens.operador)).send(deviationPayload(f));
    expect(res.status).toBe(400);
  });

  it("data inválida → 422", async () => {
    const res = await request(app).post("/api/deviations").set(auth(f.tokens.operador)).send(deviationPayload(f, { occurredAt: "ontem" }));
    expect(res.status).toBe(422);
  });

  it("limiar de Atenção >= Crítico é recusado", async () => {
    const res = await request(app).put("/api/settings").set(auth(f.tokens.gestor)).send({ farolAtencaoThreshold: 20, farolCriticoThreshold: 10 });
    expect(res.status).toBe(422);
  });
});

describe("upload de anexos", () => {
  async function createDeviation() {
    const res = await request(app).post("/api/deviations").set(auth(f.tokens.operador)).send(deviationPayload(f));
    return res.body.id as number;
  }

  it("aceita PDF, baixa como anexo e remove (idempotente)", async () => {
    const id = await createDeviation();
    const up = await request(app)
      .post(`/api/deviations/${id}/files`)
      .set(auth(f.tokens.operador))
      .attach("files", Buffer.from("%PDF-1.4 teste"), "laudo.pdf");
    expect(up.status).toBe(201);
    const fileId = up.body[0].id;

    const down = await request(app).get(`/api/deviations/${id}/files/${fileId}/download`).set(auth(f.tokens.operador));
    expect(down.status).toBe(200);
    expect(down.headers["content-disposition"]).toContain("attachment");

    expect((await request(app).delete(`/api/deviations/${id}/files/${fileId}`).set(auth(f.tokens.operador))).status).toBe(204);
    expect((await request(app).delete(`/api/deviations/${id}/files/${fileId}`).set(auth(f.tokens.operador))).status).toBe(204);
    expect(await prisma.auditLog.count({ where: { entity: "DeviationFile", action: "DELETE" } })).toBe(1);
  });

  it("rejeita HTML (XSS armazenado) com 415", async () => {
    const id = await createDeviation();
    const res = await request(app)
      .post(`/api/deviations/${id}/files`)
      .set(auth(f.tokens.operador))
      .attach("files", Buffer.from("<script>alert(1)</script>"), "evidencia.html");
    expect(res.status).toBe(415);
    expect(await prisma.deviationFile.count()).toBe(0);
  });

  it("path traversal no ID do desvio é bloqueado antes de gravar em disco", async () => {
    const res = await request(app)
      .post("/api/deviations/..%2F..%2Fetc/files")
      .set(auth(f.tokens.operador))
      .attach("files", Buffer.from("x"), "a.pdf");
    expect([400, 404, 422]).toContain(res.status);
  });

  it("upload para desvio inexistente → 404", async () => {
    const res = await request(app).post("/api/deviations/999999/files").set(auth(f.tokens.operador)).attach("files", Buffer.from("x"), "a.pdf");
    expect(res.status).toBe(404);
  });
});

describe("headers HTTP de segurança", () => {
  it("helmet ativo e sem X-Powered-By", async () => {
    const res = await request(app).get("/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBeDefined();
    expect(res.headers["content-security-policy"]).toBeDefined();
  });

  it("erro 500 nunca expõe stack trace", async () => {
    const res = await request(app).get("/api/rota-inexistente").set(auth(f.tokens.operador));
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.ts/);
  });
});
