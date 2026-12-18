import rateLimit from "express-rate-limit";
import { env } from "../config/env";

// Nos testes automatizados todas as requisições vêm do mesmo IP em milissegundos — o limite global
// é desligado lá (o de login continua ativo, pois tem teste próprio).
const isTest = env.nodeEnv === "test";

// Só no /auth/login: limita tentativas de senha por IP sem incomodar o uso normal do resto da API.
// 10 tentativas a cada 15 min é generoso o bastante pra um usuário real errar a senha algumas vezes,
// mas inviabiliza um brute-force simples.
export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // só conta tentativas com senha errada — login certo nunca é limitado
  message: { error: "Muitas tentativas de login. Aguarde alguns minutos antes de tentar de novo." },
});

// Teto geral por IP para toda a API: protege contra abuso/scraping e loops de cliente com bug.
// 600 req/min cobre com folga um operador navegando no painel (cada tela faz poucas chamadas).
export const apiRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTest,
  message: { error: "Muitas requisições. Aguarde um instante e tente novamente." },
});
