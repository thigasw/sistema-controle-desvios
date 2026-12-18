import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth } from "../middleware/auth";
import { idempotency } from "../middleware/idempotency";
import { upload } from "../middleware/upload";
import { AppError } from "../utils/AppError";
import { listDeviations, getDeviationById, createDeviation, updateDeviation, softDeleteDeviation } from "../services/deviationService";
import { importDeviations } from "../services/importService";
import { suggestClassification } from "../services/escalationService";
import { assertDeviationExists, attachFiles, getFileForDownload, deleteFile } from "../services/fileService";
import { PRIORITIES, STATUSES, cuid, intId, isoDate, optCuid, optStr, page, pageSize, yearMonth } from "../validation/common";

const router = Router();
router.use(requireAuth, idempotency);

const listQuery = z.object({
  departmentId: optCuid,
  driverId: optCuid,
  priority: z.enum(PRIORITIES).optional(),
  status: z.enum(STATUSES).optional(),
  typeId: optCuid,
  search: optStr(100),
  monthStart: yearMonth.optional(),
  monthEnd: yearMonth.optional(),
  page,
  pageSize,
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await listDeviations(listQuery.parse(req.query)));
  }),
);

// Precisa vir antes de "/:id" — senão o Express tentaria casar "suggest-action" como o :id numérico.
const suggestQuery = z.object({ driverId: optCuid, typeId: optCuid, excludeId: intId.optional() });

router.get(
  "/suggest-action",
  asyncHandler(async (req, res) => {
    const { driverId, typeId, excludeId } = suggestQuery.parse(req.query);
    if (!driverId || !typeId) return res.json(null);
    res.json(await suggestClassification(driverId, typeId, excludeId));
  }),
);

const idParams = z.object({ id: intId });

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = idParams.parse(req.params);
    res.json(await getDeviationById(id));
  }),
);

const deviationSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().max(5000).optional(),
  plate: z.string().trim().min(3).max(20),
  frota: z.string().max(50).optional(),
  sapId: z.string().max(50).optional(),
  owner: z.string().trim().min(1).max(120),
  priority: z.enum(PRIORITIES),
  status: z.enum(STATUSES).optional(),
  occurredAt: isoDate,
  driverId: cuid,
  departmentId: cuid,
  typeId: cuid,
  actionId: z.union([z.literal(""), cuid]).optional(),
});

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const data = deviationSchema.parse(req.body);
    res.status(201).json(await createDeviation(data, req.user!.sub));
  }),
);

router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = idParams.parse(req.params);
    const data = deviationSchema.partial().parse(req.body);
    res.json(await updateDeviation(id, data, req.user!.sub));
  }),
);

router.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = idParams.parse(req.params);
    await softDeleteDeviation(id, req.user!.sub);
    res.status(204).send();
  }),
);

// --- Anexos (arquivos de verdade em disco, não apenas metadados — corrige a versão legada) ---

router.post(
  "/:id/files",
  // Valida o ID e a existência do desvio ANTES de o multer gravar qualquer byte em disco.
  asyncHandler(async (req, _res, next) => {
    const { id } = idParams.parse(req.params);
    await assertDeviationExists(id);
    next();
  }),
  upload.array("files", 10),
  asyncHandler(async (req, res) => {
    const { id } = idParams.parse(req.params);
    const files = (req.files as Express.Multer.File[]) ?? [];
    res.status(201).json(await attachFiles(id, files, req.user!.sub));
  }),
);

const fileParams = z.object({ id: intId, fileId: cuid });

router.get(
  "/:id/files/:fileId/download",
  asyncHandler(async (req, res) => {
    const { id, fileId } = fileParams.parse(req.params);
    const { absolutePath, originalName } = await getFileForDownload(id, fileId);
    // Sempre como anexo (Content-Disposition: attachment) + nosniff via helmet: o navegador nunca
    // renderiza o arquivo inline, então um anexo malicioso não roda no contexto do sistema.
    res.download(absolutePath, originalName);
  }),
);

router.delete(
  "/:id/files/:fileId",
  asyncHandler(async (req, res) => {
    const { id, fileId } = fileParams.parse(req.params);
    await deleteFile(id, fileId, req.user!.sub);
    res.status(204).send();
  }),
);

// --- Importação de planilha (o parse do .xlsx/.csv acontece no front-end; aqui só valida e persiste) ---

const importRowSchema = z.object({
  date: isoDate,
  driverName: z.string().max(200),
  registration: z.string().max(50).optional(),
  plate: z.string().max(20),
  departmentName: z.string().max(200),
  typeName: z.string().max(200),
  priorityLabel: z.string().max(50).optional(),
  statusLabel: z.string().max(50).optional(),
  actionLabel: z.string().max(200).optional(),
  owner: z.string().max(120).optional(),
  title: z.string().max(200).optional(),
  description: z.string().max(5000).optional(),
});

const importSchema = z.object({
  rows: z.array(importRowSchema).min(1).max(5000),
  mode: z.enum(["append", "replace"]).default("append"),
});

router.post(
  "/import",
  asyncHandler(async (req, res) => {
    const { rows, mode } = importSchema.parse(req.body);
    // "replace" apaga (soft delete) toda a base de desvios — antes qualquer OPERADOR podia fazer
    // isso. Agora exige o mesmo nível de quem gerencia parâmetros.
    if (mode === "replace" && req.user!.role === "OPERADOR") {
      throw new AppError("Somente ADMIN ou GESTOR podem substituir toda a base na importação.", 403);
    }
    res.status(201).json(await importDeviations(rows, mode, req.user!.sub));
  }),
);

export default router;
