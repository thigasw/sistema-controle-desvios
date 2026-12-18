import { DeviationStatus, DriverStatus, Priority, Farol, FarolLevel, FarolReason } from "../types";

// Fonte única de verdade para rótulos e cores de status/prioridade/farol.
// Na versão legada essa lógica estava copiada em ~5 lugares diferentes do app.js.

export const STATUS_LABEL: Record<DeviationStatus, string> = {
  ABERTO: "Aberto",
  EM_TRATATIVA: "Em Tratativa",
  FECHADO: "Fechado",
};

export const STATUS_BADGE_CLASS: Record<DeviationStatus, string> = {
  ABERTO: "bg-red-100 text-red-800",
  EM_TRATATIVA: "bg-amber-100 text-amber-800",
  FECHADO: "bg-emerald-100 text-emerald-800",
};

// Rótulos exibidos ao usuário — propositalmente diferentes dos nomes do enum (BAIXA/MEDIA/
// ALTA/CRITICA), que continuam fixos no banco/backend e não são editáveis via Parâmetros
// (ver docs/BUSINESS_RULES.md seção 2.3). Trocar aqui só muda o texto mostrado, não o valor.
export const PRIORITY_LABEL: Record<Priority, string> = {
  BAIXA: "Leve",
  MEDIA: "Médio",
  ALTA: "Grave",
  CRITICA: "Gravíssimo",
};

export const PRIORITY_BADGE_CLASS: Record<Priority, string> = {
  BAIXA: "bg-blue-100 text-blue-800",
  MEDIA: "bg-amber-100 text-amber-800",
  ALTA: "bg-orange-100 text-orange-800",
  CRITICA: "bg-red-100 text-red-700",
};

export const FAROL_BADGE_CLASS: Record<Farol, string> = {
  Crítico: "bg-red-500 text-white",
  Atenção: "bg-amber-400 text-brand-darker",
  Normal: "bg-emerald-500 text-white",
};

// A data do desvio é data de calendário guardada como meia-noite UTC: exibir em UTC. Formatar no
// fuso do navegador (UTC-3) mostraria o dia anterior.
export function formatDate(iso: string | null | undefined) {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

/** Data de hoje (fuso do navegador) em "AAAA-MM-DD". toISOString() daria o dia seguinte após as 21h. */
export function todayIsoDate(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatPercent(value: number) {
  return `${value.toFixed(1).replace(".", ",")}%`;
}

export function deviationCodeFallback(id: number) {
  return `DEV-${id}`;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const DRIVER_STATUS_LABEL: Record<DriverStatus, string> = {
  ATIVO: "Ativo",
  EM_RECICLAGEM: "Em Reciclagem",
  AFASTADO: "Afastado",
  INATIVO: "Inativo",
  DESLIGADO: "Desligado",
};

export const DRIVER_STATUS_BADGE_CLASS: Record<DriverStatus, string> = {
  ATIVO: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  EM_RECICLAGEM: "bg-blue-50 text-blue-700 border border-blue-200",
  AFASTADO: "bg-amber-50 text-amber-800 border border-amber-200",
  INATIVO: "bg-gray-100 text-gray-600 border border-gray-200",
  DESLIGADO: "bg-gray-700 text-white border border-gray-700",
};

/** "Desligado em 05/12/2026" (ou só "Desligado" se a data faltar). */
export function dismissedLabel(dismissedAt: string | null | undefined) {
  return dismissedAt ? `Desligado em ${formatDate(dismissedAt)}` : "Desligado";
}

export const FAROL_LEVEL_TO_FAROL: Record<FarolLevel, Farol> = { NORMAL: "Normal", ATENCAO: "Atenção", CRITICO: "Crítico" };

export const FAROL_REASON_LABEL: Record<FarolReason, string> = {
  DESVIO_REGISTRADO: "Desvio registrado",
  TRATATIVA_CONCLUIDA: "Tratativa concluída",
  DESVIO_REABERTO: "Desvio reaberto",
  DESVIO_ALTERADO: "Desvio alterado",
  DESVIO_EXCLUIDO: "Desvio excluído",
  IMPORTACAO: "Importação de planilha",
  PARAMETROS: "Regras do farol alteradas",
};

// Eventos do histórico são instantes (não datas de calendário): exibidos no fuso do navegador.
export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
export function formatEventDate(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR");
}
