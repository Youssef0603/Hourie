import { useEffect, useState } from 'react'
import { localized, operationPhrase as t } from '../../../i18n/operations'
import { ActionIcon } from '../../../shared/components/ActionIcon'
import { EmptyState } from '../../../shared/components/EmptyState'
import { formatDate } from '../../../shared/format'
import type { CatalogOption, NamedReference } from '../../equipment/types'
import { listBreakdowns } from '../api'
import { breakdownStatusClass, breakdownStatusLabel, stoppedLabel } from '../breakdownDisplay'
import type { Breakdown } from '../types'
import { BreakdownDetails } from './BreakdownDetails'
import { BreakdownReportForm } from './BreakdownReportForm'

/** A machine's breakdowns, on its own page. */
export function BreakdownSection({
  equipmentId,
  canReport,
  canRepair,
  catalogs,
  employees,
  onChanged,
}: {
  equipmentId: number
  canReport: boolean
  canRepair: boolean
  catalogs: CatalogOption[]
  employees: NamedReference[]
  onChanged: () => Promise<void> | void
}) {
  const [items, setItems] = useState<Breakdown[]>([])
  const [selected, setSelected] = useState<Breakdown | null>(null)
  const [reporting, setReporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    listBreakdowns(1, { equipment_id: String(equipmentId), per_page: '100' })
      .then((response) => { if (active) setItems(response.data) })
      .catch(() => { if (active) setError(t('Impossible de charger les pannes.')) })
    return () => { active = false }
  }, [equipmentId])

  function changed(breakdown: Breakdown) {
    setItems((all) => all.some((item) => item.id === breakdown.id) ? all.map((item) => (item.id === breakdown.id ? breakdown : item)) : [breakdown, ...all])
    // A repair adds a maintenance record: the machine page reloads.
    void onChanged()
  }

  const days = items.reduce((sum, item) => sum + (item.days_stopped ?? 0), 0)

  return (
    <section className="breakdown-section">
      <div className="maintenance-section-toolbar">
        <span>{localized(`${items.length} panne(s) · ${days} j d’arrêt`, `${items.length} أعطال · ${days} يوم توقف`)}</span>
        {canReport && <button type="button" className="maintenance-add" onClick={() => setReporting(true)}><ActionIcon name="add" /><span>{t('Signaler une panne')}</span></button>}
      </div>
      {error && <div className="form-alert" role="alert">{error}</div>}
      {items.length === 0 ? (
        <EmptyState compact icon="maintenance" title={t('Aucune panne')} description={t('Les pannes signalées sur cette machine apparaîtront ici.')} />
      ) : (
        <ul className="breakdown-list">
          {items.slice(0, 5).map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => setSelected(item)}>
                <span><strong>{item.description}</strong><small>{item.reference} · {formatDate(item.reported_on)} · {stoppedLabel(item)}</small></span>
                <em className={`insurance-status ${breakdownStatusClass[item.status]}`}>{breakdownStatusLabel(item.status)}</em>
              </button>
            </li>
          ))}
        </ul>
      )}
      {reporting && <BreakdownReportForm equipmentId={equipmentId} onClose={() => setReporting(false)} onReported={(breakdown) => { setReporting(false); changed(breakdown) }} />}
      {selected && <BreakdownDetails key={selected.id} breakdown={selected} canRepair={canRepair} catalogs={catalogs} employees={employees} onClose={() => setSelected(null)} onChanged={(breakdown) => { setSelected(breakdown); changed(breakdown) }} />}
    </section>
  )
}
