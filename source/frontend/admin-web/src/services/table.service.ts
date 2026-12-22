import { apiWithToken } from '@/lib/api';
import { API_BASE_URL } from '@/lib/constants';
import type { Table, TableStatus } from '@/types/table';

interface ApiRes<T> { data: T }

export const tableService = {
  /**
   * Fetch all tables.
   *
   * Calls: `GET /tables`
   * The backend wraps the response in `ApiResponseDto.success(data)`,
   * which produces `{ success: true, data: [...] }`.
   * Our fetch wrapper (`apiWithToken`) returns the full JSON body,
   * so we access `res.data` to get the actual array.
   */
  async getAll(token?: string | null): Promise<Table[]> {
    const res = await apiWithToken(token).get<ApiRes<Table[]>>('/tables');
    return res.data;
  },

  async create(token: string | null | undefined, dto: { name: string; capacity: number; status?: TableStatus }): Promise<Table> {
    const res = await apiWithToken(token).post<ApiRes<Table>>('/tables', dto);
    return res.data;
  },

  async update(token: string | null | undefined, id: number, dto: { name?: string; capacity?: number; status?: TableStatus }): Promise<Table> {
    const res = await apiWithToken(token).patch<ApiRes<Table>>(`/tables/${id}`, dto);
    return res.data;
  },

  async toggleStatus(token: string | null | undefined, id: number): Promise<Table> {
    const res = await apiWithToken(token).patch<ApiRes<Table>>(`/tables/${id}/toggle-status`);
    return res.data;
  },

  async getQrPng(token: string | null, tableCode: string): Promise<Blob> {
    if (!token) {
      throw new Error('You must be signed in to load a table QR code.');
    }

    const response = await fetch(
      `${API_BASE_URL}/tables/${encodeURIComponent(tableCode)}/qr`,
      {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      },
    );

    if (!response.ok) {
      throw new Error(`Could not load table QR code (HTTP ${response.status}).`);
    }
    if (!response.headers.get('content-type')?.startsWith('image/png')) {
      throw new Error('The table QR endpoint did not return a PNG image.');
    }

    return response.blob();
  },

  /**
   * Delete a table.
   *
   * Calls: `DELETE /tables/:id`
   */
  async remove(token: string | null | undefined, id: number): Promise<void> {
    await apiWithToken(token).delete(`/tables/${id}`);
  },
};
