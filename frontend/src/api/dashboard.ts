import { api } from "./client";
import { DashboardData, Priority } from "../types";

export interface DashboardFilters {
  departmentId?: string;
  priority?: Priority;
  typeId?: string;
  dateStart?: string; // "YYYY-MM-DD"
  dateEnd?: string; // "YYYY-MM-DD"
}

export async function getDashboard(filters: DashboardFilters = {}) {
  const { data } = await api.get<DashboardData>("/dashboard", { params: filters });
  return data;
}
