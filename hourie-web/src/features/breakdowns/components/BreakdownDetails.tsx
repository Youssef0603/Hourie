import { useState } from 'react'
import { fr } from '../../../i18n/fr'
import { localized, operationPhrase as t } from '../../../i18n/operations'
import { ActionIcon } from '../../../shared/components/ActionIcon'
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner'
import { Modal } from '../../../shared/components/Modal'
import { SearchableSelect } from '../../../shared/components/SearchableSelect'
import { formatDate, formatMoney } from '../../../shared/format'
import { catalogLabel, catalogOptions } from '../../equipment/catalogs'
import type { CatalogOption, NamedReference } from '../../equipment/types'
import { repairBreakdown, takeBreakdown } from '../api'
import { breakdownError, breakdownStatusClass, breakdownStatusLabel, stoppedLabel, today } from '../breakdownDisplay'
import type { Breakdown } from '../types'
import { PhotoInput } from './PhotoInput'
import '../pages/breakdowns.css'

/** One breakdown: what is wrong, who is on it, and the next step. */
export function BreakdownDetails({
  breakdown,
  canRepair,
  catalogs,
  employees,
  onClose,
  onChanged,
  onOpenEquipment,
}: {
  breakdown: Breakdown
  canRepair: boolean
  catalogs: CatalogOption[]
  employees: NamedReference[]
  onClose: () => void
  onChanged: (breakdown: Breakdown) => void
  onOpenEquipment?: (equipmentId: number) => void
}) {
  const [step, setStep] = useState<'take' | 'repair' | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [expectedOn, setExpectedOn] = useState('')
  const [repairedOn, setRepairedOn] = useState(today())
  const [type, setType] = useState('')
  const [external, setExternal] = useState(false)
  const [repairerId, setRepairerId] = useState('')
  const [repairerName, setRepairerName] = useState('')
  const [work, setWork] = useState('')
  const [cost, setCost] = useState('')
  const [meter, setMeter] = useState('')
  const [photos, setPhotos] = useState<File[]>([])
  const [preview, setPreview] = useState<Breakdown['photos'][number] | null>(null)
  const open = breakdown.status !== 'repaired'

  async function run(action: () => Promise<Breakdown>) {
    setSaving(true)
    setError(null)
    try {
      onChanged(await action())
      setStep(null)
    } catch (caught) {
      setError(breakdownError(caught, t('Impossible d’enregistrer cette étape.')))
    } finally {
      setSaving(false)
    }
  }

  const machine = [breakdown.equipment.asset_code, breakdown.equipment.brand].filter(Boolean).join(' · ')

  return (
    <div className="detail-backdrop" onMouseDown={onClose}>
      <aside className="detail-panel insurance-side-panel breakdown-panel" role="dialog" aria-modal="true" aria-label={breakdown.reference} onMouseDown={(event) => event.stopPropagation()}>
        <header className="detail-header">
          <div>
            <p className="section-label">{t('Panne')} · {breakdown.reference}</p>
            <h2>{machine}</h2>
            <p><em className={`insurance-status ${breakdownStatusClass[breakdown.status]}`}>{breakdownStatusLabel(breakdown.status)}</em></p>
          </div>
          <button type="button" aria-label={fr.common.close} onClick={onClose}><ActionIcon name="close" /></button>
        </header>
        <div className="detail-content insurance-side-content">
          {canRepair && open && step === null && (
            <div className="detail-primary-actions breakdown-actions">
              {breakdown.status === 'reported' && <button type="button" className="secondary-button" onClick={() => setStep('take')}>{t('Je m’en occupe')}</button>}
              <button type="button" className="primary-button" onClick={() => setStep('repair')}>{t('Elle est réparée')}</button>
            </div>
          )}
          {error && <div className="form-alert" role="alert">{error}</div>}
          {step === 'take' && (
            <form className="breakdown-step" onSubmit={(event) => { event.preventDefault(); void run(() => takeBreakdown(breakdown.id, expectedOn)) }}>
              <div className="maintenance-form-grid">
                <label className="field-wide"><span>{t('Réparation prévue le')}</span><input type="date" min={breakdown.reported_on} value={expectedOn} onChange={(event) => setExpectedOn(event.target.value)} /></label>
              </div>
              <StepActions saving={saving} label={t('Prendre en charge')} onCancel={() => setStep(null)} />
            </form>
          )}
          {step === 'repair' && (
            <form className="breakdown-step" onSubmit={(event) => { event.preventDefault(); void run(() => repairBreakdown(breakdown.id, { repaired_on: repairedOn, repairer_employee_id: external ? '' : repairerId, repairer_name: external ? repairerName.trim() : '', intervention_type: type, repair_description: work.trim(), cost, meter_reading: meter }, photos)) }}>
              <div className="maintenance-form-grid">
                <label><span>{t('Réparée le')} <em>*</em></span><input required type="date" min={breakdown.reported_on} max={today()} value={repairedOn} onChange={(event) => setRepairedOn(event.target.value)} /></label>
                <label><span>{fr.maintenance.interventionType} <em>*</em></span><SearchableSelect required ariaLabel={fr.maintenance.interventionType} value={type} onChange={setType} placeholder={fr.common.toComplete}
                  options={catalogOptions(catalogs, 'maintenance_type').map((option) => ({ value: option.code, label: catalogLabel(catalogs, 'maintenance_type', option.code) }))} /></label>
                <div className="maintenance-technician field-wide"><span>{t('Réparée par')} *</span><div className="maintenance-technician-mode">
                  <button type="button" className={external ? '' : 'active'} onClick={() => setExternal(false)}>{fr.maintenance.internalTechnician}</button>
                  <button type="button" className={external ? 'active' : ''} onClick={() => setExternal(true)}>{fr.maintenance.externalTechnician}</button>
                </div></div>
                {external
                  ? <label className="field-wide"><span>{fr.maintenance.technicianName} <em>*</em></span><input required maxLength={255} value={repairerName} onChange={(event) => setRepairerName(event.target.value)} /></label>
                  : <label className="field-wide"><span>{fr.maintenance.linkedTechnician} <em>*</em></span><SearchableSelect required ariaLabel={fr.maintenance.linkedTechnician} value={repairerId} onChange={setRepairerId} placeholder={fr.common.toComplete} options={employees.map((employee) => ({ value: String(employee.id), label: employee.name }))} /></label>}
                <label className="field-wide"><span>{t('Ce qui a été fait')} <em>*</em></span><textarea required maxLength={2000} rows={3} value={work} onChange={(event) => setWork(event.target.value)} /></label>
                <label><span>{fr.maintenance.cost} (FCFA)</span><input type="number" min="0" step="0.01" value={cost} onChange={(event) => setCost(event.target.value)} /></label>
                {breakdown.meter_unit && <label><span>{breakdown.meter_unit === 'km' ? t('Kilométrage (km)') : t('Compteur horaire (h)')}</span><input type="number" min="0" step="0.01" value={meter} onChange={(event) => setMeter(event.target.value)} /></label>}
                <PhotoInput photos={photos} onChange={setPhotos} />
              </div>
              <StepActions saving={saving} disabled={!type || !work.trim() || !(external ? repairerName.trim() : repairerId)} label={t('Clôturer la panne')} onCancel={() => setStep(null)} />
            </form>
          )}
          <section>
            <h3><ActionIcon name="note" />{t('La panne')}</h3>
            <p className="breakdown-text">{breakdown.description}</p>
            <dl>
              <div><dt>{t('Machine')}</dt><dd>{onOpenEquipment ? <button type="button" className="breakdown-link" onClick={() => onOpenEquipment(breakdown.equipment.id)}>{machine}</button> : machine}</dd></div>
              <div><dt>{t('Chantier')}</dt><dd>{breakdown.project?.name ?? '—'}</dd></div>
              <div><dt>{t('Signalée le')}</dt><dd>{formatDate(breakdown.reported_on)}</dd></div>
              <div><dt>{t('Signalée par')}</dt><dd>{breakdown.reported_by ?? '—'}</dd></div>
              <div><dt>{t('Arrêt')}</dt><dd>{stoppedLabel(breakdown)}</dd></div>
              <div><dt>{t('Prise en charge')}</dt><dd>{breakdown.taken_on ? `${formatDate(breakdown.taken_on)} · ${breakdown.taken_by?.name ?? '—'}` : '—'}</dd></div>
              {open && <div><dt>{t('Réparation prévue le')}</dt><dd>{formatDate(breakdown.expected_on) || '—'}</dd></div>}
            </dl>
          </section>
          {breakdown.status === 'repaired' && (
            <section>
              <h3><ActionIcon name="maintenance" />{t('La réparation')}</h3>
              <p className="breakdown-text">{breakdown.repair_description}</p>
              <dl>
                <div><dt>{t('Réparée le')}</dt><dd>{formatDate(breakdown.repaired_on)}</dd></div>
                <div><dt>{t('Réparée par')}</dt><dd>{breakdown.repairer ?? '—'}</dd></div>
                <div><dt>{fr.maintenance.cost}</dt><dd>{breakdown.cost === null ? '—' : formatMoney(breakdown.cost)}</dd></div>
                <div><dt>{t('Saisi par')}</dt><dd>{breakdown.closed_by?.name ?? '—'}</dd></div>
              </dl>
            </section>
          )}
          {breakdown.photos.length > 0 && (
            <section>
              <h3><ActionIcon name="photo" />{localized(`Photos (${breakdown.photos.length})`, `الصور (${breakdown.photos.length})`)}</h3>
              <div className="equipment-image-grid">
                {breakdown.photos.map((photo) => <article key={photo.id}><button type="button" className="equipment-image-preview" onClick={() => setPreview(photo)}><img src={photo.url} alt={photo.original_name} loading="lazy" /></button></article>)}
              </div>
            </section>
          )}
        </div>
      </aside>
      {preview && <div onMouseDown={(event) => event.stopPropagation()}><Modal title={preview.original_name} size="wide" onClose={() => setPreview(null)}><img className="equipment-image-full" src={preview.url} alt={preview.original_name} /></Modal></div>}
    </div>
  )
}

function StepActions({ saving, disabled = false, label, onCancel }: { saving: boolean; disabled?: boolean; label: string; onCancel: () => void }) {
  return (
    <div className="breakdown-step-actions">
      <button type="button" className="secondary-button" onClick={onCancel}>{t('Annuler')}</button>
      <button type="submit" className="primary-button" disabled={saving || disabled}>{saving ? <LoadingSpinner compact label={fr.common.saving} /> : label}</button>
    </div>
  )
}
