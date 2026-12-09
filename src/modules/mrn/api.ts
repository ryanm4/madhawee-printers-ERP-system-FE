import apiClient from "@/lib/axios-client";

export interface MRNItem {
  id?: number;
  item_id: number;
  item_name?: string;
  quantity: number | string;
  unit_of_measure?: string | null;
}

/** Material Requisition Note: a request for stock, issued later through an Issue Note */
export interface MRN {
  id: number;
  mrn_no: string;
  mrn_date: string;
  remarks: string | null;
  status: "PENDING" | "ISSUED";
  issue_note_id: number | null;
  created_by: string | null;
  created_on: string | null;
  updated_by: string | null;
  updated_on: string | null;
  items: MRNItem[];
}

export interface MRNPayload {
  mrn_date: string;
  remarks?: string;
  items: { item_id: number; quantity: number }[];
  created_by?: string;
  updated_by?: string;
}

const BASE = "/api/mrn";

export const mrnApi = {
  getAll: (status?: MRN["status"]) => apiClient.get<MRN[]>(BASE, { params: status ? { status } : undefined }),
  getById: (id: number | string) => apiClient.get<MRN>(`${BASE}/${id}`),
  nextNumber: () => apiClient.get<{ mrn_no: string }>(`${BASE}/next-number`),
  create: (data: MRNPayload) => apiClient.post<{ id: number; mrn_no: string }>(BASE, data),
  update: (id: number | string, data: MRNPayload) => apiClient.put(`${BASE}/${id}`, data),
  delete: (id: number | string) => apiClient.delete(`${BASE}/${id}`),
};
