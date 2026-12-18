import { api } from "./client";
import { Deviation, DeviationFile, Priority, DeviationStatus, Paginated } from "../types";

export interface DeviationFilters {
  departmentId?: string;
  driverId?: string;
  priority?: Priority;
  status?: DeviationStatus;
  typeId?: string;
  search?: string;
  monthStart?: string;
  monthEnd?: string;
  page?: number;
  pageSize?: number;
}

export async function listDeviations(filters: DeviationFilters = {}) {
  const { data } = await api.get<Paginated<Deviation>>("/deviations", { params: filters });
  return data;
}

export async function getDeviation(id: number) {
  const { data } = await api.get<Deviation>(`/deviations/${id}`);
  return data;
}

export interface DeviationInput {
  title: string;
  description?: string;
  plate: string;
  frota?: string;
  sapId?: string;
  owner: string;
  priority: Priority;
  status?: DeviationStatus;
  occurredAt: string;
  driverId: string;
  departmentId: string;
  typeId: string;
  actionId?: string;
}

const withKey = (idempotencyKey?: string) => (idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : undefined);

export async function createDeviation(payload: DeviationInput, idempotencyKey?: string) {
  const { data } = await api.post<Deviation>("/deviations", payload, withKey(idempotencyKey));
  return data;
}

export async function updateDeviation(id: number, payload: Partial<DeviationInput>) {
  const { data } = await api.put<Deviation>(`/deviations/${id}`, payload);
  return data;
}

export async function deleteDeviation(id: number) {
  await api.delete(`/deviations/${id}`);
}

export async function uploadDeviationFiles(id: number, files: File[]) {
  const form = new FormData();
  files.forEach((f) => form.append("files", f));
  const { data } = await api.post<DeviationFile[]>(`/deviations/${id}/files`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

// A rota de download exige o header Authorization (Bearer), então não pode ser um <a href> simples
// (o browser não enviaria o token). Buscamos o arquivo via axios e disparamos o "save" manualmente.
async function fetchFileBlob(deviationId: number, fileId: string) {
  const { data } = await api.get(`/deviations/${deviationId}/files/${fileId}/download`, { responseType: "blob" });
  return data as Blob;
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function downloadDeviationFile(deviationId: number, fileId: string, fileName: string) {
  saveBlob(await fetchFileBlob(deviationId, fileId), fileName);
}

// Tipos que o navegador consegue exibir. O tipo do arquivo aberto vem SEMPRE desta lista, pela
// extensão — nunca do conteúdo nem do que o servidor/uploader informou. Assim um arquivo
// disfarçado (ex: HTML renomeado para .png) é tratado como imagem e nunca roda como página
// dentro do sistema. Nada aqui é HTML/SVG/JS; o resto (Office, ZIP, HEIC...) continua baixando.
const PREVIEW_TYPES: Record<string, { mime: string; kind: "image" | "pdf" | "text" | "video" | "audio" }> = {
  jpg: { mime: "image/jpeg", kind: "image" },
  jpeg: { mime: "image/jpeg", kind: "image" },
  png: { mime: "image/png", kind: "image" },
  gif: { mime: "image/gif", kind: "image" },
  webp: { mime: "image/webp", kind: "image" },
  bmp: { mime: "image/bmp", kind: "image" },
  pdf: { mime: "application/pdf", kind: "pdf" },
  txt: { mime: "text/plain;charset=utf-8", kind: "text" },
  csv: { mime: "text/plain;charset=utf-8", kind: "text" },
  mp4: { mime: "video/mp4", kind: "video" },
  webm: { mime: "video/webm", kind: "video" },
  mov: { mime: "video/mp4", kind: "video" },
  mp3: { mime: "audio/mpeg", kind: "audio" },
  wav: { mime: "audio/wav", kind: "audio" },
  ogg: { mime: "audio/ogg", kind: "audio" },
  m4a: { mime: "audio/mp4", kind: "audio" },
};

function previewType(fileName: string) {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return PREVIEW_TYPES[ext];
}

export function canPreviewFile(fileName: string) {
  return Boolean(previewType(fileName));
}

// Abre o anexo numa aba nova (com o nome do arquivo no título). A aba é aberta ANTES de buscar o
// arquivo, ainda dentro do clique — aberta depois do await, o bloqueador de pop-ups a barraria.
// Tipos que o navegador não exibe são baixados normalmente.
export async function openDeviationFile(deviationId: number, fileId: string, fileName: string) {
  const type = previewType(fileName);
  if (!type) return downloadDeviationFile(deviationId, fileId, fileName);

  const win = window.open("", "_blank");
  if (win) {
    win.document.title = fileName;
    win.document.body.style.cssText = "margin:0;background:#1f2933;color:#e5e7eb;font:14px sans-serif;display:flex;align-items:center;justify-content:center;height:100vh";
    win.document.body.textContent = "Carregando arquivo...";
  }

  let blob: Blob;
  try {
    blob = await fetchFileBlob(deviationId, fileId);
  } catch (err) {
    win?.close();
    throw err;
  }
  const url = URL.createObjectURL(new Blob([blob], { type: type.mime }));

  if (!win) {
    // Pop-up bloqueado: abre na própria aba seria perder a tela; baixa o arquivo como antes.
    URL.revokeObjectURL(url);
    return saveBlob(blob, fileName);
  }

  const doc = win.document;
  doc.body.textContent = "";
  let el: HTMLElement;
  if (type.kind === "image") {
    const img = doc.createElement("img");
    img.src = url;
    img.alt = fileName;
    img.style.cssText = "max-width:100%;max-height:100vh;object-fit:contain";
    el = img;
  } else if (type.kind === "video" || type.kind === "audio") {
    const media = doc.createElement(type.kind);
    media.src = url;
    media.controls = true;
    media.style.cssText = "max-width:100%;max-height:100vh";
    el = media;
  } else {
    const frame = doc.createElement("iframe");
    frame.src = url;
    frame.title = fileName;
    frame.style.cssText = "border:0;width:100vw;height:100vh;background:#fff";
    el = frame;
  }
  doc.body.appendChild(el);
  // Libera a memória quando a aba for fechada.
  win.addEventListener("beforeunload", () => URL.revokeObjectURL(url));
}

export async function deleteDeviationFile(deviationId: number, fileId: string) {
  await api.delete(`/deviations/${deviationId}/files/${fileId}`);
}

export interface ImportRowPayload {
  date: string;
  driverName: string;
  registration?: string;
  plate: string;
  departmentName: string;
  typeName: string;
  priorityLabel?: string;
  statusLabel?: string;
  actionLabel?: string;
  owner?: string;
  title?: string;
  description?: string;
}

export async function importDeviations(rows: ImportRowPayload[], mode: "append" | "replace", idempotencyKey?: string) {
  const { data } = await api.post<{ imported: number; skipped: number; newDrivers: number }>(
    "/deviations/import",
    { rows, mode },
    withKey(idempotencyKey),
  );
  return data;
}
