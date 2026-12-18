import { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { MulterError } from "multer";
import { ZodError } from "zod";
import { AppError } from "../utils/AppError";

// Traduz erros conhecidos do Prisma em respostas HTTP corretas. Antes, uma violação de chave única
// (dois cadastros simultâneos com o mesmo e-mail), uma FK inexistente (driverId inválido) ou um
// registro já removido viravam "500 Erro interno" — agora viram 409/400/404 com mensagem clara.
function fromPrisma(err: Prisma.PrismaClientKnownRequestError): AppError | null {
  switch (err.code) {
    case "P2002":
      return new AppError("Já existe um registro com estes dados.", 409);
    case "P2003":
      return new AppError("Referência inválida: um dos registros relacionados não existe.", 400);
    case "P2025":
      return new AppError("Registro não encontrado.", 404);
    case "P2034":
      return new AppError("Conflito de concorrência. Tente novamente.", 409);
    default:
      return null;
  }
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(422).json({ error: "Dados inválidos", details: err.flatten() });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ error: err.message, details: err.details });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = fromPrisma(err);
    if (mapped) return res.status(mapped.statusCode).json({ error: mapped.message });
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    return res.status(400).json({ error: "Parâmetros inválidos." });
  }

  if (err instanceof MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return res.status(status).json({ error: err.code === "LIMIT_FILE_SIZE" ? "Arquivo excede o tamanho máximo (15MB)." : "Upload inválido." });
  }

  // JSON malformado no corpo (body-parser) — não é erro do servidor.
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ error: "JSON inválido no corpo da requisição." });
  }
  if ((err as { type?: string })?.type === "entity.too.large") {
    return res.status(413).json({ error: "Corpo da requisição muito grande." });
  }

  // Detalhes do erro só no log do servidor — nunca na resposta (evita vazar stack/SQL/estrutura).
  console.error(err);
  return res.status(500).json({ error: "Erro interno no servidor" });
}
