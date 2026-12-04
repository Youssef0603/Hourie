import { useCallback, useEffect, useState } from 'react'
import type { Language } from '../../../i18n/fr'
import { localized, operationPhrase as t } from '../../../i18n/operations'
import { apiRequest } from '../../../shared/api/http'
import { clickableRow } from '../../../shared/clickableRow'
import { EmptyState } from '../../../shared/components/EmptyState'
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner'
import { Pagination } from '../../../shared/components/Pagination'
import { SearchField } from '../../../shared/components/SearchField'
import { ToolbarIconButton } from '../../../shared/components/ToolbarButtons'
import { TotalCount } from '../../../shared/components/TotalCount'
import { formatDate } from '../../../shared/format'
import type { AuthenticatedUser } from '../../auth/types'
import { RelatedEquipmentDetailPanel } from '../../equipment/components/RelatedEquipmentDetailPanel'
import type { EquipmentFilterOptions } from '../../equipment/types'
import { counterRemainingLabel, counterTargetLabel, currentCounterLabel, daysRemainingLabel, maintenanceStatusLabel } from '../maintenanceDisplay'
import type { MaintenanceWarning, MaintenanceWarningsResponse } from '../types'

const PAGE_SIZE = 10

/** Every machine whose service is overdue or coming, by date, km or hours. */
export function MaintenancePage({ relatedEquipmentContext }: {
  relatedEquipmentContext: { user: AuthenticatedUser; language: Language; options: EquipmentFilterOptions | null }
}) {
  const [response, setResponse] = useState<MaintenanceWarningsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [equipmentId, setEquipmentId] = useState<number | null>(null)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => { setLoading(true); setVersion((current) => current + 1) }, [])

  useEffect(() => {
    let active = true
    apiRequest<MaintenanceWarningsResponse>('/api/v1/maintenance-warnings')
      .then((result) => { if (active) { setResponse(result); setError(null) } })
      .catch(() => { if (active) setError(t('Impossible de charger les alertes de maintenance.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [version])

  const query = search.trim().toLocaleLowerCase('fr')
  const items = (response?.data ?? []).filter((item) => !query || [
    item.equipment.asset_code, item.equipment.brand, item.equipment.model, item.equipment.current_project_assignment?.project.name,
  ].some((value) => value?.toLocaleLowerCase('fr').includes(query)))
  const lastPage = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
  const currentPage = Math.min(page, lastPage)
  const visible = items.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const summary = response?.summary

  return (
    <main className="equipment-page asset-page">
      <section className="insurance-heading">
        <div>
          <p className="section-label">{t('Atelier')}</p>
          <h1>{t('Maintenance à prévoir')}</h1>
          <p>{summary
            ? localized(
              `${summary.overdue} en retard, ${summary.due_soon} à prévoir (moins de ${summary.horizon_km} km, ${summary.horizon_hours} h ou ${summary.horizon_days} jours).`,
              `${summary.overdue} متأخرة، ${summary.due_soon} مستحقة قريبًا (أقل من ${summary.horizon_km} كم أو ${summary.horizon_hours} ساعة أو ${summary.horizon_days} يومًا).`,
            )
            : t('Les entretiens en retard ou proches, par date, kilométrage ou heures.')}</p>
        </div>
        <TotalCount value={summary?.total ?? 0} label={t('Alertes')} loading={loading} />
      </section>
      {error && <div className="form-alert" role="alert">{error}</div>}
      <section className="inventory-panel">
        <div className="filter-bar">
          <SearchField label={t('Rechercher')} value={search} onChange={(value) => { setSearch(value); setPage(1) }} placeholder={t('Code, marque ou chantier…')} />
          <div className="filter-toolbar-actions">
            <ToolbarIconButton icon="refresh" label={t('Actualiser')} disabled={loading} onClick={reload} />
          </div>
        </div>
        {loading ? (
          <div className="table-state"><LoadingSpinner label={t('Chargement…')} /></div>
        ) : visible.length ? (
          <div className="equipment-table-wrap">
            <table className="equipment-table">
              <thead>
                <tr>
                  <th>{t('Matériel')}</th>
                  <th>{t('Chantier')}</th>
                  <th>{t('Compteur actuel')}</th>
                  <th>{t('Entretien à')}</th>
                  <th>{t('Prévu le')}</th>
                  <th>{t('Statut')}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => <WarningRow key={item.equipment.id} item={item} onOpen={() => setEquipmentId(item.equipment.id)} />)}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="maintenance" title={query ? t('Aucun résultat') : t('Aucun entretien à prévoir')} description={query
            ? t('Essayez un autre code, une autre marque ou un autre chantier.')
            : t('Les machines apparaîtront ici à l’approche de leur prochain entretien.')} />
        )}
        {!loading && items.length > 0 && (
          <Pagination
            meta={{ current_page: currentPage, last_page: lastPage, from: (currentPage - 1) * PAGE_SIZE + 1, to: Math.min(currentPage * PAGE_SIZE, items.length), total: items.length }}
            onPageChange={setPage}
          />
        )}
      </section>
      {equipmentId !== null && (
        // Reloads on close: a maintenance recorded in the panel clears its alert.
        <RelatedEquipmentDetailPanel key={equipmentId} equipmentId={equipmentId} {...relatedEquipmentContext} onClose={() => { setEquipmentId(null); reload() }} />
      )}
    </main>
  )
}

function WarningRow({ item, onOpen }: { item: MaintenanceWarning; onOpen: () => void }) {
  const remaining = counterRemainingLabel(item)
  const days = daysRemainingLabel(item)

  return (
    <tr {...clickableRow(onOpen)}>
      <td><strong>{item.equipment.asset_code}</strong> {[item.equipment.brand, item.equipment.model].filter(Boolean).join(' ')}</td>
      <td>{item.equipment.current_project_assignment?.project.name ?? '—'}</td>
      <td>{currentCounterLabel(item) ?? '—'}</td>
      <td>{counterTargetLabel(item) ?? '—'}{remaining && <small className="maintenance-due-detail">{remaining}</small>}</td>
      <td>{formatDate(item.next_maintenance_date) || '—'}{days && <small className="maintenance-due-detail">{days}</small>}</td>
      <td><em className={`insurance-status ${item.status === 'overdue' ? 'expired' : 'soon'}`}>{maintenanceStatusLabel(item.status)}</em></td>
    </tr>
  )
}
