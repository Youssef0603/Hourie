import { useState } from 'react'
import { fr } from '../../../i18n/fr'
import { operationPhrase as t } from '../../../i18n/operations'
import { ApiError } from '../../../shared/api/http'
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner'
import { Modal } from '../../../shared/components/Modal'
import { SearchableSelect } from '../../../shared/components/SearchableSelect'
import type { EquipmentFilterOptions } from '../../equipment/types'
import { createTransfer } from '../api'
import type { Transfer } from '../types'

/** What the logistics side types while a site is on the phone: who, what, where, for when. */
export function TransferRequestForm({
  options,
  onClose,
  onCreated,
}: {
  options: EquipmentFilterOptions
  onClose: () => void
  onCreated: (transfer: Transfer) => void
}) {
  const [requesterId, setRequesterId] = useState('')
  const [requesterName, setRequesterName] = useState('')
  const [projectId, setProjectId] = useState('')
  const [locationId, setLocationId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [neededOn, setNeededOn] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const locations = options.locations.filter((location) => String(location.project_id) === projectId)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      onCreated(await createTransfer({
        requested_by_employee_id: requesterId ? Number(requesterId) : null,
        requested_by_name: requesterId ? null : requesterName.trim() || null,
        to_project_id: Number(projectId),
        to_location_id: locationId ? Number(locationId) : null,
        equipment_category_id: Number(categoryId),
        needed_on: neededOn || null,
        notes: notes.trim() || null,
      }))
    } catch (caught) {
      setError(caught instanceof ApiError ? Object.values(caught.errors)[0]?.[0] ?? t('Impossible d’enregistrer la demande.') : t('Impossible d’enregistrer la demande.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={t('Nouvelle demande de transfert')} onClose={onClose} size="site">
      <form className="maintenance-form transfer-form" onSubmit={submit}>
        {error && <div className="form-alert" role="alert">{error}</div>}
        <div className="maintenance-form-grid">
          <label className="field-wide">
            <span>{t('Qui demande ?')} <em>*</em></span>
            <SearchableSelect
              ariaLabel={t('Qui demande ?')}
              value={requesterId}
              onChange={(value) => { setRequesterId(value); if (value) setRequesterName('') }}
              placeholder={t('Choisir une personne, ou taper un nom ci-dessous')}
              options={options.employees.map((employee) => ({ value: String(employee.id), label: employee.name }))}
            />
          </label>
          {!requesterId && (
            <label className="field-wide">
              <span>{t('Nom de la personne')}</span>
              <input required maxLength={255} value={requesterName} onChange={(event) => setRequesterName(event.target.value)} placeholder={t('Ex. ingénieur du chantier')} />
            </label>
          )}
          <label>
            <span>{t('Chantier qui demande')} <em>*</em></span>
            <SearchableSelect
              required
              ariaLabel={t('Chantier qui demande')}
              value={projectId}
              onChange={(value) => { setProjectId(value); setLocationId('') }}
              placeholder={fr.common.toComplete}
              options={options.projects.map((project) => ({ value: String(project.id), label: project.name }))}
            />
          </label>
          <label>
            <span>{t('Emplacement sur le chantier')}</span>
            <SearchableSelect
              ariaLabel={t('Emplacement sur le chantier')}
              value={locationId}
              onChange={setLocationId}
              disabled={!projectId || locations.length === 0}
              placeholder={fr.common.notProvided}
              options={locations.map((location) => ({ value: String(location.id), label: location.name }))}
            />
          </label>
          <label>
            <span>{t('Type de matériel')} <em>*</em></span>
            <SearchableSelect
              required
              ariaLabel={t('Type de matériel')}
              value={categoryId}
              onChange={setCategoryId}
              placeholder={fr.common.toComplete}
              options={options.categories.map((category) => ({ value: String(category.id), label: category.name }))}
            />
          </label>
          <label>
            <span>{t('Pour le')}</span>
            <input type="date" value={neededOn} onChange={(event) => setNeededOn(event.target.value)} />
          </label>
          <label className="field-wide">
            <span>{fr.equipment.observations}</span>
            <textarea maxLength={2000} rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
          </label>
        </div>
        <div className="maintenance-form-actions">
          <button className="primary-button save-button" type="submit" disabled={saving || !projectId || !categoryId || (!requesterId && !requesterName.trim())}>
            {saving ? <LoadingSpinner compact label={fr.common.saving} /> : t('Enregistrer la demande')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
