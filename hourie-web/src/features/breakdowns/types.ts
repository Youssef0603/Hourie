import type { FuelMeterUnit, NamedReference } from '../equipment/types'

export type BreakdownStatus = 'reported' | 'in_progress' | 'repaired'

export type Breakdown = {
  id: number
  reference: string
  status: BreakdownStatus
  equipment: { id: number; asset_code: string; brand: string | null; model: string | null }
  meter_unit: FuelMeterUnit | null
  project: NamedReference | null
  reported_on: string
  reported_by: string | null
  description: string
  is_stopped: boolean
  days_stopped: number | null
  taken_by: NamedReference | null
  taken_on: string | null
  expected_on: string | null
  repaired_on: string | null
  /** Who did the repair, and who typed it in. */
  repairer: string | null
  closed_by: NamedReference | null
  repair_description: string | null
  cost: string | null
  photos: Array<{ id: number; stage: 'report' | 'repair'; original_name: string; url: string }>
}
