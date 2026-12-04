import { ApiError } from '../../shared/api/http'
import { localized, operationPhrase as t } from '../../i18n/operations'
import type { Breakdown, BreakdownStatus } from './types'

export function breakdownStatusLabel(status: BreakdownStatus): string {
  return { reported: t('Signalée'), in_progress: t('Prise en charge'), repaired: t('Réparée') }[status]
}

export const breakdownStatusClass: Record<BreakdownStatus, string> = { reported: 'expired', in_progress: 'soon', repaired: 'active' }

export function stoppedLabel(breakdown: Breakdown): string {
  if (breakdown.days_stopped === null) return t('La machine fonctionne encore')
  const days = breakdown.days_stopped
  return breakdown.status === 'repaired'
    ? localized(`Arrêtée ${days} j`, `توقفت ${days} يوم`)
    : localized(`À l’arrêt depuis ${days} j`, `متوقفة منذ ${days} يوم`)
}

export function breakdownError(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? Object.values(caught.errors)[0]?.[0] ?? fallback : fallback
}

export function today(): string {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}
