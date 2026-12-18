import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth, requireRole } from "../middleware/auth";
import { listEscalationRules, replaceEscalationRules } from "../services/escalationService";
import { PRIORITIES, cuid } from "../validation/common";

const router = Router();
router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json(await listEscalationRules());
  }),
);

const rulesSchema = z
  .array(
    z.object({
      priority: z.enum(PRIORITIES),
      ordinal: z.number().int().min(1).max(50),
      actionId: cuid,
    }),
  )
  .max(200);

// Substitui a escada inteira a cada salvamento (apaga tudo e recria, numa transação) — PUT
// idempotente, e a lista é pequena o bastante (algumas dezenas de linhas no máximo).
router.put(
  "/",
  requireRole("ADMIN", "GESTOR"),
  asyncHandler(async (req, res) => {
    const rules = rulesSchema.parse(req.body);
    res.json(await replaceEscalationRules(rules, req.user!.sub));
  }),
);

export default router;
