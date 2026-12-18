import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { Role } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { AppError } from "../utils/AppError";

export interface AuthPayload {
  sub: string;
  name: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

// Valida o JWT E confere o usuário no banco a cada requisição. Sem essa segunda checagem, um
// usuário desativado (ou rebaixado de ADMIN para OPERADOR) continuaria com os poderes antigos até o
// token expirar (8h). O papel usado na autorização é sempre o atual do banco, nunca o do token.
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return next(new AppError("Não autenticado. Faça login novamente.", 401));
  }

  let payload: AuthPayload;
  try {
    // Algoritmo fixo: impede ataques de troca de algoritmo ("alg": "none" / confusão HS/RS).
    payload = jwt.verify(header.slice("Bearer ".length), env.jwtSecret, { algorithms: ["HS256"] }) as AuthPayload;
  } catch {
    return next(new AppError("Sessão inválida ou expirada. Faça login novamente.", 401));
  }

  prisma.user
    .findUnique({ where: { id: payload.sub }, select: { id: true, name: true, role: true, active: true } })
    .then((user) => {
      if (!user || !user.active) throw new AppError("Sessão inválida ou expirada. Faça login novamente.", 401);
      req.user = { sub: user.id, name: user.name, role: user.role };
      next();
    })
    .catch(next);
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError("Você não tem permissão para executar esta ação.", 403));
    }
    next();
  };
}
