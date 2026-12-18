import os from "os";
import path from "path";
import { defineConfig } from "vitest/config";
import "dotenv/config";

// Banco de testes: TEST_DATABASE_URL, ou o DATABASE_URL do .env com o nome do banco trocado por
// "<nome>_test". Os testes APAGAM tudo a cada caso — o globalSetup recusa rodar se o nome do banco
// não terminar em "_test", para nunca tocar no banco de desenvolvimento (que tem dados reais).
function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://desvios:dev_password_troque@localhost:5433/desvios");
  url.pathname = `${url.pathname.replace(/_test$/, "")}_test`;
  return url.toString();
}

const TEST_ENV = {
  NODE_ENV: "test",
  DATABASE_URL: testDatabaseUrl(),
  JWT_SECRET: "test-secret-0123456789abcdef0123456789abcdef",
  UPLOAD_DIR: path.join(os.tmpdir(), "desvios-test-uploads"),
};
// Vale também para o processo principal (onde roda o globalSetup), não só para os workers.
Object.assign(process.env, TEST_ENV);

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["tests/globalSetup.ts"],
    // Os testes de integração compartilham o mesmo banco — rodam em série, um arquivo por vez.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: TEST_ENV,
  },
});
