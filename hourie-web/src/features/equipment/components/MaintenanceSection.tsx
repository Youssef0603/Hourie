import { useState } from 'react'
import { fr } from '../../../i18n/fr'
import { localized, operationPhrase as t } from '../../../i18n/operations'
import { ApiError } from '../../../shared/api/http'
import { ActionIcon } from '../../../shared/components/ActionIcon'
import { formatDate, formatMoney } from '../../../shared/format'
import { deleteMaintenance, saveMaintenance } from '../api'
import type {
  Equipment,
  EquipmentFilterOptions,
  EquipmentMaintenance,
  MaintenanceType,
  MaintenancePayload,
} from '../types'
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner'
import { SearchableSelect } from '../../../shared/components/SearchableSelect'
import { EmptyState } from '../../../shared/components/EmptyState'
import { catalogLabel, catalogOptions } from '../catalogs'
import { maintenanceOperationLabel, maintenanceProfile } from '../maintenance'
import { MaintenanceLogsDialog } from './MaintenanceLogsDialog'
import { counterRemainingLabel, counterTargetLabel, maintenanceStatusLabel } from '../../maintenance/maintenanceDisplay'

type MaintenanceSectionProps = {
  equipment: Equipment
  categoryCode: string
  employees: EquipmentFilterOptions['employees']
  canManage: boolean
  canDelete: boolean
  onChanged: () => Promise<void>
  catalogs: EquipmentFilterOptions['catalogs']
  hideHeading?: boolean
}

type FormState = {
  maintenance_date: string
  engine_hours: string
  maintenance_interval_hours: string
  intervention_type: string
  oil_changed: string
  oil_quantity_litres: string
  oil_filter_changed: string
  fuel_filter_changed: string
  air_filter_changed: string
  battery_serviced: string
  coolant_serviced: string
  tyres_serviced: string
  brakes_serviced: string
  hydraulic_oil_changed: string
  greasing_done: string
  technician_employee_id: string
  technician_name: string
  external_technician_phone: string
  next_maintenance_date: string
  cost: string
  observations: string
}

const emptyForm: FormState = {
  maintenance_date: '',
  engine_hours: '',
  maintenance_interval_hours: '',
  intervention_type: '',
  oil_changed: '',
  oil_quantity_litres: '',
  oil_filter_changed: '',
  fuel_filter_changed: '',
  air_filter_changed: '',
  battery_serviced: '',
  coolant_serviced: '',
  tyres_serviced: '',
  brakes_serviced: '',
  hydraulic_oil_changed: '',
  greasing_done: '',
  technician_employee_id: '',
  technician_name: '',
  external_technician_phone: '',
  next_maintenance_date: '',
  cost: '',
  observations: '',
}

