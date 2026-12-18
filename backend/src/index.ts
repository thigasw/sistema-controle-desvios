import { app } from "./app";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { rebuildFarolHistoryIfEmpty } from "./services/farolHistoryService";

// Primeira subida com o histórico de farol: reconstrói a evolução dos condutores já cadastrados.
// Roda ANTES de a API aceitar requisições — assim nenhuma operação grava histórico no meio da
// reconstrução. Nas próximas subidas a tabela já tem dados e isto é instantâneo. Uma falha aqui
// não impede a API de subir (o histórico só ficaria sem o passado), então é registrada e segue.
async function prepare() {
  try {
    const r = await rebuildFarolHistoryIfEmpty();
    if (r.rebuilt) console.log(`Histórico de farol reconstruído: ${r.events} eventos.`);
  } catch (err) {
    console.error("Falha ao reconstruir o histórico de farol:", err);
  }
}

let server: ReturnType<typeof app.listen> | undefined;
prepare().then(() => {
  server = app.listen(env.port, () => {
    console.log(`API do Sistema de Desvios rodando em http://localhost:${env.port}`);
  });
});

// Desligamento gracioso: para de aceitar conexões, deixa as requisições em andamento (e suas
// transações) terminarem, e só então fecha o pool do banco — sem transações cortadas no meio.
function shutdown(signal: string) {
  console.log(`${signal} recebido, encerrando...`);
  if (!server) process.exit(0);
  server.close(() => {
    prisma.$disconnect().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 15_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
