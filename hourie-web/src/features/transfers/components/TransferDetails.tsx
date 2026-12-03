import { useState } from 'react'
import { localized, operationPhrase as t } from '../../../i18n/operations'
import { ApiError } from '../../../shared/api/http'
import { ActionIcon } from '../../../shared/components/ActionIcon'
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner'
import { formatAmount, formatDate, formatDateTime } from '../../../shared/format'
import { closeTransfer, departTransfer, planTransfer, receiveTransfer } from '../api'
import { today, transferEventLabel, transferMachineLabel, transferStatusLabel } from '../transferDisplay'
import type { Transfer } from '../types'
import { MachinePicker } from './MachinePicker'

type Step = 'pick' | 'depart' | 'receive' | 'refuse' | 'cancel' | null

function errorText(caught: unknown) {
  return caught instanceof ApiError ? Object.values(caught.errors)[0]?.[0] ?? caught.message : t('Impossible d’enregistrer cette étape.')
}

function reading(value: string | null, unit: Transfer['meter_unit']) {
  if (value === null) return null
  return `${formatAmount(value)} ${unit === 'km' ? 'km' : 'h'}`
}

/** One transfer: where it goes, what happened so far, and the next step to record. */
export function TransferDetails({
  transfer,
  canManage,
  onClose,
  onChanged,
  onOpenEquipment,
}: {
  transfer: Transfer
  canManage: boolean
  onClose: () => void
  onChanged: (transfer: Transfer) => void
  onOpenEquipment?: (equipmentId: number) => void
}) {
  const [step, setStep] = useState<Step>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const status = transfer.status
  const unitLabel = transfer.meter_unit === 'km' ? t('Kilométrage (km)') : t('Compteur horaire (h)')

  async function run(action: () => Promise<Transfer>) {
    setSaving(true)
    setError(null)
    try {
      onChanged(await action())
      setStep(null)
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="detail-backdrop" onMouseDown={onClose}>
      <aside className="detail-panel insurance-side-panel transfer-panel" role="dialog" aria-modal="true" aria-label={transfer.reference} onMouseDown={(event) => event.stopPropagation()}>
        <header className="detail-header">
          <div>
            <p className="section-label">{t('Transfert')} · {transfer.reference}</p>
            <h2>{transferMachineLabel(transfer)}</h2>
            <p><em className={`transfer-status ${status}`}>{transferStatusLabel(status)}</em></p>
          </div>
          <button type="button" aria-label={t('Fermer')} onClick={onClose}><ActionIcon name="close" /></button>
        </header>

        <div className="detail-content insurance-side-content">
          {canManage && step === null && ['requested', 'planned', 'in_transit'].includes(status) && (
            <div className="detail-primary-actions transfer-next">
              {status === 'requested' && <>
                <button type="button" className="primary-button" onClick={() => setStep('pick')}>{t('Choisir le matériel')}</button>
                <button type="button" className="secondary-button" onClick={() => setStep('refuse')}>{t('Refuser')}</button>
              </>}
              {status === 'planned' && <>
                <button type="button" className="primary-button" onClick={() => setStep('depart')}>{t('Il est parti')}</button>
                <button type="button" className="secondary-button" onClick={() => setStep('receive')}>{t('Il est arrivé')}</button>
                <button type="button" className="secondary-button" onClick={() => setStep('pick')}>{t('Changer de matériel')}</button>
                <button type="button" className="secondary-button" onClick={() => setStep('cancel')}>{t('Annuler le transfert')}</button>
              </>}
              {status === 'in_transit' && <button type="button" className="primary-button" onClick={() => setStep('receive')}>{t('Il est arrivé')}</button>}
            </div>
          )}
          {error && <div className="form-alert" role="alert">{error}</div>}

          <div className="transfer-route">
            <div><small>{t('De')}</small><strong>{transfer.from_project?.name ?? (transfer.equipment ? t('Sans chantier') : t('À choisir'))}</strong></div>
            <ActionIcon name="transfer" />
            <div><small>{t('Vers')}</small><strong>{transfer.to_project?.name ?? '—'}</strong>{transfer.to_location && <small>{transfer.to_location.name}</small>}</div>
          </div>


          {step === 'pick' && (
            <MachinePicker transfer={transfer} saving={saving} onCancel={() => setStep(null)} onPick={(equipmentId, plannedOn) => void run(() => planTransfer(transfer.id, equipmentId, plannedOn))} />
          )}
          {step === 'depart' && (
            <StepForm
              title={t('Départ du chantier')}
              dateLabel={t('Parti le')}
              unitLabel={unitLabel}
              minDate={(transfer.created_at ?? '').slice(0, 10) || undefined}
              allowFuture
              saving={saving}
              submitLabel={t('Confirmer le départ')}
              onCancel={() => setStep(null)}
              onSubmit={({ date, reading: value, note }) => void run(() => departTransfer(transfer.id, { departed_on: date, departure_reading: value, note }))}
            />
          )}
          {step === 'receive' && (
            <StepForm
              title={t('Arrivée sur le chantier')}
              dateLabel={t('Arrivé le')}
              unitLabel={unitLabel}
              withCondition
              minDate={(transfer.departed_on ?? transfer.created_at ?? '').slice(0, 10) || undefined}
              allowFuture
              saving={saving}
              submitLabel={t('Confirmer l’arrivée')}
              notice={status === 'planned' ? t('Le départ n’a pas été confirmé : il sera enregistré à cette date, marqué non confirmé.') : null}
              onCancel={() => setStep(null)}
              onSubmit={({ date, reading: value, note, condition }) => void run(() => receiveTransfer(transfer.id, { arrived_on: date, arrival_reading: value, arrival_condition: condition, note }))}
            />
          )}
          {(step === 'refuse' || step === 'cancel') && (
            <ReasonForm
              title={step === 'refuse' ? t('Refuser la demande') : t('Annuler le transfert')}
              saving={saving}
              onCancel={() => setStep(null)}
              onSubmit={(reason) => void run(() => closeTransfer(transfer.id, step === 'refuse' ? 'refused' : 'cancelled', reason))}
            />
          )}

          {transfer.closing_note && (
            <div className="transfer-closed">
              <small>{status === 'refused' ? t('Motif du refus') : t('Motif de l’annulation')}</small>
              <p>{transfer.closing_note}</p>
            </div>
          )}

          <section>
            <h3><ActionIcon name="identification" />{t('Détails')}</h3>
            <dl>
              <div><dt>{t('Demandé par')}</dt><dd>{transfer.requested_by ?? '—'}</dd></div>
              <div><dt>{t('Pour le')}</dt><dd>{formatDate(transfer.needed_on) || '—'}</dd></div>
              <div><dt>{t('Matériel')}</dt><dd>{transfer.equipment && onOpenEquipment
                ? <button type="button" className="text-link-button" onClick={() => onOpenEquipment(transfer.equipment!.id)}>{transferMachineLabel(transfer)}</button>
                : transferMachineLabel(transfer)}</dd></div>
              <div><dt>{t('Départ prévu le')}</dt><dd>{formatDate(transfer.planned_on) || '—'}</dd></div>
              <div><dt>{t('Parti le')}</dt><dd>{transfer.departed_on
                ? <>{formatDate(transfer.departed_on)}{!transfer.departure_confirmed && <em className="transfer-flag">{t('non confirmé')}</em>}{reading(transfer.departure_reading, transfer.meter_unit) && <small> · {reading(transfer.departure_reading, transfer.meter_unit)}</small>}</>
                : '—'}</dd></div>
              <div><dt>{t('Arrivé le')}</dt><dd>{transfer.arrived_on
                ? <>{formatDate(transfer.arrived_on)}{transfer.arrival_condition === 'damaged' ? <em className="transfer-flag">{t('dommage')}</em> : <em className="transfer-flag ok">{t('bon état')}</em>}{reading(transfer.arrival_reading, transfer.meter_unit) && <small> · {reading(transfer.arrival_reading, transfer.meter_unit)}</small>}</>
                : '—'}</dd></div>
            </dl>
            {transfer.notes && <p className="transfer-notes">{transfer.notes}</p>}
          </section>

          <section>
            <h3><ActionIcon name="history" />{t('Étapes')}</h3>
            <ol className="transfer-timeline">
              {(transfer.events ?? []).map((event) => (
                <li key={event.id} className={event.action}>
                  <strong>{transferEventLabel(event)}</strong>
                  {eventFacts(event, transfer) && <span className="transfer-timeline-facts">{eventFacts(event, transfer)}</span>}
                  <small>{localized(`Saisi le ${formatDateTime(event.occurred_at)} par ${event.actor?.name ?? 'le système'}`, `أُدخل في ${formatDateTime(event.occurred_at)} بواسطة ${event.actor?.name ?? 'النظام'}`)}</small>
                  {typeof event.details?.note === 'string' && <p>{event.details.note}</p>}
                  {typeof event.details?.reason === 'string' && <p>{event.details.reason}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </aside>
    </div>
  )
}

/** What actually happened at a step, with its real date (not the day it was typed in). */
function eventFacts(event: NonNullable<Transfer['events']>[number], transfer: Transfer): string | null {
  const parts: Array<string | null> = []
  if (event.action === 'requested') {
    parts.push(transfer.requested_by ? localized(`Par ${transfer.requested_by}`, `من ${transfer.requested_by}`) : null)
    parts.push(transfer.needed_on ? localized(`pour le ${formatDate(transfer.needed_on)}`, `ليوم ${formatDate(transfer.needed_on)}`) : null)
  }
  if (event.action === 'planned') {
    parts.push(typeof event.details?.equipment === 'string' ? event.details.equipment : null)
    parts.push(typeof event.details?.planned_on === 'string' ? localized(`départ prévu le ${formatDate(event.details.planned_on)}`, `المغادرة المقررة ${formatDate(event.details.planned_on)}`) : null)
  }
  if (event.action === 'departed' && transfer.departed_on) {
    parts.push(localized(`Le ${formatDate(transfer.departed_on)}`, `يوم ${formatDate(transfer.departed_on)}`))
    parts.push(reading(transfer.departure_reading, transfer.meter_unit))
  }
  if (event.action === 'received' && transfer.arrived_on) {
    parts.push(localized(`Le ${formatDate(transfer.arrived_on)}`, `يوم ${formatDate(transfer.arrived_on)}`))
    parts.push(transfer.arrival_condition === 'damaged' ? t('dommage constaté') : t('en bon état'))
    parts.push(reading(transfer.arrival_reading, transfer.meter_unit))
  }
  const text = parts.filter(Boolean).join(' · ')
  return text || null
}

function StepForm({
  title,
  dateLabel,
  unitLabel,
  withCondition = false,
  minDate,
  allowFuture = false,
  notice = null,
  saving,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  title: string
  dateLabel: string
  unitLabel: string
  withCondition?: boolean
  /** Earliest date allowed (the departure, for an arrival). */
  minDate?: string
  allowFuture?: boolean
  notice?: string | null
  saving: boolean
  submitLabel: string
  onCancel: () => void
  onSubmit: (values: { date: string; reading: number | null; note: string | null; condition: 'ok' | 'damaged' }) => void
}) {
  const [date, setDate] = useState(minDate && minDate > today() ? minDate : today())
  const [value, setValue] = useState('')
  const [condition, setCondition] = useState<'ok' | 'damaged'>('ok')
  const [note, setNote] = useState('')

  return (
    <form className="transfer-step-form" onSubmit={(event) => { event.preventDefault(); onSubmit({ date, reading: value === '' ? null : Number(value), note: note.trim() || null, condition }) }}>
      <h3>{title}</h3>
      {notice && <p className="transfer-muted">{notice}</p>}
      <div className="maintenance-form-grid">
        <label><span>{dateLabel}</span><input required type="date" min={minDate} max={allowFuture ? undefined : today()} value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label><span>{unitLabel}</span><input type="number" min="0" step="0.01" inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} /></label>
        {withCondition && (
          <fieldset className="field-wide transfer-condition">
            <legend>{t('État à l’arrivée')}</legend>
            <label><input type="radio" name="arrival-condition" checked={condition === 'ok'} onChange={() => setCondition('ok')} /><span>{t('Reçu en bon état')}</span></label>
            <label><input type="radio" name="arrival-condition" checked={condition === 'damaged'} onChange={() => setCondition('damaged')} /><span>{t('Dommage constaté')}</span></label>
          </fieldset>
        )}
        <label className="field-wide">
          <span>{condition === 'damaged' ? t('Quel dommage ?') : t('Note (ex. reçu par WhatsApp)')}</span>
          <textarea maxLength={1000} rows={2} required={condition === 'damaged'} value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
      </div>
      <div className="transfer-step-actions">
        <button type="button" className="secondary-button" onClick={onCancel}>{t('Annuler')}</button>
        <button type="submit" className="primary-button" disabled={saving}>{saving ? <LoadingSpinner compact label={t('Enregistrement…')} /> : submitLabel}</button>
      </div>
    </form>
  )
}

function ReasonForm({ title, saving, onCancel, onSubmit }: { title: string; saving: boolean; onCancel: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  return (
    <form className="transfer-step-form" onSubmit={(event) => { event.preventDefault(); onSubmit(reason.trim()) }}>
      <h3>{title}</h3>
      <div className="maintenance-form-grid">
        <label className="field-wide"><span>{t('Motif')}</span><textarea required maxLength={500} rows={2} value={reason} onChange={(event) => setReason(event.target.value)} placeholder={localized('Ex. aucune grue libre avant janvier', 'مثال: لا توجد رافعة متاحة قبل يناير')} /></label>
      </div>
      <div className="transfer-step-actions">
        <button type="button" className="secondary-button" onClick={onCancel}>{t('Retour')}</button>
        <button type="submit" className="primary-button" disabled={saving || !reason.trim()}>{saving ? <LoadingSpinner compact label={t('Enregistrement…')} /> : t('Confirmer')}</button>
      </div>
    </form>
  )
}
