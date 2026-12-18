import { api } from "./client";
import { Priority } from "../types";

export type ParameterCategory = "departments" | "types" | "actions";

export interface ParameterItem {
  id: string;
  name: string;
  defaultPriority?: Priority | null;
}

export async function listParameters(category: ParameterCategory) {
  const { data } = await api.get<ParameterItem[]>(`/parameters/${category}`);
  return data;
}

export async function createParameter(category: ParameterCategory, name: string) {
  const { data } = await api.post(`/parameters/${category}`, { name });
  return data;
}

export async function removeParameter(category: ParameterCategory, id: string) {
  await api.delete(`/parameters/${category}/${id}`);
}

export async function updateTypeDefaultPriority(id: string, defaultPriority: Priority | null) {
  const { data } = await api.put<ParameterItem>(`/parameters/types/${id}/default-priority`, { defaultPriority });
  return data;
}
