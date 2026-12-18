import { api } from "./client";
import { Settings } from "../types";

export async function getSettings() {
  const { data } = await api.get<Settings>("/settings");
  return data;
}

export async function updateSettings(payload: Partial<Settings>) {
  const { data } = await api.put<Settings>("/settings", payload);
  return data;
}
