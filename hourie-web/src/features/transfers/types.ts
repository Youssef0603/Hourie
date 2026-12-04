import type { NamedReference } from '../equipment/types'

export type TransferStatus = 'requested' | 'planned' | 'in_transit' | 'received' | 'refused' | 'cancelled'

export type TransferEvent = {
  id: number
  action: 'requested' | 'planned' | 'departed' | 'received' | 'refused' | 'cancelled'
  actor: NamedReference | null
  details: Record<string, string | number | boolean | null> | null
  occurred_at: string
}

export type Transfer = {
  id: number
  reference: string
  status: TransferStatus
  category: { id: number; code: string; name: string } | null
  equipment: { id: number; asset_code: string; brand: string | null; model: string | null; category_code: string | null } | null
  meter_unit: 'km' | 'hours' | null
  from_project: NamedReference | null
  to_project: NamedReference | null
  to_location: NamedReference | null
  requested_by: string | null
  requested_by_employee_id: number | null
  needed_on: string | null
  planned_on: string | null
  departed_on: string | null
  departure_reading: string | null
  departure_confirmed: boolean
  arrived_on: string | null
  arrival_reading: string | null
  arrival_condition: 'ok' | 'damaged' | null
  notes: string | null
  closing_note: string | null
  created_by: NamedReference | null
  created_at: string | null
  events?: TransferEvent[]
}

/** A machine of the requested type, where it is and whether it is free. */
export type AvailableMachine = {
  id: number
  asset_code: string
  brand: string | null
  model: string | null
  condition: string | null
  usage_status: 'in_use' | 'not_in_use' | null
  project: NamedReference | null
  location: string | null
  last_filled_on: string | null
  is_broken_down?: boolean
  open_transfer: { id: number; reference: string; status: TransferStatus } | null
}

export type TransferFilters = {
  status: TransferStatus | 'open' | ''
  equipment_id: string
  project_id: string
  search: string
}
