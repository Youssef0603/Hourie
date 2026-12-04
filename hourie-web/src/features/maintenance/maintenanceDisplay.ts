import { localized, operationPhrase as t } from '../../i18n/operations'
import { formatAmount } from '../../shared/format'
import type { MaintenanceSchedule } from './types'

const unitLabel = (schedule: MaintenanceSchedule) => (schedule.meter_unit === 'km' ? 'km' : 'h')

export function maintenanceStatusLabel(status: MaintenanceSchedule['status']): string {
  return { overdue: t('En retard'), due_soon: t('À prévoir'), ok: t('À jour') }[status]
}

/** "Reste 300 km" or "Dépassé de 300 km"; null without a counter to compare. */
export function counterRemainingLabel(schedule: MaintenanceSchedule): string | null {
  const remaining = schedule.counter_remaining
  if (remaining === null) return null
  const value = `${formatAmount(Math.abs(remaining))} ${unitLabel(schedule)}`
  return remaining > 0 ? localized(`Reste ${value}`, `متبقٍّ ${value}`) : localized(`Dépassé de ${value}`, `تجاوز بـ ${value}`)
}

export function daysRemainingLabel(schedule: MaintenanceSchedule): string | null {
  const days = schedule.days_until_due
  if (days === null) return null
  if (days === 0) return t('Aujourd’hui')
  return days > 0 ? localized(`Dans ${days} j`, `خلال ${days} يوم`) : localized(`En retard de ${-days} j`, `متأخرة ${-days} يوم`)
}

export function counterTargetLabel(schedule: MaintenanceSchedule): string | null {
  if (schedule.next_counter === null) return null
  return `${formatAmount(schedule.next_counter)} ${unitLabel(schedule)}`
}

export function currentCounterLabel(schedule: MaintenanceSchedule): string | null {
  if (schedule.current_counter === null) return null
  return `${formatAmount(schedule.current_counter)} ${unitLabel(schedule)}`
}
