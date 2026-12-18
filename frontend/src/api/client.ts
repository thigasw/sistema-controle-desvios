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
//
// crypto.randomUUID() só existe em "contexto seguro" (HTTPS ou localhost). Acessando o servidor por
// http://IP-da-rede ele é undefined e quebrava TODO POST — inclusive o login — antes de sair do
// navegador. crypto.getRandomValues() existe em qualquer contexto e gera um UUID v4 equivalente.
export function newIdempotencyKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // versão 4
  b[8] = (b[8] & 0x3f) | 0x80; // variante RFC 4122
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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
    // Sem resposta = o pedido não chegou ao servidor (rede, servidor fora do ar): não é culpa do
    // que o usuário digitou, então não mostra a mensagem genérica (ex: "verifique suas credenciais").
    if (!error.response) return "Não foi possível conectar ao servidor. Verifique a rede e tente novamente.";
    return (error.response.data as { error?: string } | undefined)?.error ?? fallback;
  }
  // Erro de programação no próprio navegador: registra para diagnóstico (F12 → Console).
  console.error(error);
  return fallback;
}
