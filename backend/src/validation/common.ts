import { z } from "zod";

// Schemas compartilhados de validação de entrada. TODO dado vindo de req.params / req.query /
// req.body passa por zod antes de chegar à camada de serviço — tipos errados (ex: ?priority=XYZ,
// ?search[]=a&search[]=b, /deviations/abc) viram 422 em vez de erros 500 do Prisma.

export const PRIORITIES = ["BAIXA", "MEDIA", "ALTA", "CRITICA"] as const;
export const STATUSES = ["ABERTO", "EM_TRATATIVA", "FECHADO"] as const;
export const DRIVER_STATUSES = ["ATIVO", "EM_RECICLAGEM", "AFASTADO", "INATIVO", "DESLIGADO"] as const;
// Filtro da lista: um status específico ou "NAO_DESLIGADO" (todos que ainda estão na empresa).
export const DRIVER_STATUS_FILTERS = [...DRIVER_STATUSES, "NAO_DESLIGADO"] as const;
export const ROLES = ["ADMIN", "GESTOR", "OPERADOR"] as const;

// ID numérico (Deviation.id é autoincrement).
export const intId = z.coerce.number().int().positive().max(2_147_483_647);
// IDs cuid das demais tabelas — formato restrito, sem caracteres especiais.
export const cuid = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "ID inválido");

// Query string: string única (rejeita arrays) e vazia vira undefined.
export const optStr = (max = 200) =>
  z
    .string()
    .max(max)
    .optional()
    .transform((v) => (v === "" ? undefined : v));

export const optCuid = z
  .union([z.literal(""), cuid])
  .optional()
  .transform((v) => (v === "" ? undefined : v));

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data no formato AAAA-MM-DD")
  // Rejeita datas que passam no formato mas não existem (2026-13-45, 2026-02-30).
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Data inexistente");
export const yearMonth = z.string().regex(/^\d{4}-\d{2}$/, "Mês no formato AAAA-MM");

export const page = z.coerce.number().int().min(1).max(100_000).optional();
export const pageSize = z.coerce.number().int().min(1).max(100).optional();

export const password = z.string().min(8, "A senha deve ter pelo menos 8 caracteres").max(128);
