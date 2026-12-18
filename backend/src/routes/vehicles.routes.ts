import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth } from "../middleware/auth";
import { getVehicleFrota, setVehicleFrota, normalizePlate } from "../services/vehicleService";

const router = Router();
router.use(requireAuth);

const plateParams = z.object({ plate: z.string().trim().min(1).max(20) });

router.get(
  "/:plate",
  asyncHandler(async (req, res) => {
    const { plate } = plateParams.parse(req.params);
    res.json({ plate: normalizePlate(plate), frota: await getVehicleFrota(plate) });
  }),
);

const frotaSchema = z.object({ frota: z.string().trim().max(50).nullable() });

// PUT idempotente: gravar a mesma frota duas vezes não altera nada (nem gera auditoria).
router.put(
  "/:plate",
  asyncHandler(async (req, res) => {
    const { plate } = plateParams.parse(req.params);
    const { frota } = frotaSchema.parse(req.body);
    const saved = await setVehicleFrota(plate, frota, req.user!.sub);
    res.json({ plate: normalizePlate(plate), frota: saved });
  }),
);

export default router;
