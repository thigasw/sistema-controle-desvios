import { api } from "./client";

export async function resetOperationalDataRequest() {
  const { data } = await api.post<{ deviationsRemoved: number; driversRemoved: number }>("/admin/reset-data");
  return data;
}

export async function resetParametersRequest() {
  await api.post("/admin/reset-parameters");
}
