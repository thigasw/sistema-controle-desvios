import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth, requireRole } from "../middleware/auth";
import { idempotency } from "../middleware/idempotency";
import { CATEGORIES, createParameter, deactivateParameter, listParameters, setTypeDefaultPriority } from "../services/parameterService";
import { PRIORITIES, cuid } from "../validation/common";

const router = Router();
router.use(requireAuth, idempotency);

// A categoria vem da URL: um enum fechado (antes era um lookup num objeto, onde "constructor" ou
// "__proto__" resolviam para propriedades herdadas e derrubavam a rota com erro 500).
const categoryParams = z.object({ category: z.enum(CATEGORIES) });
const itemParams = categoryParams.extend({ id: cuid });

router.get(
  "/:category",
  asyncHandler(async (req, res) => {
    const { category } = categoryParams.parse(req.params);
    res.json(await listParameters(category));
  }),
);

const createSchema = z.object({ name: z.string().trim().min(2).max(200) });

// Qualquer usuário autenticado pode adicionar itens (decisão de negócio: o operador do CCO cadastra
// um contrato/tipo novo na hora). Remover e alterar a gravidade padrão é restrito a ADMIN/GESTOR.
router.post(
  "/:category",
  asyncHandler(async (req, res) => {
    const { category } = categoryParams.parse(req.params);
    const { name } = createSchema.parse(req.body);
    const { item, reactivated } = await createParameter(category, name, req.user!.sub);
    res.status(reactivated ? 200 : 201).json(item);
  }),
);

const priorityUpdateSchema = z.object({ defaultPriority: z.enum(PRIORITIES).nullable() });

// Gravidade padrão só existe para a categoria "types" (os outros parâmetros não governam
// classificação automática), por isso é uma rota dedicada em vez de genérica por categoria.
router.put(
  "/types/:id/default-priority",
  requireRole("ADMIN", "GESTOR"),
  asyncHandler(async (req, res) => {
    const { id } = z.object({ id: cuid }).parse(req.params);
    const { defaultPriority } = priorityUpdateSchema.parse(req.body);
    res.json(await setTypeDefaultPriority(id, defaultPriority, req.user!.sub));
  }),
);

router.delete(
  "/:category/:id",
  requireRole("ADMIN", "GESTOR"),
  asyncHandler(async (req, res) => {
    const { category, id } = itemParams.parse(req.params);
    await deactivateParameter(category, id, req.user!.sub);
    res.status(204).send();
  }),
);

export default router;
