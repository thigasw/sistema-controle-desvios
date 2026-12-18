import { api } from "./client";
import { AuthUser, ManagedUser, Role } from "../types";

export async function loginRequest(email: string, password: string) {
  const { data } = await api.post<{ token: string; user: AuthUser }>("/auth/login", { email, password });
  return data;
}

export async function createUserRequest(payload: { name: string; email: string; password: string; role: Role }) {
  const { data } = await api.post("/auth/users", payload);
  return data;
}

export async function listUsersRequest() {
  const { data } = await api.get<ManagedUser[]>("/auth/users");
  return data;
}

export async function updateUserRequest(id: string, payload: Partial<{ name: string; role: Role; active: boolean; password: string }>) {
  const { data } = await api.put<ManagedUser>(`/auth/users/${id}`, payload);
  return data;
}

export async function deactivateUserRequest(id: string) {
  await api.delete(`/auth/users/${id}`);
}

export async function changeOwnPasswordRequest(currentPassword: string, newPassword: string) {
  await api.put("/auth/me/password", { currentPassword, newPassword });
}
