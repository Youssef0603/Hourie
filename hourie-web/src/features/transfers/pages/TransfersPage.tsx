import { useCallback, useEffect, useState } from 'react'
import type { Language } from '../../../i18n/fr'
import { localized, operationPhrase as t } from '../../../i18n/operations'
import { clickableRow } from '../../../shared/clickableRow'
import { EmptyState } from '../../../shared/components/EmptyState'
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner'
import { Pagination } from '../../../shared/components/Pagination'
import { SearchField } from '../../../shared/components/SearchField'
import { SearchableSelect } from '../../../shared/components/SearchableSelect'
import { ClearFiltersButton, FilterDrawer, FilterGroup } from '../../../shared/components/FilterDrawer'
import { FilterToggleButton, ToolbarIconButton } from '../../../shared/components/ToolbarButtons'
import { TotalCount } from '../../../shared/components/TotalCount'
import { formatDate } from '../../../shared/format'
import { usePaginatedList } from '../../../shared/usePaginatedList'
import type { AuthenticatedUser } from '../../auth/types'
import { RelatedEquipmentDetailPanel } from '../../equipment/components/RelatedEquipmentDetailPanel'
import type { EquipmentFilterOptions } from '../../equipment/types'
import { fetchTransfer, listTransfers } from '../api'
import { TransferDetails } from '../components/TransferDetails'
import { TransferRequestForm } from '../components/TransferRequestForm'
import { transferMachineLabel, transferStatusLabel } from '../transferDisplay'
import type { Transfer, TransferFilters, TransferStatus } from '../types'
import './transfers.css'

const STATUSES: TransferStatus[] = ['requested', 'planned', 'in_transit', 'received', 'refused', 'cancelled']