function nullableString(value: string) {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function nullableNumber(value: string) {
  return value === '' ? null : Number(value)
}

function nullableBoolean(value: string) {
  return value === '' ? null : value === 'true'
}

function maintenanceForm(maintenance: EquipmentMaintenance): FormState {
  return {
    maintenance_date: maintenance.maintenance_date,
    engine_hours: maintenance.engine_hours ?? '',
    maintenance_interval_hours: maintenance.maintenance_interval_hours ?? '',
    intervention_type: maintenance.intervention_type,
    oil_changed: maintenance.oil_changed === null ? '' : String(maintenance.oil_changed),
    oil_quantity_litres: maintenance.oil_quantity_litres ?? '',
    oil_filter_changed: maintenance.oil_filter_changed === null ? '' : String(maintenance.oil_filter_changed),
    fuel_filter_changed: maintenance.fuel_filter_changed === null ? '' : String(maintenance.fuel_filter_changed),
    air_filter_changed: maintenance.air_filter_changed === null ? '' : String(maintenance.air_filter_changed),
    battery_serviced: maintenance.battery_serviced === null ? '' : String(maintenance.battery_serviced),
    coolant_serviced: maintenance.coolant_serviced === null ? '' : String(maintenance.coolant_serviced),
    tyres_serviced: maintenance.tyres_serviced === null ? '' : String(maintenance.tyres_serviced),
    brakes_serviced: maintenance.brakes_serviced === null ? '' : String(maintenance.brakes_serviced),
    hydraulic_oil_changed: maintenance.hydraulic_oil_changed === null ? '' : String(maintenance.hydraulic_oil_changed),
    greasing_done: maintenance.greasing_done === null ? '' : String(maintenance.greasing_done),
    technician_employee_id: maintenance.technician ? String(maintenance.technician.id) : '',
    technician_name: maintenance.technician_name ?? '',
    external_technician_phone: maintenance.external_technician_phone ?? '',
    next_maintenance_date: maintenance.next_maintenance_date ?? '',
    cost: maintenance.cost ?? '',
    observations: maintenance.observations ?? '',
  }
}

export function MaintenanceSection({
  equipment,
  categoryCode,
  employees,
  canManage,
  canDelete,
  onChanged,
  catalogs,
  hideHeading = false,
}: MaintenanceSectionProps) {
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<number | undefined>()
  const [technicianMode, setTechnicianMode] = useState<'internal' | 'external'>('internal')
  const [showLogs, setShowLogs] = useState(false)
  const profile = maintenanceProfile(categoryCode)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [isSaving, setIsSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const maintenanceTypes = catalogOptions(catalogs, 'maintenance_type')
  const currentTypeIsUnavailable = form.intervention_type !== '' && !maintenanceTypes.some((option) => option.code === form.intervention_type)

  function update(name: keyof FormState, fieldValue: string) {
    setForm((current) => ({ ...current, [name]: fieldValue }))
  }

  function startCreate() {
    setEditingId(undefined)
    setForm(emptyForm)
    setFormError(null)
    setTechnicianMode('internal')
    setShowForm(true)
  }

  function startEdit(maintenance: EquipmentMaintenance) {
    setShowLogs(false)
    setEditingId(maintenance.id)
    setForm(maintenanceForm(maintenance))
    setFormError(null)
    setTechnicianMode(maintenance.technician ? 'internal' : 'external')
    setShowForm(true)
  }

  function closeForm() {
    setShowForm(false)
    setEditingId(undefined)
    setFormError(null)
  }

  function changeTechnicianMode(mode: 'internal' | 'external') {
    setTechnicianMode(mode)
    setForm((current) => mode === 'internal'
      ? { ...current, technician_name: '', external_technician_phone: '' }
      : { ...current, technician_employee_id: '' })
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSaving(true)
    setFormError(null)

    const payload: MaintenancePayload = {
      maintenance_date: form.maintenance_date,
      engine_hours: nullableNumber(form.engine_hours),
      maintenance_interval_hours: nullableNumber(form.maintenance_interval_hours),
      intervention_type: form.intervention_type as MaintenanceType,
      oil_changed: nullableBoolean(form.oil_changed),
      oil_quantity_litres: form.oil_changed === 'true' ? nullableNumber(form.oil_quantity_litres) : null,
      oil_filter_changed: nullableBoolean(form.oil_filter_changed),
      fuel_filter_changed: nullableBoolean(form.fuel_filter_changed),
      air_filter_changed: nullableBoolean(form.air_filter_changed),
      battery_serviced: nullableBoolean(form.battery_serviced),
      coolant_serviced: nullableBoolean(form.coolant_serviced),
      tyres_serviced: nullableBoolean(form.tyres_serviced),
      brakes_serviced: nullableBoolean(form.brakes_serviced),
      hydraulic_oil_changed: nullableBoolean(form.hydraulic_oil_changed),
      greasing_done: nullableBoolean(form.greasing_done),
      technician_employee_id: form.technician_employee_id === '' ? null : Number(form.technician_employee_id),
      technician_name: form.technician_employee_id === '' ? nullableString(form.technician_name) : null,
      external_technician_phone: form.technician_employee_id === '' ? nullableString(form.external_technician_phone) : null,
      next_maintenance_date: form.next_maintenance_date || null,
      cost: nullableNumber(form.cost),
      cost_currency: form.cost === '' ? null : 'XOF',
      observations: nullableString(form.observations),
    }

    try {
      await saveMaintenance(equipment.id, payload, editingId)
      await onChanged()
      closeForm()
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(Object.values(error.errors)[0]?.[0] ?? fr.maintenance.saveError)
      } else {
        setFormError(fr.maintenance.saveError)
      }
    } finally {
      setIsSaving(false)
    }
  }

  async function remove(maintenance: EquipmentMaintenance) {
    if (!window.confirm(fr.maintenance.deleteConfirmation)) return

    try {
      await deleteMaintenance(equipment.id, maintenance.id)
      await onChanged()
    } catch {
      setFormError(fr.maintenance.deleteError)
    }
  }

  return (
    <section className="maintenance-section">
      {!hideHeading && <div className="section-heading-row">
        <div>
          <h3>{fr.maintenance.title}</h3>
          <p>{fr.maintenance.count(equipment.maintenances.length)}</p>
        </div>
        {canManage && (
          <button className="maintenance-add" type="button" onClick={startCreate}>
            <ActionIcon name="add" />
            <span>{fr.maintenance.add}</span>
          </button>
        )}
      </div>}
      {hideHeading && <div className="maintenance-section-toolbar"><span>{fr.maintenance.count(equipment.maintenances.length)}</span>{canManage && <button className="maintenance-add" type="button" onClick={startCreate}><ActionIcon name="add" /><span>{fr.maintenance.add}</span></button>}</div>}

      {formError && <div className="form-alert" role="alert">{formError}</div>}

      {showForm && (
        <form className="maintenance-form maintenance-inline-form" onSubmit={submit}>
          <div className="maintenance-form-heading"><strong>{editingId ? fr.maintenance.editTitle : fr.maintenance.addTitle}</strong><button type="button" onClick={closeForm} aria-label={fr.common.close}><ActionIcon name="close" /></button></div>
          <div className="maintenance-form-grid">
            <label><span>{fr.maintenance.date}</span><input required type="date" value={form.maintenance_date} onChange={(event) => update('maintenance_date', event.target.value)} /></label>
            {profile.unit !== null && <>
              <label><span>{profile.unit === 'km' ? t('Kilométrage (km)') : fr.equipment.engineHours}</span><input min="0" step="0.01" type="number" value={form.engine_hours} onChange={(event) => update('engine_hours', event.target.value)} placeholder={profile.unit === 'km' ? '25000' : '1250,50'} /></label>
              <label><span>{profile.unit === 'km' ? t('Intervalle d’entretien (km)') : t('Intervalle d’entretien (h)')}</span><input required={form.engine_hours !== ''} min="0.01" step="0.01" type="number" value={form.maintenance_interval_hours} onChange={(event) => update('maintenance_interval_hours', event.target.value)} placeholder={t('Selon le manuel')} /></label>
            </>}
            <label><span>{t('Prochaine date')}</span><input type="date" min={form.maintenance_date || undefined} value={form.next_maintenance_date} onChange={(event) => update('next_maintenance_date', event.target.value)} /></label>
            <label className="field-wide"><span>{fr.maintenance.interventionType} <em>*</em></span><SearchableSelect required ariaLabel={fr.maintenance.interventionType} value={form.intervention_type} onChange={(value) => update('intervention_type', value)} placeholder={fr.common.toComplete} options={[...(currentTypeIsUnavailable ? [{ value: form.intervention_type, label: catalogLabel(catalogs, 'maintenance_type', form.intervention_type) }] : []), ...maintenanceTypes.map((option) => ({ value: option.code, label: catalogLabel(catalogs, 'maintenance_type', option.code) }))]} /></label>
            {profile.operations.length > 0 && <fieldset className="maintenance-operations field-wide">
              <legend>{fr.maintenance.operations}</legend>
              <div>{profile.operations.map((field) => <label key={field} className="maintenance-checkbox"><input type="checkbox" checked={form[field] === 'true'} onChange={(event) => update(field, String(event.target.checked))} /><span>{maintenanceOperationLabel(field)}</span></label>)}</div>
            </fieldset>}
            {form.oil_changed === 'true' && (
              <label>
                <span>{fr.maintenance.oilQuantity}</span>
                <input required min="0.01" step="0.01" type="number" value={form.oil_quantity_litres} onChange={(event) => update('oil_quantity_litres', event.target.value)} placeholder="18,50" />
              </label>
            )}
            <div className="maintenance-technician field-wide"><span>{fr.maintenance.technician}</span><div className="maintenance-technician-mode"><button className={technicianMode === 'internal' ? 'active' : ''} type="button" onClick={() => changeTechnicianMode('internal')}>{fr.maintenance.internalTechnician}</button><button className={technicianMode === 'external' ? 'active' : ''} type="button" onClick={() => changeTechnicianMode('external')}>{fr.maintenance.externalTechnician}</button></div></div>
            {technicianMode === 'internal'
              ? <label className="field-wide"><span>{fr.maintenance.linkedTechnician}</span><SearchableSelect ariaLabel={fr.maintenance.linkedTechnician} value={form.technician_employee_id} onChange={(value) => update('technician_employee_id', value)} placeholder={fr.common.notProvided} options={employees.map((employee) => ({ value: String(employee.id), label: employee.name }))} /></label>
              : <><label><span>{fr.maintenance.technicianName}</span><input value={form.technician_name} onChange={(event) => update('technician_name', event.target.value)} /></label><label><span>{fr.maintenance.technicianPhone}</span><input type="tel" value={form.external_technician_phone} onChange={(event) => update('external_technician_phone', event.target.value)} placeholder="+225 07 00 00 00 00" /></label></>}
            <label><span>{fr.maintenance.cost} (FCFA)</span><input min="0" step="0.01" type="number" value={form.cost} onChange={(event) => update('cost', event.target.value)} /></label>
            <label className="field-wide"><span>{fr.equipment.observations}</span><textarea maxLength={5000} rows={3} value={form.observations} onChange={(event) => update('observations', event.target.value)} /></label>
          </div>
          <div className="maintenance-form-actions">
            <button className="primary-button save-button" type="submit" disabled={isSaving}>{isSaving ? <LoadingSpinner compact label={fr.common.saving} /> : fr.common.save}</button>
          </div>
        </form>
      )}

      {!showForm && (equipment.maintenances.length === 0 ? (
        <EmptyState compact icon="maintenance" title={fr.maintenance.empty} description={t('Les interventions enregistrées apparaîtront ici.')} />
      ) : (
        <>
          <MaintenanceSummary equipment={equipment} catalogs={catalogs} />
          <button type="button" className="fuel-open-logs" onClick={() => setShowLogs(true)}>
            <ActionIcon name="history" />
            <span>{localized(`Voir les ${equipment.maintenances.length} intervention(s)`, `عرض ${equipment.maintenances.length} عملية صيانة`)}</span>
            <ActionIcon name="expand" />
          </button>
        </>
      ))}

      {showLogs && (
        <MaintenanceLogsDialog
          maintenances={equipment.maintenances}
          profile={profile}
          assetCode={equipment.asset_code}
          catalogs={catalogs}
          canManage={canManage}
          canDelete={canDelete}
          onEdit={startEdit}
          onDelete={(maintenance) => void remove(maintenance)}
          onClose={() => setShowLogs(false)}
        />
      )}
    </section>
  )
}

function MaintenanceSummary({ equipment, catalogs }: { equipment: Equipment; catalogs: EquipmentFilterOptions['catalogs'] }) {
  const latest = equipment.maintenances[0]
  const totalCost = equipment.maintenances.reduce((sum, item) => sum + (item.cost === null ? 0 : Number(item.cost)), 0)
  const schedule = equipment.maintenance_schedule
  const nextDate = schedule ? schedule.next_maintenance_date : latest.next_maintenance_date
  const isOverdue = schedule?.status === 'overdue'
  const isDue = isOverdue || schedule?.status === 'due_soon'
  const target = schedule ? counterTargetLabel(schedule) : null
  const remaining = schedule ? counterRemainingLabel(schedule) : null

  return (
    <div className="fuel-summary">
      <div className="fuel-summary-main">
        <span>{t('Dernière intervention')}</span>
        <strong>{formatDate(latest.maintenance_date)}</strong>
        <small>{catalogLabel(catalogs, 'maintenance_type', latest.intervention_type)}</small>
      </div>
      <div className={isDue ? 'overdue' : undefined}>
        <span>{t('Prochaine maintenance')}</span>
        <strong>{remaining ?? (nextDate ? formatDate(nextDate) : '—')}</strong>
        {target && <small>{localized(`à ${target}`, `عند ${target}`)}</small>}
        {remaining && nextDate && <small>{localized(`ou le ${formatDate(nextDate)}`, `أو يوم ${formatDate(nextDate)}`)}</small>}
        {isDue && schedule && <small>{maintenanceStatusLabel(schedule.status)}</small>}
      </div>
      <div>
        <span>{t('Coût total')}</span>
        <strong>{formatMoney(totalCost)}</strong>
        <small>{fr.maintenance.count(equipment.maintenances.length)}</small>
      </div>
    </div>
  )
}
