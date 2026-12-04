import { useEffect, useState } from 'react'
import { localized, operationPhrase as t } from '../../../i18n/operations'
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner'
import { SearchField } from '../../../shared/components/SearchField'
import { formatDate } from '../../../shared/format'
import { fetchAvailability } from '../api'
import { today, transferStatusLabel } from '../transferDisplay'
import type { AvailableMachine, Transfer } from '../types'

function daysSince(date: string | null): number | null {
  if (!date) return null
  return Math.max(0, Math.round((Date.parse(today()) - Date.parse(date)) / 86_400_000))
}

/**
 * Where are the machines of this type? Each one with its site, whether it is
 * busy or already promised to another transfer, and its last fill-up, so the
 * logistics side calls the right site first.
 */
export function MachinePicker({
  transfer,
  saving,
  onPick,
  onCancel,
}: {
  transfer: Transfer
  saving: boolean
  onPick: (equipmentId: number, plannedOn: string | null) => void
  onCancel: () => void
}) {
  const [machines, setMachines] = useState<AvailableMachine[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<number | null>(transfer.equipment?.id ?? null)
  const [search, setSearch] = useState('')
  const [plannedOn, setPlannedOn] = useState(transfer.planned_on ?? transfer.needed_on ?? '')
  const categoryId = transfer.category?.id

  useEffect(() => {
    if (!categoryId) return
    let active = true
    fetchAvailability(categoryId, transfer.id)
      .then((items) => { if (active) setMachines(items) })
      .catch(() => { if (active) setError(t('Impossible de charger les machines.')) })
    return () => { active = false }
  }, [categoryId, transfer.id])

  // Free machines first, then busy ones, then those already promised or on the destination.
  const rank = (machine: AvailableMachine) => (blocked(machine) ? 2 : machine.usage_status === 'in_use' ? 1 : 0)
  const blocked = (machine: AvailableMachine) => Boolean(machine.is_broken_down) || machine.open_transfer !== null || machine.project?.id === transfer.to_project?.id
  const query = search.trim().toLocaleLowerCase('fr')
  const matches = (machine: AvailableMachine) => !query || [machine.asset_code, machine.brand, machine.model, machine.project?.name]
    .some((value) => value?.toLocaleLowerCase('fr').includes(query))
  const sorted = [...(machines ?? [])].filter(matches).sort((a, b) => rank(a) - rank(b) || (daysSince(b.last_filled_on) ?? 999) - (daysSince(a.last_filled_on) ?? 999))

  return (
    <div className="transfer-picker">
      <h3>{localized(`Où sont les ${transfer.category?.name ?? 'machines'} ?`, `أين توجد ${transfer.category?.name ?? 'المعدات'}؟`)}</h3>
      {error && <div className="form-alert" role="alert">{error}</div>}
      {machines !== null && machines.length > 0 && (
        <SearchField label={t('Rechercher une machine')} value={search} onChange={setSearch} placeholder={t('Code, marque ou chantier…')} />
      )}
      {machines === null && !error ? <LoadingSpinner compact label={t('Chargement…')} /> : sorted.length === 0 ? (
        <p className="transfer-muted">{query ? t('Aucune machine ne correspond à cette recherche.') : t('Aucune machine de ce type dans le parc.')}</p>
      ) : (
        <ul>
          {sorted.map((machine) => {
            const idle = daysSince(machine.last_filled_on)
            const isBlocked = blocked(machine)
            return (
              <li key={machine.id}>
                <label className={`${chosen === machine.id ? 'chosen' : ''}${isBlocked ? ' blocked' : ''}`}>
                  <input type="radio" name="transfer-machine" disabled={isBlocked} checked={chosen === machine.id} onChange={() => setChosen(machine.id)} />
                  <span className="transfer-picker-main">
                    <strong>{machine.asset_code}</strong>
                    <small>{[machine.brand, machine.model].filter(Boolean).join(' ') || '—'}</small>
                  </span>
                  <span className="transfer-picker-site">
                    <strong>{machine.project?.name ?? t('Sans chantier')}</strong>
                    <small>{idle === null ? t('aucun plein enregistré') : localized(`dernier plein il y a ${idle} j`, `آخر تعبئة منذ ${idle} يوم`)}</small>
                  </span>
                  <span className={`transfer-availability ${machine.is_broken_down ? 'broken' : machine.open_transfer ? 'promised' : machine.project?.id === transfer.to_project?.id ? 'here' : machine.usage_status === 'in_use' ? 'busy' : 'free'}`}>
                    {machine.is_broken_down ? t('En panne') : machine.open_transfer
                      ? localized(`${transferStatusLabel(machine.open_transfer.status)} · ${machine.open_transfer.reference}`, `${transferStatusLabel(machine.open_transfer.status)} · ${machine.open_transfer.reference}`)
                      : machine.project?.id === transfer.to_project?.id ? t('Déjà sur place')
                        : machine.usage_status === 'in_use' ? t('En utilisation') : t('Libre')}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      )}
      <div className="transfer-step-form">
        <label>
          <span>{t('Départ prévu le')}</span>
          <input type="date" value={plannedOn} onChange={(event) => setPlannedOn(event.target.value)} />
        </label>
        <div className="transfer-step-actions">
          <button type="button" className="secondary-button" onClick={onCancel}>{t('Annuler')}</button>
          <button type="button" className="primary-button" disabled={chosen === null || saving} onClick={() => chosen !== null && onPick(chosen, plannedOn || null)}>
            {saving ? <LoadingSpinner compact label={t('Enregistrement…')} /> : t('Planifier ce matériel')}
          </button>
        </div>
      </div>
      {formatDate(transfer.needed_on) && <p className="transfer-muted">{localized(`Demandé pour le ${formatDate(transfer.needed_on)}`, `مطلوب ليوم ${formatDate(transfer.needed_on)}`)}</p>}
    </div>
  )
}
