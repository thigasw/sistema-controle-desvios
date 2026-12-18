import jwt from "jsonwebtoken";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app, auth, Fixture, PASSWORD, prisma, request, seedFixture } from "../helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seedFixture();
});
afterAll(() => prisma.$disconnect());

describe("login", () => {
  it("credenciais corretas devolvem token e audita o login", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "ADMIN@test.com ", password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTypeOf("string");
    expect(res.body.user).not.toHaveProperty("passwordHash");
    expect(await prisma.auditLog.count({ where: { action: "LOGIN" } })).toBe(1);
  });

  it("senha errada e e-mail inexistente dão a mesma resposta (sem enumeração de usuários)", async () => {
    const wrong = await request(app).post("/api/auth/login").send({ email: "admin@test.com", password: "errada123" });
    const unknown = await request(app).post("/api/auth/login").send({ email: "ninguem@test.com", password: "errada123" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it("usuário desativado não consegue logar", async () => {
    await prisma.user.update({ where: { id: f.operador.id }, data: { active: false } });
    const res = await request(app).post("/api/auth/login").send({ email: "operador@test.com", password: PASSWORD });
    expect(res.status).toBe(401);
  });
});

describe("validação do token", () => {
  it("sem token → 401", async () => {
    expect((await request(app).get("/api/deviations")).status).toBe(401);
  });

  it("token assinado com outro segredo → 401", async () => {
    const forged = jwt.sign({ sub: f.admin.id, name: "x", role: "ADMIN" }, "outro-segredo");
    expect((await request(app).get("/api/deviations").set(auth(forged))).status).toBe(401);
  });

  it('token com "alg: none" → 401', async () => {
    const none = jwt.sign({ sub: f.admin.id, name: "x", role: "ADMIN" }, "", { algorithm: "none" });
    expect((await request(app).get("/api/deviations").set(auth(none))).status).toBe(401);
  });

  it("token expirado → 401", async () => {
    const expired = jwt.sign({ sub: f.admin.id, name: "x", role: "ADMIN", exp: Math.floor(Date.now() / 1000) - 10 }, process.env.JWT_SECRET!);
    expect((await request(app).get("/api/deviations").set(auth(expired))).status).toBe(401);
  });

  it("token de usuário desativado deixa de valer imediatamente", async () => {
    await prisma.user.update({ where: { id: f.operador.id }, data: { active: false } });
    expect((await request(app).get("/api/deviations").set(auth(f.tokens.operador))).status).toBe(401);
  });

  it("ADMIN rebaixado perde os poderes na hora, mesmo com o token antigo dizendo ADMIN", async () => {
    await createSecondAdmin();
    await prisma.user.update({ where: { id: f.admin.id }, data: { role: "OPERADOR" } });
    expect((await request(app).get("/api/auth/users").set(auth(f.tokens.admin))).status).toBe(403);
  });
});

async function createSecondAdmin() {
  return prisma.user.create({ data: { name: "Admin 2", email: "admin2@test.com", passwordHash: "x", role: "ADMIN" } });
}

describe("controle de acesso por papel (RBAC)", () => {
  const cases: [string, string, string, object?][] = [
    ["GET", "/api/auth/users", "gestor"],
    ["GET", "/api/auth/users", "operador"],
    ["POST", "/api/admin/reset-data", "gestor"],
    ["POST", "/api/admin/reset-parameters", "operador"],
    ["PUT", "/api/settings", "operador", { slaDays: 10 }],
    ["PUT", "/api/escalation-rules", "operador", []],
  ];

  it.each(cases)("%s %s como %s → 403", async (method, url, role, body) => {
    const token = f.tokens[role as keyof Fixture["tokens"]];
    const req = request(app)[method.toLowerCase() as "get" | "post" | "put"](url).set(auth(token));
    const res = body !== undefined ? await req.send(body) : await req;
    expect(res.status).toBe(403);
  });

  it("OPERADOR não remove parâmetro, GESTOR remove", async () => {
    await prisma.department.create({ data: { name: "Outro" } });
    const url = `/api/parameters/departments/${f.departmentId}`;
    expect((await request(app).delete(url).set(auth(f.tokens.operador))).status).toBe(403);
    expect((await request(app).delete(url).set(auth(f.tokens.gestor))).status).toBe(204);
  });

  it('OPERADOR não pode importar em modo "replace" (apagaria toda a base)', async () => {
    const rows = [{ date: "2026-01-01", driverName: "X", plate: "AAA1111", departmentName: "D", typeName: "T" }];
    const res = await request(app).post("/api/deviations/import").set(auth(f.tokens.operador)).send({ rows, mode: "replace" });
    expect(res.status).toBe(403);
  });
});

describe("gestão de usuários", () => {
  it("não permite rebaixar nem desativar o último ADMIN ativo", async () => {
    const demote = await request(app).put(`/api/auth/users/${f.admin.id}`).set(auth(f.tokens.admin)).send({ role: "GESTOR" });
    expect(demote.status).toBe(409);
    const disable = await request(app).put(`/api/auth/users/${f.admin.id}`).set(auth(f.tokens.admin)).send({ active: false });
    expect(disable.status).toBe(409);
  });

  it("com outro ADMIN ativo, rebaixar é permitido", async () => {
    await createSecondAdmin();
    const res = await request(app).put(`/api/auth/users/${f.admin.id}`).set(auth(f.tokens.admin)).send({ role: "GESTOR" });
    expect(res.status).toBe(200);
  });

  it("e-mail duplicado → 409; senha curta → 422", async () => {
    const dup = await request(app)
      .post("/api/auth/users")
      .set(auth(f.tokens.admin))
      .send({ name: "Outro", email: "GESTOR@test.com", password: "12345678" });
    expect(dup.status).toBe(409);
    const weak = await request(app).post("/api/auth/users").set(auth(f.tokens.admin)).send({ name: "Novo", email: "n@test.com", password: "123" });
    expect(weak.status).toBe(422);
  });

  it("listagem nunca expõe o hash da senha", async () => {
    const res = await request(app).get("/api/auth/users").set(auth(f.tokens.admin));
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");
  });

  it("troca da própria senha exige a senha atual", async () => {
    const bad = await request(app).put("/api/auth/me/password").set(auth(f.tokens.operador)).send({ currentPassword: "errada", newPassword: "NovaSenha@1" });
    expect(bad.status).toBe(401);
    const ok = await request(app).put("/api/auth/me/password").set(auth(f.tokens.operador)).send({ currentPassword: PASSWORD, newPassword: "NovaSenha@1" });
    expect(ok.status).toBe(204);
  });
});
