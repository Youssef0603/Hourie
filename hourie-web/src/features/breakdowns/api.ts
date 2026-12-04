import { apiRequest, initializeCsrfProtection } from '../../shared/api/http'
import type { PaginatedResponse } from '../../shared/api/pagination'
import type { Breakdown } from './types'

export function listBreakdowns(page: number, filters: Record<string, string>) {
  const params = new URLSearchParams({ page: String(page) })
  for (const [key, value] of Object.entries(filters)) if (value.trim()) params.set(key, value.trim())
  return apiRequest<PaginatedResponse<Breakdown>>(`/api/v1/breakdowns?${params}`)
}

export async function fetchBreakdown(id: number) {
  return (await apiRequest<{ data: Breakdown }>(`/api/v1/breakdowns/${id}`)).data
}

export async function fetchBreakdownEquipment() {
  return (await apiRequest<{ data: Array<{ id: number; label: string }> }>('/api/v1/breakdown-equipment-options')).data
}

function form(values: Record<string, string>, photos: File[]) {
  const body = new FormData()
  for (const [key, value] of Object.entries(values)) if (value !== '') body.append(key, value)
  for (const photo of photos) body.append('photos[]', photo)
  return body
}

async function post(path: string, body: BodyInit) {
  await initializeCsrfProtection()
  return (await apiRequest<{ data: Breakdown }>(path, { method: 'POST', body })).data
}

export const reportBreakdown = (equipmentId: number, values: Record<string, string>, photos: File[]) =>
  post(`/api/v1/equipment/${equipmentId}/breakdowns`, form(values, photos))
export const takeBreakdown = (id: number, expectedOn: string) =>
  post(`/api/v1/breakdowns/${id}/take`, form({ expected_on: expectedOn }, []))
export const repairBreakdown = (id: number, values: Record<string, string>, photos: File[]) =>
  post(`/api/v1/breakdowns/${id}/repair`, form(values, photos))
