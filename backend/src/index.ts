import { app } from "./app";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";

const server = app.listen(env.port, () => {
  console.log(`API do Sistema de Desvios rodando em http://localhost:${env.port}`);
});

// Desligamento gracioso: para de aceitar conexões, deixa as requisições em andamento (e suas
// transações) terminarem, e só então fecha o pool do banco — sem transações cortadas no meio.
function shutdown(signal: string) {
  console.log(`${signal} recebido, encerrando...`);
  server.close(() => {
    prisma.$disconnect().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 15_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
