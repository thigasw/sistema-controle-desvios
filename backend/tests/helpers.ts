import jwt from "jsonwebtoken";
import request from "supertest";
import { Role } from "@prisma/client";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";

export { app, prisma, request };

// Apaga tudo na ordem filho → pai (respeita as FKs).
export async function resetDb() {
  await prisma.idempotencyKey.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.deviationFile.deleteMany();
  await prisma.deviation.deleteMany();
  await prisma.driverFarolEvent.deleteMany();
  await prisma.driver.deleteMany();
  await prisma.escalationRule.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.department.deleteMany();
  await prisma.deviationType.deleteMany();
  await prisma.actionType.deleteMany();
  await prisma.settings.deleteMany();
  await prisma.user.deleteMany();
}

// Hash bcrypt fixo de "Senha@1234" (evita gastar ~70ms de bcrypt por usuário criado em cada teste).
export const PASSWORD = "Senha@1234";
const PASSWORD_HASH = "$2a$10$LA.wj5xhNwKMVHxaWIp9p.HjXhftOb1aRCeFku3IQU7i3cSOsKI4u";

export async function createUser(role: Role, email = `${role.toLowerCase()}@test.com`, passwordHash = PASSWORD_HASH) {
  return prisma.user.create({ data: { name: `Usuário ${role}`, email, passwordHash, role } });
}

export function tokenFor(user: { id: string; name: string; role: Role }) {
  return jwt.sign({ sub: user.id, name: user.name, role: user.role }, process.env.JWT_SECRET!, { algorithm: "HS256", expiresIn: "1h" });
}

export interface Fixture {
  admin: { id: string; name: string; role: Role };
  gestor: { id: string; name: string; role: Role };
  operador: { id: string; name: string; role: Role };
  tokens: { admin: string; gestor: string; operador: string };
  departmentId: string;
  typeId: string;
  actionId: string;
  driverId: string;
}

// Base mínima para os testes de integração: 3 usuários (um por papel), 1 contrato, 1 tipo, 1 ação
// e 1 condutor.
export async function seedFixture(): Promise<Fixture> {
  await resetDb();
  const [admin, gestor, operador] = [await createUser("ADMIN"), await createUser("GESTOR"), await createUser("OPERADOR")];
  const department = await prisma.department.create({ data: { name: "Contrato Teste" } });
  const type = await prisma.deviationType.create({ data: { name: "Excesso de Velocidade" } });
  const action = await prisma.actionType.create({ data: { name: "Advertência Verbal" } });
  const driver = await prisma.driver.create({ data: { name: "João da Silva", registration: "RE-1", departmentId: department.id } });
  return {
    admin,
    gestor,
    operador,
    tokens: { admin: tokenFor(admin), gestor: tokenFor(gestor), operador: tokenFor(operador) },
    departmentId: department.id,
    typeId: type.id,
    actionId: action.id,
    driverId: driver.id,
  };
}

export function deviationPayload(f: Fixture, overrides: Record<string, unknown> = {}) {
  return {
    title: "Excesso de velocidade na BR-101",
    plate: "abc1d23",
    owner: "CCO",
    priority: "ALTA",
    occurredAt: "2026-12-01",
    driverId: f.driverId,
    departmentId: f.departmentId,
    typeId: f.typeId,
    ...overrides,
  };
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
