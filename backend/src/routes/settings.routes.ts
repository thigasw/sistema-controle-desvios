import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth, requireRole } from "../middleware/auth";
import { getSettings, updateSettings } from "../services/settingsService";

const router = Router();
router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json(await getSettings());
  }),
);

const weight = z.number().int().min(0).max(1000).optional();
const settingsSchema = z.object({
  slaDays: z.number().int().min(1).max(90).optional(),
  farolWeightCritica: weight,
  farolWeightAlta: weight,
  farolWeightMedia: weight,
  farolWeightBaixa: weight,
  farolCriticoThreshold: z.number().int().min(1).max(10_000).optional(),
  farolAtencaoThreshold: z.number().int().min(1).max(10_000).optional(),
  recommendationCritico: z.string().trim().min(1).max(2000).optional(),
  recommendationAtencao: z.string().trim().min(1).max(2000).optional(),
  recommendationNormal: z.string().trim().min(1).max(2000).optional(),
});

// Só ADMIN/GESTOR podem alterar os pesos do farol e o prazo de SLA — são regras sensíveis
// que afetam diretamente quem é classificado como condutor crítico.
router.put(
  "/",
  requireRole("ADMIN", "GESTOR"),
  asyncHandler(async (req, res) => {
    const data = settingsSchema.parse(req.body);
    res.json(await updateSettings(data, req.user!.sub));
  }),
);

export default router;
