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

type Period = 'month' | 'quarter' | 'year' | 'all'

const PERIODS: { value: Period; label: string }[] = [
  { value: 'month', label: 'Ce mois' },
  { value: 'quarter', label: '3 mois' },
  { value: 'year', label: '12 mois' },
  { value: 'all', label: 'Tout' },
]

/** First day of the period, as Y-m-d; null for the whole history. */
function periodStart(period: Period): string | null {
  if (period === 'all') return null
  const now = new Date()
  const back = period === 'month' ? 0 : period === 'quarter' ? 2 : 11
  const start = new Date(now.getFullYear(), now.getMonth() - back, 1)
  return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-01`
}

type MonthGroup = {
  key: string
  logs: EquipmentFuelLog[]
  litres: number
  cost: number | null
  usage: number
  rate: number | null
  abnormal: number
}

/** Fill-ups by month, newest first, each with its own totals and average. */
function groupByMonth(logs: EquipmentFuelLog[], unit: FuelMeterUnit): MonthGroup[] {
  const groups = new Map<string, EquipmentFuelLog[]>()
  for (const log of logs) {
    const key = log.filled_on.slice(0, 7)
    groups.set(key, [...(groups.get(key) ?? []), log])
  }
  return [...groups.entries()].map(([key, monthLogs]) => {
    const measured = monthLogs.filter((log) => (log.usage_since_previous ?? 0) > 0)
    const usage = measured.reduce((sum, log) => sum + (log.usage_since_previous ?? 0), 0)
    const burnt = measured.reduce((sum, log) => sum + Number(log.litres), 0)
    const priced = monthLogs.filter((log) => log.total_cost !== null)
    return {
      key,
      logs: monthLogs,
      litres: monthLogs.reduce((sum, log) => sum + Number(log.litres), 0),
      cost: priced.length ? priced.reduce((sum, log) => sum + (log.total_cost ?? 0), 0) : null,
      usage,
      rate: usage > 0 && burnt > 0 ? (unit === 'km' ? usage / burnt : burnt / usage) : null,
      abnormal: monthLogs.filter((log) => log.is_abnormal).length,
    }
  })
}

function monthLabel(key: string) {
  const [year, month] = key.split('-').map(Number)
  const label = new Date(year, month - 1, 1).toLocaleDateString(localized('fr-FR', 'ar'), { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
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
  const [period, setPeriod] = useState<Period>('quarter')

  /** Reloads after a save or a delete, so the averages follow at once. */
  async function load() {
    const response = await listFuelLogs(equipmentId, periodStart(period))
    setLogs(response.data)
    setSummary(response.summary)
    setLoadError(null)
  }

  useEffect(() => {
    let active = true
    listFuelLogs(equipmentId, periodStart(period))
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
  }, [equipmentId, period])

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
  const months = groupByMonth(logs, unit)

  return (
    <section className="fuel-section">
      <div className="fuel-toolbar">
        <div className="fuel-periods" role="group" aria-label={t('Période')}>
          {PERIODS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={period === option.value ? 'active' : undefined}
              aria-pressed={period === option.value}
              onClick={() => setPeriod(option.value)}
            >
              {t(option.label)}
            </button>
          ))}
        </div>
        {canManage && !showForm && (
          <button className="maintenance-add" type="button" onClick={startCreate}>
            <ActionIcon name="add" />
            <span>{t('Ajouter un plein')}</span>
          </button>
        )}
      </div>

      {(formError || loadError) && <div className="form-alert" role="alert">{formError ?? loadError}</div>}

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

      {isLoading ? (
        <LoadingSpinner compact label={t('Chargement…')} />
      ) : !showForm && (logs.length === 0 ? (
        <EmptyState
          compact
          icon="fuel"
          title={period === 'all' ? t('Aucun plein enregistré') : t('Aucun plein sur cette période')}
          description={unit === 'km'
            ? t('Chaque plein avec son kilométrage donnera la consommation et le coût au kilomètre.')
            : t('Chaque plein avec son compteur horaire donnera la consommation et le coût à l’heure.')}
        />
      ) : (
        <>
          {summary && <FuelSummaryStrip summary={summary} />}
          <div className="fuel-months">
            {months.map((month, index) => (
              <details key={month.key} className="fuel-month" open={index === 0}>
                <summary>
                  <ActionIcon name="expand" />
                  <strong>{monthLabel(month.key)}</strong>
                  <span>{formatAmount(month.litres)} L</span>
                  <span>{month.cost === null ? '—' : formatMoney(month.cost)}</span>
                  <span className="fuel-month-rate">{rate(month.rate, unit)}</span>
                  {month.abnormal > 0 && <em className="fuel-abnormal-badge" title={t('Consommation anormale')}>{month.abnormal} ⚠</em>}
                </summary>
                <table className="fuel-table">
                  <thead>
                    <tr>
                      <th>{t('Date')}</th>
                      <th>{unit === 'km' ? 'km' : 'h'}</th>
                      <th>{t('Litres')}</th>
                      <th>{unit === 'km' ? 'km/L' : 'L/h'}</th>
                      <th>{t('Coût')}</th>
                      {canManage && <th aria-label={t('Actions')} />}
                    </tr>
                  </thead>
                  <tbody>
                    {month.logs.map((log) => (
                      <tr key={log.id} className={log.is_abnormal ? 'abnormal' : undefined}>
                        <td title={[log.operator?.name, log.project?.name, log.created_by?.name, log.notes].filter(Boolean).join(' · ')}>
                          {formatDate(log.filled_on).slice(0, 5)}
                        </td>
                        <td>
                          {formatAmount(log.meter_reading)}
                          {log.usage_since_previous !== null && <small>+{formatAmount(log.usage_since_previous)}</small>}
                        </td>
                        <td>{formatAmount(log.litres)}</td>
                        <td>{log.rate === null ? <span className="fuel-muted">{t('Départ')}</span> : formatAmount(log.rate)}{log.is_abnormal && <em className="fuel-abnormal-dot" title={t('Consommation anormale')}>!</em>}</td>
                        <td>{log.total_cost === null ? '—' : formatAmount(log.total_cost)}</td>
                        {canManage && (
                          <td className="fuel-row-actions">
                            <button type="button" aria-label={fr.common.edit} title={fr.common.edit} onClick={() => startEdit(log)}><ActionIcon name="edit" /></button>
                            {canDelete && <button type="button" aria-label={fr.common.delete} title={fr.common.delete} onClick={() => void remove(log)}><ActionIcon name="delete" /></button>}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            ))}
          </div>
        </>
      ))}
    </section>
  )
}

function FuelSummaryStrip({ summary }: { summary: FuelSummary }) {
  const unit = summary.meter_unit

  return (
    <div className="fuel-summary">
      <div className="fuel-summary-main">
        <span>{t('Consommation moyenne')}</span>
        <strong>{rate(summary.average_rate, unit)}</strong>
        <small>
          {summary.litres_per_100_km !== null
            ? `${formatAmount(summary.litres_per_100_km)} L/100 km`
            : summary.average_rate === null ? t('Il faut au moins deux pleins') : null}
        </small>
      </div>
      <div>
        <span>{unit === 'km' ? t('Coût au km') : t('Coût à l’heure')}</span>
        <strong>{summary.cost_per_unit === null ? '—' : formatMoney(summary.cost_per_unit)}</strong>
      </div>
      <div>
        <span>{t('Carburant')}</span>
        <strong>{formatAmount(summary.total_litres)} L</strong>
        <small>{localized(`${summary.fill_count} plein(s)`, `${summary.fill_count} تعبئة`)}</small>
      </div>
      <div>
        <span>{t('Coût total')}</span>
        <strong>{summary.total_cost === null ? '—' : formatMoney(summary.total_cost)}</strong>
      </div>
      <div>
        <span>{unit === 'km' ? t('Distance parcourue') : t('Heures de travail')}</span>
        <strong>{summary.usage === null ? '—' : counter(summary.usage, unit)}</strong>
        <small>{t('Dernier relevé')} : {counter(summary.last_reading, unit)}</small>
      </div>
    </div>
  )
}
