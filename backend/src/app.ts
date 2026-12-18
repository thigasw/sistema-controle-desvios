import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env";
import { errorHandler } from "./middleware/errorHandler";
import { apiRateLimit } from "./middleware/rateLimit";

import authRoutes from "./routes/auth.routes";
import driverRoutes from "./routes/drivers.routes";
import deviationRoutes from "./routes/deviations.routes";
import parameterRoutes from "./routes/parameters.routes";
import dashboardRoutes from "./routes/dashboard.routes";
import settingsRoutes from "./routes/settings.routes";
import adminRoutes from "./routes/admin.routes";
import vehicleRoutes from "./routes/vehicles.routes";
import escalationRoutes from "./routes/escalation.routes";
import farolHistoryRoutes from "./routes/farolHistory.routes";

export const app = express();

app.disable("x-powered-by");
app.set("trust proxy", env.trustProxy);
// Headers de segurança (nosniff, frame-ancestors/X-Frame-Options, HSTS, CSP restritiva — a API só
// devolve JSON e downloads, nunca HTML, então a CSP padrão do helmet não atrapalha nada).
app.use(helmet());
app.use(cors({ origin: env.corsOrigin, credentials: true, exposedHeaders: ["Idempotent-Replayed"] }));
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => res.json({ status: "ok" }));

app.use("/api", apiRateLimit);
app.use("/api/auth", authRoutes);
app.use("/api/drivers", driverRoutes);
app.use("/api/deviations", deviationRoutes);
app.use("/api/parameters", parameterRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/vehicles", vehicleRoutes);
app.use("/api/escalation-rules", escalationRoutes);
app.use("/api/farol-history", farolHistoryRoutes);

app.use((_req, res) => res.status(404).json({ error: "Rota não encontrada." }));

// Deve ser o último middleware registrado (contrato do Express para error handlers).
app.use(errorHandler);
