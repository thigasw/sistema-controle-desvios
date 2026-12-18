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
export async function downloadDeviationFile(deviationId: number, fileId: string, fileName: string) {
  const { data } = await api.get(`/deviations/${deviationId}/files/${fileId}/download`, {
    responseType: "blob",
  });
  const url = URL.createObjectURL(data as Blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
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
