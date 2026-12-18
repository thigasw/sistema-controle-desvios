import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  return value;
}

const nodeEnv = process.env.NODE_ENV ?? "development";
const jwtSecret = required("JWT_SECRET");

// Um segredo curto (ou o valor de exemplo do .env.example) permite forjar tokens por força bruta
// offline. Em produção isso é erro fatal; em desenvolvimento só um aviso, para não travar o setup.
const weakSecret = jwtSecret.length < 32 || jwtSecret.startsWith("troque-este-valor");
if (weakSecret) {
  const msg = "JWT_SECRET fraco: use uma string aleatória com pelo menos 32 caracteres (ex: `openssl rand -hex 32`).";
  if (nodeEnv === "production") throw new Error(msg);
  if (nodeEnv !== "test") console.warn(`[aviso] ${msg}`);
}

export const env = {
  nodeEnv,
  databaseUrl: required("DATABASE_URL"),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "8h",
  port: Number(process.env.PORT ?? 3001),
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  uploadDir: process.env.UPLOAD_DIR ?? "uploads",
  // Atrás de proxy reverso (nginx, load balancer), defina TRUST_PROXY=1 para o rate limit enxergar
  // o IP real do cliente em vez do IP do proxy.
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : 0,
};