/** Every transfer between sites, recorded by the logistics side as the calls come in. */
export function TransfersPage({
  canManage,
  options,
  initialTransferId = null,
  initialEquipmentId = null,
  onSelect,
  relatedEquipmentContext,
}: {
  canManage: boolean
  options: EquipmentFilterOptions | null
  initialTransferId?: number | null
  /** Opened from a machine: only that machine's transfers. */
  initialEquipmentId?: number | null
  onSelect?: (transferId: number | null) => void
  relatedEquipmentContext?: { user: AuthenticatedUser; language: Language; options: EquipmentFilterOptions | null }
}) {
  const [filters, setFilters] = useState<TransferFilters>({
    status: '', equipment_id: initialEquipmentId ? String(initialEquipmentId) : '', project_id: '', search: '',
  })
  const [showForm, setShowForm] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(initialTransferId)
  const [selected, setSelected] = useState<Transfer | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [relatedEquipmentId, setRelatedEquipmentId] = useState<number | null>(null)

  const load = useCallback((page: number) => listTransfers(page, filters), [filters])
  const { items, setItems, meta, setPage, loading, error, reload } = usePaginatedList<Transfer>(load, t('Impossible de charger les transferts.'))

  useEffect(() => {
    if (selectedId === null) {
      const timer = window.setTimeout(() => setSelected(null), 0)
      return () => window.clearTimeout(timer)
    }
    let active = true
    fetchTransfer(selectedId)
      .then((transfer) => { if (active) setSelected(transfer) })
      .catch(() => { if (active) { setSelectedId(null); setDetailError(t('Impossible d’ouvrir ce transfert.')) } })
    return () => { active = false }
  }, [selectedId])

  function select(id: number | null) {
    setSelectedId(id)
    onSelect?.(id)
  }

  function updateFilter(name: keyof TransferFilters, value: string) {
    setFilters((current) => ({ ...current, [name]: value }))
    setPage(1)
  }

  function changed(transfer: Transfer) {
    setSelected(transfer)
    setItems((all) => all.some((item) => item.id === transfer.id)
      ? all.map((item) => (item.id === transfer.id ? transfer : item))
      : [transfer, ...all])
  }

  const filterCount = [filters.status, filters.project_id].filter(Boolean).length
  const filteredMachine = filters.equipment_id ? items.find((item) => String(item.equipment?.id) === filters.equipment_id)?.equipment : null

  return (
    <main className="equipment-page asset-page">
      <section className="insurance-heading">
        <div>
          <p className="section-label">{t('Logistique')}</p>
          <h1>{t('Transferts')}</h1>
          <p>{t('Les demandes de matériel entre chantiers, du premier appel jusqu’à l’arrivée.')}</p>
        </div>
        <TotalCount value={meta?.total ?? items.length} label={t('Transferts')} loading={loading} />
      </section>
      {(error ?? detailError) && <div className="form-alert" role="alert">{error ?? detailError}</div>}

      <section className="inventory-panel">
        <div className="filter-bar">
          <SearchField label={t('Rechercher')} value={filters.search} onChange={(value) => updateFilter('search', value)} placeholder={t('TR-0042, code machine, demandeur…')} />
          <div className="filter-toolbar-actions">
            <FilterToggleButton label={t('Filtres')} active={showFilters} count={filterCount} onClick={() => setShowFilters(true)} />
            {canManage && options && <ToolbarIconButton icon="add" label={t('Nouvelle demande')} onClick={() => setShowForm(true)} />}
            <ToolbarIconButton icon="refresh" label={t('Actualiser')} disabled={loading} onClick={() => void reload()} />
            <ClearFiltersButton count={filterCount} onClear={() => { setFilters((current) => ({ ...current, status: '', project_id: '' })); setPage(1) }} />
          </div>
        </div>
        {filters.equipment_id && (
          <p className="transfer-machine-filter">
            {localized(`Transferts de ${filteredMachine?.asset_code ?? 'ce matériel'}`, `تحويلات ${filteredMachine?.asset_code ?? 'هذه المعدة'}`)}
            <button type="button" onClick={() => updateFilter('equipment_id', '')}>{t('Voir tous les transferts')}</button>
          </p>
        )}

        {loading ? (
          <div className="table-state"><LoadingSpinner label={t('Chargement…')} /></div>
        ) : items.length ? (
          <div className="equipment-table-wrap">
            <table className="equipment-table transfer-table">
              <thead>
                <tr>
                  <th>{t('Référence')}</th>
                  <th>{t('Matériel')}</th>
                  <th>{t('Trajet')}</th>
                  <th>{t('Demandé par')}</th>
                  <th>{t('Pour le')}</th>
                  <th>{t('Statut')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} {...clickableRow(() => select(item.id))}>
                    <td><strong>{item.reference}</strong></td>
                    <td>{transferMachineLabel(item)}</td>
                    <td>{item.from_project?.name ?? '…'} → {item.to_project?.name ?? '—'}</td>
                    <td>{item.requested_by ?? '—'}</td>
                    <td>{formatDate(item.needed_on) || '—'}</td>
                    <td><em className={`transfer-status ${item.status}`}>{transferStatusLabel(item.status)}</em></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="transfer" title={t('Aucun transfert')} description={canManage
            ? t('Quand un chantier appelle pour une machine, enregistrez sa demande avec Nouvelle demande.')
            : t('Les transferts entre chantiers apparaîtront ici.')} />
        )}
        {!loading && meta && <Pagination meta={meta} onPageChange={setPage} />}
      </section>

      {showFilters && (
        <FilterDrawer section={t('Transferts')} onClose={() => setShowFilters(false)}>
          <FilterGroup>
            <label>
              <span>{t('Statut')}</span>
              <SearchableSelect ariaLabel={t('Statut')} value={filters.status} onChange={(value) => updateFilter('status', value)} placeholder={t('Tous les statuts')}
                options={[{ value: 'open', label: t('En cours (pas encore reçus)') }, ...STATUSES.map((status) => ({ value: status, label: transferStatusLabel(status) }))]} />
            </label>
            <label>
              <span>{t('Chantier')}</span>
              <SearchableSelect ariaLabel={t('Chantier')} value={filters.project_id} onChange={(value) => updateFilter('project_id', value)} placeholder={t('Tous les chantiers')}
                options={(options?.projects ?? []).map((project) => ({ value: String(project.id), label: project.name }))} />
            </label>
          </FilterGroup>
        </FilterDrawer>
      )}
      {showForm && options && (
        <TransferRequestForm options={options} onClose={() => setShowForm(false)} onCreated={(transfer) => { setShowForm(false); changed(transfer); select(transfer.id) }} />
      )}
      {selected && (
        <TransferDetails
          key={selected.id}
          transfer={selected}
          canManage={canManage}
          onClose={() => select(null)}
          onChanged={changed}
          onOpenEquipment={relatedEquipmentContext ? setRelatedEquipmentId : undefined}
        />
      )}
      {relatedEquipmentId && relatedEquipmentContext && (
        <RelatedEquipmentDetailPanel key={relatedEquipmentId} equipmentId={relatedEquipmentId} {...relatedEquipmentContext} onClose={() => setRelatedEquipmentId(null)} />
      )}
    </main>
  )
}
