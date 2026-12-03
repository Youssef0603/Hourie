import { localized, operationPhrase as t } from '../../i18n/operations'
import type { Transfer, TransferEvent, TransferStatus } from './types'

export function transferStatusLabel(status: TransferStatus): string {
  return {
    requested: t('Demandé'),
    planned: t('Planifié'),
    in_transit: t('En transit'),
    received: t('Reçu'),
    refused: t('Refusé'),
    cancelled: t('Annulé'),
  }[status]
}

export function transferEventLabel(event: TransferEvent): string {
  if (event.action === 'departed' && event.details?.automatic) return t('Départ enregistré à l’arrivée (non confirmé)')
  return {
    requested: t('Demande enregistrée'),
    planned: t('Matériel choisi'),
    departed: t('Parti du chantier'),
    received: t('Reçu sur le chantier'),
    refused: t('Demande refusée'),
    cancelled: t('Transfert annulé'),
  }[event.action]
}

/** What the transfer moves: the chosen machine, or the type asked for while none is chosen. */
export function transferMachineLabel(transfer: Transfer): string {
  if (transfer.equipment) return [transfer.equipment.asset_code, transfer.equipment.brand].filter(Boolean).join(' · ')
  return transfer.category ? localized(`${transfer.category.name} (à choisir)`, `${transfer.category.name} (يُحدَّد لاحقًا)`) : '—'
}

export function today(): string {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}
