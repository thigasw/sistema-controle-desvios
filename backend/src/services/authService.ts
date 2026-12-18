import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Prisma, Role } from "@prisma/client";
import { prisma, withTransaction } from "../lib/prisma";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { logAudit } from "./auditService";

const BCRYPT_ROUNDS = 10;
// Hash de uma senha aleatória, usado só para gastar o mesmo tempo de um bcrypt.compare real quando
// o e-mail não existe. Sem isso, "e-mail inexistente" responde em ~1ms e "senha errada" em ~70ms —
// a diferença de tempo revelaria quais e-mails estão cadastrados (enumeração de usuários).
const DUMMY_HASH = bcrypt.hashSync(`dummy-${Date.now()}-${Math.random()}`, BCRYPT_ROUNDS);

const normalizeEmail = (email: string) => email.trim().toLowerCase();
const publicUser = { id: true, name: true, email: true, role: true, active: true } as const;

export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.active || !valid) {
    throw new AppError("E-mail ou senha inválidos.", 401);
  }

  const token = jwt.sign({ sub: user.id, name: user.name, role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
    algorithm: "HS256",
  } as jwt.SignOptions);

  await logAudit({ action: "LOGIN", entity: "User", entityId: user.id, userId: user.id });

  return {
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  };
}

export async function createUser(params: { name: string; email: string; password: string; role: Role }, actorId?: string) {
  const email = normalizeEmail(params.email);
  const passwordHash = await bcrypt.hash(params.password, BCRYPT_ROUNDS);
  // Sem "SELECT e depois INSERT": a unicidade do e-mail é garantida pelo índice UNIQUE do banco.
  // Dois cadastros simultâneos com o mesmo e-mail → um vence, o outro recebe 409 (P2002).
  try {
    return await withTransaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: params.name.trim(), email, passwordHash, role: params.role },
        select: publicUser,
      });
      await logAudit({ action: "CREATE", entity: "User", entityId: user.id, userId: actorId, metadata: { role: user.role } }, tx);
      return user;
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("Já existe um usuário cadastrado com este e-mail.", 409);
    }
    throw err;
  }
}

export async function listUsers() {
  return prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: { ...publicUser, createdAt: true },
  });
}

// Impede o sistema de ficar sem nenhum ADMIN ativo (ninguém mais conseguiria gerenciar usuários).
// Roda dentro de uma transação SERIALIZABLE: sem isso, dois ADMINs rebaixando um ao outro ao mesmo
// tempo passariam os dois na checagem e o sistema ficaria sem administrador.
async function assertNotLastAdmin(tx: Prisma.TransactionClient, targetId: string) {
  const remaining = await tx.user.count({ where: { role: "ADMIN", active: true, id: { not: targetId } } });
  if (remaining === 0) throw new AppError("Não é possível remover ou rebaixar o último administrador ativo.", 409);
}

export async function updateUser(
  id: string,
  data: Partial<{ name: string; role: Role; active: boolean; password: string }>,
  actorId?: string,
) {
  const passwordHash = data.password ? await bcrypt.hash(data.password, BCRYPT_ROUNDS) : undefined;

  return withTransaction(
    async (tx) => {
      const existing = await tx.user.findUnique({ where: { id } });
      if (!existing) throw new AppError("Usuário não encontrado.", 404);

      const losesAdmin =
        existing.role === "ADMIN" && existing.active && ((data.role && data.role !== "ADMIN") || data.active === false);
      if (losesAdmin) await assertNotLastAdmin(tx, id);

      const user = await tx.user.update({
        where: { id },
        data: { name: data.name?.trim(), role: data.role, active: data.active, passwordHash },
        select: publicUser,
      });
      // Nunca grava a senha (nem o hash) na auditoria — só quais campos mudaram.
      await logAudit(
        {
          action: "UPDATE",
          entity: "User",
          entityId: id,
          userId: actorId,
          metadata: { fields: Object.keys(data).filter((k) => data[k as keyof typeof data] !== undefined) },
        },
        tx,
      );
      return user;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

// Autoatendimento: o próprio usuário troca a senha, exigindo confirmar a senha atual — diferente
// de updateUser (que é só para ADMIN editar qualquer usuário sem precisar saber a senha antiga).
export async function changeOwnPassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError("Usuário não encontrado.", 404);

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) throw new AppError("Senha atual incorreta.", 401);

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await withTransaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    await logAudit({ action: "UPDATE", entity: "User", entityId: userId, userId, metadata: { fields: ["password"] } }, tx);
  });
}

// Remoção lógica: nunca apaga o usuário de verdade (teria que lidar com as referências dele em
// AuditLog), só desativa o login — consistente com o soft delete usado no resto do sistema.
// Idempotente: desativar um usuário já inativo responde sucesso sem nova auditoria.
export async function deactivateUser(id: string, requestingUserId: string) {
  if (id === requestingUserId) {
    throw new AppError("Você não pode remover o próprio usuário enquanto está logado com ele.", 400);
  }
  await withTransaction(
    async (tx) => {
      const existing = await tx.user.findUnique({ where: { id } });
      if (!existing) throw new AppError("Usuário não encontrado.", 404);
      if (!existing.active) return;
      if (existing.role === "ADMIN") await assertNotLastAdmin(tx, id);

      await tx.user.update({ where: { id }, data: { active: false } });
      await logAudit({ action: "DELETE", entity: "User", entityId: id, userId: requestingUserId }, tx);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
