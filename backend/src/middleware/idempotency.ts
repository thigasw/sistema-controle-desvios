import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../utils/AppError";

const KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

// Respostas transitórias não são memorizadas: o cliente deve poder repetir a mesma chave e ter
// uma nova tentativa de verdade (conflito de concorrência, rate limit, erro de servidor).
function isTransient(status: number) {
  return status >= 500 || status === 409 || status === 429;
}

function hashRequest(req: Request) {
  return crypto
    .createHash("sha256")
    .update(`${req.method} ${req.baseUrl}${req.path}\n${JSON.stringify(req.body ?? {})}`)
    .digest("hex");
}

// Idempotência para POST (os únicos métodos não idempotentes por natureza; PUT e DELETE já são
// idempotentes nesta API). Protocolo (mesmo modelo do Stripe / IETF draft "Idempotency-Key"):
//  - O cliente manda `Idempotency-Key: <uuid>` — a mesma chave em todas as tentativas da mesma ação.
//  - 1ª requisição: reserva a chave (INSERT com PK [userId, key] — a unicidade é garantida pelo
//    banco, não por um "SELECT e depois INSERT", então duas requisições simultâneas nunca passam
//    juntas) e executa normalmente; a resposta é gravada.
//  - Repetições: devolvem a resposta gravada (header `Idempotent-Replayed: true`), sem reexecutar.
//  - Mesma chave com corpo diferente → 422; chave ainda em processamento → 409.
// Precisa rodar DEPOIS de requireAuth (a chave é escopada por usuário).
export async function idempotency(req: Request, res: Response, next: NextFunction) {
  try {
    if (req.method !== "POST") return next();
    const key = req.header("Idempotency-Key");
    if (!key) return next();
    if (!KEY_PATTERN.test(key)) throw new AppError("Header Idempotency-Key inválido (8-128 caracteres: letras, números, - ou _).", 400);
    if (!req.user) return next();

    const userId = req.user.sub;
    const requestHash = hashRequest(req);

    // Limpeza oportunista das chaves expiradas (índice em createdAt — barato).
    await prisma.idempotencyKey.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - IDEMPOTENCY_TTL_MS) } } });

    try {
      await prisma.idempotencyKey.create({
        data: { userId, key, method: req.method, path: `${req.baseUrl}${req.path}`, requestHash },
      });
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;

      const existing = await prisma.idempotencyKey.findUnique({ where: { userId_key: { userId, key } } });
      if (!existing) throw new AppError("Requisição idêntica em processamento. Tente novamente.", 409);
      if (existing.requestHash !== requestHash) {
        throw new AppError("Idempotency-Key já usada com uma requisição diferente.", 422);
      }
      if (existing.statusCode === null) {
        throw new AppError("Uma requisição idêntica ainda está em processamento.", 409);
      }
      res.setHeader("Idempotent-Replayed", "true");
      if (existing.responseBody === null) return res.status(existing.statusCode).end();
      return res.status(existing.statusCode).json(existing.responseBody);
    }

    // Captura o corpo enviado via res.json e grava o resultado no momento em que o handler
    // responde (res.end) — mesmo que o cliente já tenha desconectado, o trabalho foi feito e a
    // próxima tentativa precisa receber esse resultado, não executar de novo.
    let captured: unknown = null;
    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      captured = body;
      return originalJson(body);
    };

    let persisted = false;
    const originalEnd = res.end.bind(res) as (...args: unknown[]) => Response;
    res.end = ((...args: unknown[]) => {
      if (!persisted) {
        persisted = true;
        const status = res.statusCode;
        const where = { userId_key: { userId, key } };
        const op = isTransient(status)
          ? prisma.idempotencyKey.delete({ where })
          : prisma.idempotencyKey.update({
              where,
              data: { statusCode: status, responseBody: (captured ?? Prisma.JsonNull) as Prisma.InputJsonValue },
            });
        // Só libera a resposta depois de gravar a chave: quando o cliente recebe a resposta, uma
        // repetição já encontra o resultado registrado (sem janela de "em processamento").
        op.catch((e) => console.error("Falha ao registrar Idempotency-Key:", e)).finally(() => originalEnd(...args));
        return res;
      }
      return originalEnd(...args);
    }) as Response["end"];

    next();
  } catch (err) {
    next(err);
  }
}
