import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { withTransaction } from "../../src/lib/prisma";
import { importDeviations } from "../../src/services/importService";
import { app, auth, deviationPayload, Fixture, prisma, request, seedFixture } from "../helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seedFixture();
});
afterAll(() => prisma.$disconnect());

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("deadlocks", () => {
  // Provoca um deadlock REAL no PostgreSQL: T1 trava A e depois quer B; T2 trava B e depois quer A.
  // O banco detecta o ciclo e aborta uma das transações (40P01). withTransaction repete a vítima, e
  // as duas terminam com sucesso — nenhum erro chega ao usuário.
  it("deadlock detectado pelo banco é resolvido com retry automático", async () => {
    const b = await prisma.driver.create({ data: { name: "B", registration: "RE-B", departmentId: f.departmentId } });
    const a = f.driverId;
    let attempts = 0;

    const lockInOrder = (first: string, second: string, label: string) =>
      withTransaction(async (tx) => {
        attempts += 1;
        await tx.driver.update({ where: { id: first }, data: { registration: `${label}-1` } });
        await sleep(300);
        await tx.driver.update({ where: { id: second }, data: { registration: `${label}-2` } });
        return label;
      });

    const results = await Promise.all([lockInOrder(a, b.id, "T1"), lockInOrder(b.id, a, "T2")]);
    expect(results.sort()).toEqual(["T1", "T2"]);
    expect(attempts).toBeGreaterThanOrEqual(3); // houve pelo menos uma vítima repetida
  });

  it("erros que não são de concorrência NÃO são repetidos", async () => {
    let attempts = 0;
    await expect(
      withTransaction(async () => {
        attempts += 1;
        throw new Error("erro de negócio");
      }),
    ).rejects.toThrow("erro de negócio");
    expect(attempts).toBe(1);
  });
});

describe("transações atômicas", () => {
  it("falha no meio da importação desfaz tudo (inclusive condutores/contratos criados antes)", async () => {
    const rows = [
      { date: "2026-03-01", driverName: "Novo Condutor", plate: "AAA1111", departmentName: "Contrato Inédito", typeName: "Tipo Inédito" },
      { date: "data-invalida", driverName: "Outro", plate: "BBB2222", departmentName: "D", typeName: "T" },
    ];
    await expect(importDeviations(rows, "append", f.operador.id)).rejects.toThrow();
    expect(await prisma.deviation.count()).toBe(0);
    expect(await prisma.driver.count()).toBe(1);
    expect(await prisma.department.count({ where: { name: "Contrato Inédito" } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "IMPORT" } })).toBe(0);
  });

  it('modo "replace" com falha não apaga a base antiga', async () => {
    await request(app).post("/api/deviations").set(auth(f.tokens.operador)).send(deviationPayload(f));
    const rows = [{ date: "data-invalida", driverName: "X", plate: "Y", departmentName: "D", typeName: "T" }];
    await expect(importDeviations(rows, "replace", f.gestor.id)).rejects.toThrow();
    expect(await prisma.deviation.count({ where: { deletedAt: null } })).toBe(1);
  });

  it("desvio e auditoria são gravados juntos", async () => {
    await request(app).post("/api/deviations").set(auth(f.tokens.operador)).send(deviationPayload(f, { frota: "F-1" }));
    expect(await prisma.deviation.count()).toBe(1);
    expect(await prisma.auditLog.count({ where: { entity: "Deviation" } })).toBe(1);
    expect(await prisma.vehicle.findUnique({ where: { plate: "ABC1D23" } })).toMatchObject({ frota: "F-1" });
  });
});

describe("carga concorrente", () => {
  it("50 criações simultâneas: todas concluem, sem esgotar o pool de conexões", async () => {
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        request(app).post("/api/deviations").set(auth(f.tokens.operador)).send(deviationPayload(f, { title: `Desvio ${i}`, frota: "F-9" })),
      ),
    );
    results.forEach((r) => expect(r.status).toBe(201));
    expect(await prisma.deviation.count()).toBe(50);
    expect(await prisma.vehicle.count()).toBe(1); // upsert concorrente da mesma placa não duplica
  });

  it("criação simultânea do mesmo usuário: um vence, os outros recebem 409", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app).post("/api/auth/users").set(auth(f.tokens.admin)).send({ name: "Dup", email: "dup@test.com", password: "12345678" }),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
  });

  it("dois ADMINs rebaixando um ao outro ao mesmo tempo: sempre sobra um ADMIN", async () => {
    const admin2 = await prisma.user.create({ data: { name: "Admin 2", email: "admin2@test.com", passwordHash: "x", role: "ADMIN" } });
    const { tokenFor } = await import("../helpers");
    await Promise.all([
      request(app).put(`/api/auth/users/${admin2.id}`).set(auth(f.tokens.admin)).send({ role: "GESTOR" }),
      request(app).put(`/api/auth/users/${f.admin.id}`).set(auth(tokenFor(admin2))).send({ role: "GESTOR" }),
    ]);
    expect(await prisma.user.count({ where: { role: "ADMIN", active: true } })).toBeGreaterThanOrEqual(1);
  });

  it("remoções simultâneas dos 2 últimos contratos: pelo menos um continua ativo", async () => {
    const other = await prisma.department.create({ data: { name: "Outro" } });
    await Promise.all([
      request(app).delete(`/api/parameters/departments/${f.departmentId}`).set(auth(f.tokens.gestor)),
      request(app).delete(`/api/parameters/departments/${other.id}`).set(auth(f.tokens.admin)),
    ]);
    expect(await prisma.department.count({ where: { active: true } })).toBe(1);
  });
});
