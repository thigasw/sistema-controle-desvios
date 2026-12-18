import { api } from "./client";
import { FarolEvent, FarolLevel, FarolReason, FarolRecurrence, Paginated } from "../types";

export interface FarolHistoryFilters {
  search?: string;
  departmentId?: string;
  dateStart?: string;
  dateEnd?: string;
}

export async function getFarolRecurrence(filters: FarolHistoryFilters) {
  const { data } = await api.get<FarolRecurrence>("/farol-history/recurrence", { params: filters });
  return data;
}

export async function listFarolEvents(filters: FarolHistoryFilters & { toFarol?: FarolLevel; reason?: FarolReason; page?: number; pageSize?: number }) {
  const { data } = await api.get<Paginated<FarolEvent>>("/farol-history/events", { params: filters });
  return data;
}

export async function getDriverFarolHistory(driverId: string) {
  const { data } = await api.get<FarolEvent[]>(`/drivers/${driverId}/farol-history`);
  return data;
}
