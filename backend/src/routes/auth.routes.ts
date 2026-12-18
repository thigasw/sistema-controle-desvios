import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../utils/asyncHandler";
import { login, createUser, listUsers, updateUser, deactivateUser, changeOwnPassword } from "../services/authService";
import { requireAuth, requireRole } from "../middleware/auth";
import { idempotency } from "../middleware/idempotency";
import { loginRateLimit } from "../middleware/rateLimit";
import { ROLES, cuid, password } from "../validation/common";

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().max(254).pipe(z.email()),
  password: z.string().min(1).max(128),
});

router.post(
  "/login",
  loginRateLimit,
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    res.json(await login(email, password));
  }),
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  }),
);

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: password,
});

// Autoatendimento: qualquer usuário logado pode trocar a própria senha, desde que confirme a atual.
router.put(
  "/me/password",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
    await changeOwnPassword(req.user!.sub, currentPassword, newPassword);
    res.status(204).send();
  }),
);

// Gestão de usuários (CRUD) é restrita a ADMIN ("superadmin") — ver docs/BUSINESS_RULES.md.
const admin = [requireAuth, requireRole("ADMIN"), idempotency];

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().max(254).pipe(z.email()),
  password,
  role: z.enum(ROLES).default("OPERADOR"),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
  password: password.optional(),
});

const idParams = z.object({ id: cuid });

router.get(
  "/users",
  ...admin,
  asyncHandler(async (_req, res) => {
    res.json(await listUsers());
  }),
);

router.post(
  "/users",
  ...admin,
  asyncHandler(async (req, res) => {
    const data = createUserSchema.parse(req.body);
    res.status(201).json(await createUser(data, req.user!.sub));
  }),
);

router.put(
  "/users/:id",
  ...admin,
  asyncHandler(async (req, res) => {
    const { id } = idParams.parse(req.params);
    const data = updateUserSchema.parse(req.body);
    res.json(await updateUser(id, data, req.user!.sub));
  }),
);

router.delete(
  "/users/:id",
  ...admin,
  asyncHandler(async (req, res) => {
    const { id } = idParams.parse(req.params);
    await deactivateUser(id, req.user!.sub);
    res.status(204).send();
  }),
);

export default router;
