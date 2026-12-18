import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth } from "../middleware/auth";
import { getDashboard } from "../services/dashboardService";
import { PRIORITIES, isoDate, optCuid } from "../validation/common";

const router = Router();
router.use(requireAuth);

const dashboardQuery = z.object({
  departmentId: optCuid,
  priority: z.enum(PRIORITIES).optional(),
  typeId: optCuid,
  dateStart: isoDate.optional(),
  dateEnd: isoDate.optional(),
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await getDashboard(dashboardQuery.parse(req.query)));
  }),
);

export default router;
