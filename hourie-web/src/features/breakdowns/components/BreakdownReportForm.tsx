import { useEffect, useState } from 'react'
import { fr } from '../../../i18n/fr'
import { operationPhrase as t } from '../../../i18n/operations'
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner'
import { Modal } from '../../../shared/components/Modal'
import { SearchableSelect } from '../../../shared/components/SearchableSelect'
import { fetchBreakdownEquipment, reportBreakdown } from '../api'
import { breakdownError, today } from '../breakdownDisplay'
import type { Breakdown } from '../types'
import { PhotoInput } from './PhotoInput'
import '../pages/breakdowns.css'

export function BreakdownReportForm({
  equipmentId,
  onClose,
  onReported,
}: {
  /** Set when opened from a machine's page; otherwise the form asks which one. */
  equipmentId?: number
  onClose: () => void
  onReported: (breakdown: Breakdown) => void
}) {
  const [chosen, setChosen] = useState(equipmentId ? String(equipmentId) : '')
  const [options, setOptions] = useState<Array<{ id: number; label: string }>>([])
  const [description, setDescription] = useState('')
  const [stopped, setStopped] = useState(true)
  const [reportedOn, setReportedOn] = useState(today())
  const [reporter, setReporter] = useState('')
  const [photos, setPhotos] = useState<File[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (equipmentId) return
    let active = true
    fetchBreakdownEquipment()
      .then((items) => { if (active) setOptions(items) })
      .catch(() => { if (active) setError(t('Impossible de charger les machines.')) })
    return () => { active = false }
  }, [equipmentId])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      onReported(await reportBreakdown(Number(chosen), {
        description: description.trim(), is_stopped: stopped ? '1' : '0', reported_on: reportedOn, reported_by_name: reporter.trim(),
      }, photos))
    } catch (caught) {
      setError(breakdownError(caught, t('Impossible de signaler la panne.')))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={t('Signaler une panne')} onClose={onClose} size="site">
      <form className="maintenance-form breakdown-form" onSubmit={submit}>
        {error && <div className="form-alert" role="alert">{error}</div>}
        <div className="maintenance-form-grid">
          {!equipmentId && (
            <label className="field-wide">
              <span>{t('Machine')} <em>*</em></span>
              <SearchableSelect required ariaLabel={t('Machine')} value={chosen} onChange={setChosen} placeholder={fr.common.toComplete}
                options={options.map((option) => ({ value: String(option.id), label: option.label }))} />
            </label>
          )}
          <label className="field-wide">
            <span>{t('Qu’est-ce qui ne va pas ?')} <em>*</em></span>
            <textarea required maxLength={2000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <label className="breakdown-check field-wide">
            <input type="checkbox" checked={stopped} onChange={(event) => setStopped(event.target.checked)} />
            <span>{t('La machine est à l’arrêt')}</span>
          </label>
          <label><span>{t('Signalée le')}</span><input required type="date" max={today()} value={reportedOn} onChange={(event) => setReportedOn(event.target.value)} /></label>
          <label><span>{t('Signalée par (si ce n’est pas vous)')}</span><input maxLength={255} value={reporter} onChange={(event) => setReporter(event.target.value)} /></label>
          <PhotoInput photos={photos} onChange={setPhotos} />
        </div>
        <div className="maintenance-form-actions">
          <button className="primary-button save-button" type="submit" disabled={saving || !chosen || !description.trim()}>
            {saving ? <LoadingSpinner compact label={fr.common.saving} /> : t('Signaler la panne')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
