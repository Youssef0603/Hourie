import { useCallback, useEffect, useState } from 'react'
import type { Language } from '../../../i18n/fr'
import { operationPhrase as t } from '../../../i18n/operations'
import { clickableRow } from '../../../shared/clickableRow'
import { EmptyState } from '../../../shared/components/EmptyState'
import { ClearFiltersButton, FilterDrawer, FilterGroup } from '../../../shared/components/FilterDrawer'
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner'
import { Pagination } from '../../../shared/components/Pagination'
import { SearchField } from '../../../shared/components/SearchField'
import { SearchableSelect } from '../../../shared/components/SearchableSelect'
import { FilterToggleButton, ToolbarIconButton } from '../../../shared/components/ToolbarButtons'
import { TotalCount } from '../../../shared/components/TotalCount'
import { formatDate } from '../../../shared/format'
import { usePaginatedList } from '../../../shared/usePaginatedList'
import type { AuthenticatedUser } from '../../auth/types'
import { RelatedEquipmentDetailPanel } from '../../equipment/components/RelatedEquipmentDetailPanel'
import type { EquipmentFilterOptions } from '../../equipment/types'
import { fetchBreakdown, listBreakdowns } from '../api'
import { breakdownStatusClass, breakdownStatusLabel, stoppedLabel } from '../breakdownDisplay'
import { BreakdownDetails } from '../components/BreakdownDetails'
import { BreakdownReportForm } from '../components/BreakdownReportForm'
import type { Breakdown, BreakdownStatus } from '../types'
import './breakdowns.css'

const STATUSES: BreakdownStatus[] = ['reported', 'in_progress', 'repaired']

export function BreakdownsPage({
  canReport,
  canRepair,
  options,
  initialBreakdownId = null,
  onSelect,
  relatedEquipmentContext,
}: {
  canReport: boolean
  canRepair: boolean
  options: EquipmentFilterOptions | null
  initialBreakdownId?: number | null
  onSelect?: (id: number | null) => void
  relatedEquipmentContext?: { user: AuthenticatedUser; language: Language; options: EquipmentFilterOptions | null }
}) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(initialBreakdownId)
  const [selected, setSelected] = useState<Breakdown | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [equipmentId, setEquipmentId] = useState<number | null>(null)
  const load = useCallback((page: number) => listBreakdowns(page, { search, status }), [search, status])
  const { items, setItems, meta, setPage, loading, error, reload } = usePaginatedList<Breakdown>(load, t('Impossible de charger les pannes.'))

  useEffect(() => {
    if (selectedId === null) {
      const timer = window.setTimeout(() => setSelected(null), 0)
      return () => window.clearTimeout(timer)
    }
    let active = true
    fetchBreakdown(selectedId)
      .then((item) => { if (active) setSelected(item) })
      .catch(() => { if (active) { setSelectedId(null); setDetailError(t('Impossible d’ouvrir cette panne.')) } })
    return () => { active = false }
  }, [selectedId])

  function select(id: number | null) {
    setSelectedId(id)
    onSelect?.(id)
  }

  function changed(breakdown: Breakdown) {
    setSelected(breakdown)
    setItems((all) => all.some((item) => item.id === breakdown.id) ? all.map((item) => (item.id === breakdown.id ? breakdown : item)) : [breakdown, ...all])
  }

  return (
    <main className="equipment-page asset-page">
      <section className="insurance-heading">
        <div>
          <p className="section-label">{t('Atelier')}</p>
          <h1>{t('Pannes')}</h1>
          <p>{t('Les pannes signalées par les chantiers, jusqu’à la réparation.')}</p>
        </div>
        <TotalCount value={meta?.total ?? items.length} label={t('Pannes')} loading={loading} />
      </section>
      {(error ?? detailError) && <div className="form-alert" role="alert">{error ?? detailError}</div>}
      <section className="inventory-panel">
        <div className="filter-bar">
          <SearchField label={t('Rechercher')} value={search} onChange={(value) => { setSearch(value); setPage(1) }} placeholder={t('Code machine, marque ou description…')} />
          <div className="filter-toolbar-actions">
            <FilterToggleButton label={t('Filtres')} active={showFilters} count={status ? 1 : 0} onClick={() => setShowFilters(true)} />
            {canReport && <ToolbarIconButton icon="add" label={t('Signaler une panne')} onClick={() => setReporting(true)} />}
            <ToolbarIconButton icon="refresh" label={t('Actualiser')} disabled={loading} onClick={() => void reload()} />
            <ClearFiltersButton count={status ? 1 : 0} onClear={() => { setStatus(''); setPage(1) }} />
          </div>
        </div>
        {loading ? (
          <div className="table-state"><LoadingSpinner label={t('Chargement…')} /></div>
        ) : items.length ? (
          <div className="equipment-table-wrap">
            <table className="equipment-table">
              <thead><tr><th>{t('Référence')}</th><th>{t('Machine')}</th><th>{t('La panne')}</th><th>{t('Chantier')}</th><th>{t('Signalée le')}</th><th>{t('Arrêt')}</th><th>{t('Statut')}</th></tr></thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} {...clickableRow(() => select(item.id))}>
                    <td><strong>{item.reference}</strong></td>
                    <td>{item.equipment.asset_code}</td>
                    <td className="breakdown-cell">{item.description}</td>
                    <td>{item.project?.name ?? '—'}</td>
                    <td>{formatDate(item.reported_on)}</td>
                    <td>{stoppedLabel(item)}</td>
                    <td><em className={`insurance-status ${breakdownStatusClass[item.status]}`}>{breakdownStatusLabel(item.status)}</em></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="maintenance" title={t('Aucune panne')} description={t('Quand une machine tombe en panne, signalez-la ici avec une photo.')} />
        )}
        {!loading && meta && <Pagination meta={meta} onPageChange={setPage} />}
      </section>
      {showFilters && (
        <FilterDrawer section={t('Pannes')} onClose={() => setShowFilters(false)}>
          <FilterGroup>
            <label>
              <span>{t('Statut')}</span>
              <SearchableSelect ariaLabel={t('Statut')} value={status} onChange={(value) => { setStatus(value); setPage(1) }} placeholder={t('Tous les statuts')}
                options={[{ value: 'open', label: t('Pas encore réparées') }, ...STATUSES.map((value) => ({ value, label: breakdownStatusLabel(value) }))]} />
            </label>
          </FilterGroup>
        </FilterDrawer>
      )}
      {reporting && <BreakdownReportForm onClose={() => setReporting(false)} onReported={(breakdown) => { setReporting(false); changed(breakdown); select(breakdown.id) }} />}
      {selected && <BreakdownDetails key={selected.id} breakdown={selected} canRepair={canRepair} catalogs={options?.catalogs ?? []} employees={options?.employees ?? []} onClose={() => select(null)} onChanged={changed} onOpenEquipment={relatedEquipmentContext ? setEquipmentId : undefined} />}
      {equipmentId !== null && relatedEquipmentContext && <RelatedEquipmentDetailPanel key={equipmentId} equipmentId={equipmentId} {...relatedEquipmentContext} onClose={() => setEquipmentId(null)} />}
    </main>
  )
}
