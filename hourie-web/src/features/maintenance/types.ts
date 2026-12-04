import type { EquipmentSummary, FuelMeterUnit } from '../equipment/types'

/** The next service of a machine, by date and by counter. */
export type MaintenanceSchedule = {
  status: 'overdue' | 'due_soon' | 'ok'
  last_maintenance_date: string
  next_maintenance_date: string | null
  days_until_due: number | null
  meter_unit: FuelMeterUnit | null
  next_counter: number | null
  current_counter: number | null
  counter_remaining: number | null
}

export type MaintenanceWarning = MaintenanceSchedule & { equipment: EquipmentSummary }

export type MaintenanceWarningsResponse = {
  data: MaintenanceWarning[]
  summary: { overdue: number; due_soon: number; total: number; horizon_days: number; horizon_km: number; horizon_hours: number }
}
