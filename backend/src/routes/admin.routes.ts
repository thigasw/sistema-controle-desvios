import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth, requireRole } from "../middleware/auth";
import { resetOperationalData, resetParametersToDefault } from "../services/adminService";

const router = Router();
router.use(requireAuth, requireRole("ADMIN"));

// Ambos idempotentes por natureza: repetir o reset leva ao mesmo estado final.
router.post(
  "/reset-data",
  asyncHandler(async (req, res) => {
    res.json(await resetOperationalData(req.user!.sub));
  }),
);

router.post(
  "/reset-parameters",
  asyncHandler(async (req, res) => {
    await resetParametersToDefault(req.user!.sub);
    res.status(204).send();
  }),
);

export default router;
