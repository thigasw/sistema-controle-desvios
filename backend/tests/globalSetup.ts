import { execSync } from "child_process";

export default function setup() {
  const url = process.env.DATABASE_URL ?? "";
  const dbName = new URL(url).pathname.replace(/^\//, "");
  if (!dbName.endsWith("_test")) {
    throw new Error(`Recusando rodar testes no banco "${dbName}": o nome precisa terminar em "_test".`);
  }
  // Cria o banco (se preciso) e aplica todas as migrations — o mesmo caminho de um deploy real.
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
}
