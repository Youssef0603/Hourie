import { useEffect, useState } from 'react'
import { fr } from '../../../i18n/fr'
import { localized, operationPhrase as t } from '../../../i18n/operations'
import { ApiError } from '../../../shared/api/http'
import { ActionIcon } from '../../../shared/components/ActionIcon'
import { EmptyState } from '../../../shared/components/EmptyState'
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner'
import { SearchableSelect } from '../../../shared/components/SearchableSelect'
import { formatAmount, formatDate, formatMoney } from '../../../shared/format'
import { deleteFuelLog, listFuelLogs, saveFuelLog } from '../api'
import { fuelMeterUnit } from '../fuel'
import type {
  EquipmentFilterOptions,
  EquipmentFuelLog,
  FuelLogPayload,
  FuelMeterUnit,
  FuelSummary,
} from '../types'

type FormState = {
  filled_on: string
  meter_reading: string
  litres: string
  unit_price: string
  operator_employee_id: string
  notes: string
}

function today() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function unitLabel(unit: FuelMeterUnit) {
  return unit === 'km' ? 'km' : 'h'
}

function counter(value: number | string | null, unit: FuelMeterUnit) {
  return value === null ? fr.common.notProvided : `${formatAmount(value)} ${unitLabel(unit)}`
}

/** Km per litre for vehicles, litres per hour for machines. */
function rate(value: number | null, unit: FuelMeterUnit) {
  if (value === null) return '—'
  return unit === 'km' ? `${formatAmount(value)} km/L` : `${formatAmount(value)} L/h`
}

