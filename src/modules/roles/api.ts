import { useEffect, useState } from "react";
import axios from "axios";
import apiClient from "@/lib/axios-client";
import { setToken } from "@/lib/auth";

/** A role as Settings → Roles shows it. Built-in roles have their key as id ("STORE_KEEPER"); custom ones "CUSTOM_…". */
export interface Role {
  id: string;
  builtIn: boolean;
  /** Everything but Super Admin can be edited; a built-in one keeps its name. */
  editable: boolean;
  /** A built-in role whose permissions were changed from the standard ones. */
  customized: boolean;
  name: string;
  description: string | null;
  permissions: string[];
  userCount: number;
}

/** The permissions the role editor draws its matrix from; owned by the backend. */
export interface PermissionCatalog {
  modules: { key: string; label: string; actions: string[] }[];
  extras: { key: string; label: string }[];
}

export interface RoleInput {
  name: string;
  description: string | null;
  permissions: string[];
}

const BASE = "/api/roles";

export const RoleApi = {
  catalog: async () => (await apiClient.get<PermissionCatalog>(`${BASE}/catalog`)).data,
  list: async () => (await apiClient.get<{ roles: Role[] }>(BASE)).data.roles,
  create: (input: RoleInput) => apiClient.post(BASE, input),
  update: (id: string, input: RoleInput) => apiClient.put(`${BASE}/${id}`, input),
  reset: (id: string) => apiClient.post(`${BASE}/${id}/reset`),
  delete: (id: string) => apiClient.delete(`${BASE}/${id}`),
};

/** Fetch a fresh access token so the signed-in user's own role changes apply straight away. */
export async function refreshSession() {
  const { data } = await axios.post("/api/auth/refresh", {}, { withCredentials: true });
  if (data?.accessToken) setToken(data.accessToken);
}

/** Roles for pickers and labels; empty until loaded (or if the user may not list them). */
export function useRoles() {
  const [roles, setRoles] = useState<Role[]>([]);
  useEffect(() => {
    RoleApi.list().then(setRoles).catch(() => setRoles([]));
  }, []);
  return roles;
}
