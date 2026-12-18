import { api } from "./client";

export async function getVehicleFrota(plate: string) {
  const { data } = await api.get<{ plate: string; frota: string | null }>(`/vehicles/${encodeURIComponent(plate)}`);
  return data;
}

export async function setVehicleFrota(plate: string, frota: string | null) {
  const { data } = await api.put<{ plate: string; frota: string | null }>(`/vehicles/${encodeURIComponent(plate)}`, { frota });
  return data;
}