export function FuelSection({
  equipmentId,
  categoryCode,
  employees,
  canManage,
  canDelete,
  onChanged,
}: {
  equipmentId: number
  categoryCode: string
  employees: EquipmentFilterOptions['employees']
  canManage: boolean
  canDelete: boolean
  /** Lets the page refresh the machine (its counter and history move with each fill-up). */
  onChanged?: () => Promise<void> | void
}) {
  const unit = fuelMeterUnit(categoryCode)
  const [logs, setLogs] = useState<EquipmentFuelLog[]>([])
  const [summary, setSummary] = useState<FuelSummary | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<number | undefined>()
  const [form, setForm] = useState<FormState | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  /** Reloads after a save or a delete, so the averages follow at once. */
  async function load() {
    const response = await listFuelLogs(equipmentId)
    setLogs(response.data)
    setSummary(response.summary)
    setLoadError(null)
  }

  useEffect(() => {
    let active = true
    listFuelLogs(equipmentId)
      .then((response) => {
        if (!active) return
        setLogs(response.data)
        setSummary(response.summary)
      })
      .catch(() => {
        if (active) setLoadError(t('Impossible de charger le suivi carburant.'))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [equipmentId])

  function update(name: keyof FormState, value: string) {
    setForm((current) => (current ? { ...current, [name]: value } : current))
  }

  function startCreate() {
    const latest = logs[0]
    setEditingId(undefined)
    setForm({
      filled_on: today(),
      meter_reading: '',
      litres: '',
      // The pump price rarely changes between two fill-ups.
      unit_price: latest?.unit_price ?? '',
      operator_employee_id: latest?.operator ? String(latest.operator.id) : '',
      notes: '',
    })
    setFormError(null)
    setShowForm(true)
  }

  function startEdit(log: EquipmentFuelLog) {
    setEditingId(log.id)
    setForm({
      filled_on: log.filled_on,
      meter_reading: log.meter_reading,
      litres: log.litres,
      unit_price: log.unit_price ?? '',
      operator_employee_id: log.operator ? String(log.operator.id) : '',
      notes: log.notes ?? '',
    })
    setFormError(null)
    setShowForm(true)
  }

  function closeForm() {
    setShowForm(false)
    setEditingId(undefined)
    setFormError(null)
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!form) return
    setIsSaving(true)
    setFormError(null)
    const payload: FuelLogPayload = {
      filled_on: form.filled_on,
      litres: Number(form.litres),
      unit_price: form.unit_price === '' ? null : Number(form.unit_price),
      meter_reading: Number(form.meter_reading),
      operator_employee_id: form.operator_employee_id === '' ? null : Number(form.operator_employee_id),
      notes: form.notes.trim() === '' ? null : form.notes.trim(),
    }
    try {
      await saveFuelLog(equipmentId, payload, editingId)
      await load()
      closeForm()
      await onChanged?.()
    } catch (error) {
      setFormError(
        error instanceof ApiError
          ? Object.values(error.errors)[0]?.[0] ?? t('Impossible d’enregistrer ce plein.')
          : t('Impossible d’enregistrer ce plein.'),
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function remove(log: EquipmentFuelLog) {
    if (!window.confirm(localized(`Supprimer le plein du ${formatDate(log.filled_on)} ?`, `هل تريد حذف تعبئة ${formatDate(log.filled_on)}؟`))) return
    try {
      await deleteFuelLog(equipmentId, log.id)
      await load()
      await onChanged?.()
    } catch {
      setFormError(fr.common.deleteError)
    }
  }

  const previousReading = summary?.last_reading ?? null
  const formTotal = form && form.litres !== '' && form.unit_price !== ''
    ? Number(form.litres) * Number(form.unit_price)
    : null

  return (
    <section className="fuel-section">
      <div className="maintenance-section-toolbar">
        <span>{localized(`${logs.length} plein(s)`, `${logs.length} تعبئة`)}</span>
        {canManage && !showForm && (
          <button className="maintenance-add" type="button" onClick={startCreate}>
            <ActionIcon name="add" />
            <span>{t('Ajouter un plein')}</span>
          </button>
        )}
      </div>

      {(formError || loadError) && <div className="form-alert" role="alert">{formError ?? loadError}</div>}

      {isLoading ? (
        <LoadingSpinner compact label={t('Chargement…')} />
      ) : (
        <>
          {summary && summary.fill_count > 0 && <FuelSummaryTiles summary={summary} />}

          {showForm && form && (
            <form className="maintenance-form maintenance-inline-form" onSubmit={submit}>
              <div className="maintenance-form-heading">
                <strong>{editingId ? t('Modifier le plein') : t('Nouveau plein')}</strong>
                <button type="button" onClick={closeForm} aria-label={fr.common.close}><ActionIcon name="close" /></button>
              </div>
              <div className="maintenance-form-grid">
                <label><span>{t('Date')} <em>*</em></span><input required type="date" max={today()} value={form.filled_on} onChange={(event) => update('filled_on', event.target.value)} /></label>
                <label>
                  <span>{unit === 'km' ? t('Compteur (km)') : t('Compteur horaire (h)')} <em>*</em></span>
                  <input required min="0" step="0.01" type="number" inputMode="decimal" value={form.meter_reading} onChange={(event) => update('meter_reading', event.target.value)} />
                  {!editingId && previousReading !== null && <small className="fuel-hint">{t('Dernier relevé')} : {counter(previousReading, unit)}</small>}
                </label>
                <label><span>{t('Litres')} <em>*</em></span><input required min="0.01" step="0.01" type="number" inputMode="decimal" value={form.litres} onChange={(event) => update('litres', event.target.value)} /></label>
                <label>
                  <span>{t('Prix du litre (FCFA)')}</span>
                  <input min="0" step="0.01" type="number" inputMode="decimal" value={form.unit_price} onChange={(event) => update('unit_price', event.target.value)} />
                  {formTotal !== null && <small className="fuel-hint">{t('Total')} : {formatMoney(formTotal)}</small>}
                </label>
                <label className="field-wide">
                  <span>{unit === 'km' ? t('Chauffeur') : t('Opérateur')}</span>
                  <SearchableSelect
                    ariaLabel={unit === 'km' ? t('Chauffeur') : t('Opérateur')}
                    value={form.operator_employee_id}
                    onChange={(value) => update('operator_employee_id', value)}
                    placeholder={fr.common.notProvided}
                    options={employees.map((employee) => ({ value: String(employee.id), label: employee.name }))}
                  />
                </label>
                <label className="field-wide"><span>{fr.equipment.observations}</span><textarea rows={2} value={form.notes} onChange={(event) => update('notes', event.target.value)} /></label>
              </div>
              <div className="maintenance-form-actions">
                <button className="primary-button save-button" type="submit" disabled={isSaving}>
                  {isSaving ? <LoadingSpinner compact label={fr.common.saving} /> : fr.common.save}
                </button>
              </div>
            </form>
          )}

          {!showForm && (logs.length === 0 ? (
            <EmptyState
              compact
              icon="fuel"
              title={t('Aucun plein enregistré')}
              description={unit === 'km'
                ? t('Chaque plein avec son kilométrage donnera la consommation et le coût au kilomètre.')
                : t('Chaque plein avec son compteur horaire donnera la consommation et le coût à l’heure.')}
            />
          ) : (
            <ul className="fuel-log-list">
              {logs.map((log) => (
                <li key={log.id} className={log.is_abnormal ? 'abnormal' : undefined}>
                  <div className="fuel-log-main">
                    <strong>{formatDate(log.filled_on)}</strong>
                    <span>{formatAmount(log.litres)} L{log.total_cost !== null && ` · ${formatMoney(log.total_cost)}`}</span>
                  </div>
                  <div className="fuel-log-figures">
                    <span>{counter(log.meter_reading, log.meter_unit)}</span>
                    {log.usage_since_previous !== null
                      ? <span>+{formatAmount(log.usage_since_previous)} {unitLabel(log.meter_unit)} · {rate(log.rate, log.meter_unit)}</span>
                      : <span className="fuel-muted">{t('Relevé de départ')}</span>}
                    {log.is_abnormal && <em className="fuel-abnormal-badge">{t('Consommation anormale')}</em>}
                  </div>
                  <small>
                    {[log.operator?.name, log.project?.name, log.created_by ? localized(`saisi par ${log.created_by.name}`, `أدخله ${log.created_by.name}`) : null].filter(Boolean).join(' · ')}
                    {log.notes && <> — {log.notes}</>}
                  </small>
                  {canManage && (
                    <div className="maintenance-actions">
                      <button type="button" onClick={() => startEdit(log)}><ActionIcon name="edit" />{fr.common.edit}</button>
                      {canDelete && <button type="button" onClick={() => void remove(log)}><ActionIcon name="delete" />{fr.common.delete}</button>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ))}
        </>
      )}
    </section>
  )
}

function FuelSummaryTiles({ summary }: { summary: FuelSummary }) {
  const unit = summary.meter_unit
  const perUnit = unit === 'km' ? t('Coût au km') : t('Coût à l’heure')

  return (
    <dl className="fuel-summary">
      <div className="fuel-summary-main">
        <dt>{t('Consommation moyenne')}</dt>
        <dd>
          {rate(summary.average_rate, unit)}
          {summary.litres_per_100_km !== null && <small>{formatAmount(summary.litres_per_100_km)} L/100 km</small>}
          {summary.average_rate === null && <small>{t('Il faut au moins deux pleins')}</small>}
        </dd>
      </div>
      <div>
        <dt>{perUnit}</dt>
        <dd>{summary.cost_per_unit === null ? '—' : formatMoney(summary.cost_per_unit)}</dd>
      </div>
      <div>
        <dt>{t('Carburant total')}</dt>
        <dd>{formatAmount(summary.total_litres)} L</dd>
      </div>
      <div>
        <dt>{t('Coût total')}</dt>
        <dd>{summary.total_cost === null ? '—' : formatMoney(summary.total_cost)}</dd>
      </div>
      <div>
        <dt>{unit === 'km' ? t('Distance parcourue') : t('Heures de travail')}</dt>
        <dd>{summary.usage === null ? '—' : counter(summary.usage, unit)}</dd>
      </div>
      <div>
        <dt>{t('Dernier relevé')}</dt>
        <dd>{counter(summary.last_reading, unit)}</dd>
      </div>
    </dl>
  )
}
