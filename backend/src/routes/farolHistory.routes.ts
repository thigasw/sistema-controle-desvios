import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth } from "../middleware/auth";
import { getFarolRecurrence, listFarolEvents } from "../services/farolHistoryService";
import { isoDate, optCuid, optStr, page, pageSize } from "../validation/common";

const router = Router();
router.use(requireAuth);

const FAROL_LEVELS = ["NORMAL", "ATENCAO", "CRITICO"] as const;
const FAROL_REASONS = [
  "DESVIO_REGISTRADO",
  "TRATATIVA_CONCLUIDA",
  "DESVIO_REABERTO",
  "DESVIO_ALTERADO",
  "DESVIO_EXCLUIDO",
  "IMPORTACAO",
  "PARAMETROS",
] as const;

const baseQuery = z.object({
  departmentId: optCuid,
  search: optStr(100),
  dateStart: isoDate.optional(),
  dateEnd: isoDate.optional(),
});

// Ranking de reincidência de farol + resumo do período.
router.get(
  "/recurrence",
  asyncHandler(async (req, res) => {
    res.json(await getFarolRecurrence(baseQuery.parse(req.query)));
  }),
);

// Linha do tempo de mudanças (paginada, mais recente primeiro).
router.get(
  "/events",
  asyncHandler(async (req, res) => {
    const q = baseQuery
      .extend({ driverId: optCuid, toFarol: z.enum(FAROL_LEVELS).optional(), reason: z.enum(FAROL_REASONS).optional(), page, pageSize })
      .parse(req.query);
    res.json(await listFarolEvents(q));
  }),
);

export default router;
