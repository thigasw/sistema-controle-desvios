import axios from "axios";

export const api = axios.create({ baseURL: "/api" });

const TOKEN_KEY = "auth_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

// Chave de idempotência para uma "ação do usuário" (ex: uma sessão do formulário de novo desvio).
// Reutilizar a MESMA chave em todas as tentativas da mesma ação faz o backend devolver o resultado
// original em vez de criar um registro duplicado (clique duplo, retry após falha de rede, reenvio
// depois de erro no upload de anexos). Ver backend/src/middleware/idempotency.ts.
export function newIdempotencyKey() {
  return crypto.randomUUID();
}

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  // Todo POST sai com uma chave; telas que precisam de proteção entre tentativas passam a sua.
  if (config.method?.toLowerCase() === "post" && !config.headers["Idempotency-Key"]) {
    config.headers["Idempotency-Key"] = newIdempotencyKey();
  }
  return config;
});

// Sessão expirada/inválida: limpa o token e força novo login em qualquer tela.
api.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401) {
      setToken(null);
      if (!window.location.pathname.startsWith("/login")) {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  },
);

export function apiErrorMessage(error: unknown, fallback = "Ocorreu um erro inesperado.") {
  if (axios.isAxiosError(error)) {
    return (error.response?.data as { error?: string } | undefined)?.error ?? fallback;
  }
  return fallback;
}
