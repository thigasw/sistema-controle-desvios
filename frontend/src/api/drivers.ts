import { api } from "./client";
import { Driver, DriverLite, Deviation, DriverStatus, DriverStatusFilter, Paginated } from "../types";

export async function listDrivers(params: { search?: string; departmentId?: string; status?: DriverStatusFilter; page?: number; pageSize?: number }) {
  const { data } = await api.get<Paginated<Driver>>("/drivers", { params });
  return data;
}

// Lista enxuta (sem paginação/farol) para preencher dropdowns de seleção de condutor.
export async function listAllDrivers() {
  const { data } = await api.get<DriverLite[]>("/drivers", { params: { all: "true" } });
  return data;
}

// Lista completa com farol/pontos (sem paginação) — usada para calcular o ranking de um condutor
// específico sobre a base inteira (ex: "#12 de 150" na tela de Histórico do Condutor).
export async function listAllDriversRanked() {
  const { data } = await api.get<Driver[]>("/drivers", { params: { ranking: "true" } });
  return data;
}

export async function getDriver(id: string) {
  const { data } = await api.get<Driver>(`/drivers/${id}`);
  return data;
}

export async function getDriverDeviations(id: string) {
  const { data } = await api.get<Deviation[]>(`/drivers/${id}/deviations`);
  return data;
}

export interface DriverInput {
  name: string;
  registration: string;
  departmentId: string;
  status?: DriverStatus;
  dismissedAt?: string | null; // "AAAA-MM-DD", só para DESLIGADO
}

export async function createDriver(payload: DriverInput, idempotencyKey?: string) {
  const { data } = await api.post<Driver>("/drivers", payload, idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : undefined);
  return data;
}

export async function updateDriver(id: string, payload: Partial<DriverInput>) {
  const { data } = await api.put<Driver>(`/drivers/${id}`, payload);
  return data;
}

export async function deleteDriver(id: string) {
  await api.delete(`/drivers/${id}`);
}
