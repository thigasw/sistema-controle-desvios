import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth } from "../middleware/auth";
import { idempotency } from "../middleware/idempotency";
import {
  listDrivers,
  listAllDriversLite,
  listAllDriversRanked,
  getDriverById,
  getDriverDeviations,
  createDriver,
  updateDriver,
  softDeleteDriver,
} from "../services/driverService";
import { getDriverFarolHistory } from "../services/farolHistoryService";
import { DRIVER_STATUSES, DRIVER_STATUS_FILTERS, cuid, isoDate, optCuid, optStr, page, pageSize } from "../validation/common";

const router = Router();
router.use(requireAuth, idempotency);

const listQuery = z.object({
  all: z.enum(["true", "false"]).optional(),
  ranking: z.enum(["true", "false"]).optional(),
  search: optStr(100),
  departmentId: optCuid,
  status: z.enum(DRIVER_STATUS_FILTERS).optional(),
  page,
  pageSize,
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const q = listQuery.parse(req.query);
    if (q.all === "true") return res.json(await listAllDriversLite());
    if (q.ranking === "true") return res.json(await listAllDriversRanked({ search: q.search, departmentId: q.departmentId, status: q.status }));
    res.json(await listDrivers(q));
  }),
);

const idParams = z.object({ id: cuid });

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = idParams.parse(req.params);
    res.json(await getDriverById(id));
  }),
);

router.get(
  "/:id/deviations",
  asyncHandler(async (req, res) => {
    const { id } = idParams.parse(req.params);
    res.json(await getDriverDeviations(id));
  }),
);

// Evolução de farol/pontos do condutor, em ordem cronológica.
router.get(
  "/:id/farol-history",
  asyncHandler(async (req, res) => {
    const { id } = idParams.parse(req.params);
    res.json(await getDriverFarolHistory(id));
  }),
);

const driverSchema = z.object({
  name: z.string().trim().min(2).max(200),
  registration: z.string().trim().min(1).max(50),
  departmentId: cuid,
  status: z.enum(DRIVER_STATUSES).optional(),
  // Só vale com status DESLIGADO; sem ela, o desligamento fica com a data de hoje.
  dismissedAt: isoDate.nullable().optional(),
});

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const data = driverSchema.parse(req.body);
    res.status(201).json(await createDriver(data, req.user!.sub));
  }),
);

router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = idParams.parse(req.params);
    const data = driverSchema.partial().parse(req.body);
    res.json(await updateDriver(id, data, req.user!.sub));
  }),
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = idParams.parse(req.params);
    await softDeleteDriver(id, req.user!.sub);
    res.status(204).send();
  }),
);

export default router;
