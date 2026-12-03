import { apiRequest, initializeCsrfProtection } from '../../shared/api/http'
import type { PaginatedResponse } from '../../shared/api/pagination'
import type { AvailableMachine, Transfer, TransferFilters } from './types'

export function listTransfers(page: number, filters: TransferFilters) {
  const params = new URLSearchParams({ page: String(page) })
  for (const [key, value] of Object.entries(filters)) if (value.trim()) params.set(key, value.trim())
  return apiRequest<PaginatedResponse<Transfer>>(`/api/v1/transfers?${params}`)
}

export async function fetchTransfer(id: number) {
  return (await apiRequest<{ data: Transfer }>(`/api/v1/transfers/${id}`)).data
}

async function post(path: string, body: Record<string, unknown>) {
  await initializeCsrfProtection()
  return (await apiRequest<{ data: Transfer }>(path, { method: 'POST', body: JSON.stringify(body) })).data
}

export type TransferRequestPayload = {
  requested_by_employee_id: number | null
  requested_by_name: string | null
  to_project_id: number
  to_location_id: number | null
  equipment_category_id: number
  needed_on: string | null
  notes: string | null
}

export const createTransfer = (payload: TransferRequestPayload) => post('/api/v1/transfers', payload)
export const planTransfer = (id: number, equipmentId: number, plannedOn: string | null) =>
  post(`/api/v1/transfers/${id}/plan`, { equipment_id: equipmentId, planned_on: plannedOn })
export const departTransfer = (id: number, payload: { departed_on: string; departure_reading: number | null; note: string | null }) =>
  post(`/api/v1/transfers/${id}/depart`, payload)
export const receiveTransfer = (id: number, payload: { arrived_on: string; arrival_reading: number | null; arrival_condition: 'ok' | 'damaged'; note: string | null }) =>
  post(`/api/v1/transfers/${id}/receive`, payload)
export const closeTransfer = (id: number, status: 'refused' | 'cancelled', reason: string) =>
  post(`/api/v1/transfers/${id}/close`, { status, reason })

export async function fetchAvailability(categoryId: number, transferId: number) {
  return (await apiRequest<{ data: AvailableMachine[] }>(`/api/v1/transfer-availability?equipment_category_id=${categoryId}&transfer_id=${transferId}`)).data
}
