import { useState } from 'react'
import { fr } from '../../../i18n/fr'
import { localized, operationPhrase as t } from '../../../i18n/operations'
import { ActionIcon } from '../../../shared/components/ActionIcon'
import { Modal } from '../../../shared/components/Modal'
import { Pagination } from '../../../shared/components/Pagination'
import { downloadWorkbook } from '../../../shared/excelWorkbook'
import { formatAmount, formatDate } from '../../../shared/format'
import { catalogBadgeStyle, catalogLabel } from '../catalogs'
import {
  buildMaintenanceWorkbook,
  counterUnitLabel,
  doneOperations,
  maintenanceOperationLabel,
  technicianName,
  type MaintenanceProfile,
} from '../maintenance'
import type { CatalogOption, EquipmentMaintenance } from '../types'

const PAGE_SIZE = 10

/** Every intervention on one machine, page by page, with an Excel export. */
export function MaintenanceLogsDialog({
  maintenances,
  profile,
  assetCode,
  catalogs,
  canManage,
  canDelete,
  onEdit,
  onDelete,
  onClose,
}: {
  maintenances: EquipmentMaintenance[]
  profile: MaintenanceProfile
  assetCode: string
  catalogs: CatalogOption[]
  canManage: boolean
  canDelete: boolean
  onEdit: (maintenance: EquipmentMaintenance) => void
  onDelete: (maintenance: EquipmentMaintenance) => void
  onClose: () => void
}) {
  const [page, setPage] = useState(1)
  const unit = counterUnitLabel(profile.unit)
  const lastPage = Math.max(1, Math.ceil(maintenances.length / PAGE_SIZE))
  const currentPage = Math.min(page, lastPage)
  const visible = maintenances.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  function exportExcel() {
    downloadWorkbook(
      buildMaintenanceWorkbook(maintenances, profile, assetCode, catalogs),
      `maintenance-${assetCode}-${new Date().toISOString().slice(0, 10)}`,
    )
  }

  return (
    <Modal title={localized(`Maintenance — ${assetCode}`, `الصيانة — ${assetCode}`)} size="wide" onClose={onClose}>
      <div className="fuel-dialog">
        <div className="fuel-dialog-toolbar">
          <span>{fr.maintenance.count(maintenances.length)}</span>
          <button type="button" className="secondary-button fuel-export" onClick={exportExcel} disabled={maintenances.length === 0}>
            <ActionIcon name="download" />
            {t('Exporter Excel')}
          </button>
        </div>
        <div className="fuel-table-scroll">
          <table className="fuel-table maintenance-table">
            <thead>
              <tr>
                <th>{t('Date')}</th>
                <th className="fuel-text-cell">{t('Type')}</th>
                {profile.unit !== null && <th>{unit}</th>}
                <th className="fuel-text-cell">{t('Opérations')}</th>
                <th className="fuel-text-cell">{t('Technicien')}</th>
                <th>{t('Coût')}</th>
                <th>{t('Prochaine')}</th>
                {canManage && <th aria-label={t('Actions')} />}
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => {
                const operations = doneOperations(item).map(maintenanceOperationLabel)
                const next = [
                  item.next_maintenance_date ? formatDate(item.next_maintenance_date) : null,
                  item.next_maintenance_engine_hours ? `${formatAmount(item.next_maintenance_engine_hours)} ${unit}` : null,
                ].filter(Boolean).join(' · ')
                return (
                  <tr key={item.id} title={item.observations ?? undefined}>
                    <td>{formatDate(item.maintenance_date)}</td>
                    <td className="fuel-text-cell"><span className="status-badge" style={catalogBadgeStyle(catalogs, 'maintenance_type', item.intervention_type)}>{catalogLabel(catalogs, 'maintenance_type', item.intervention_type)}</span></td>
                    {profile.unit !== null && <td>{item.engine_hours === null ? '—' : formatAmount(item.engine_hours)}</td>}
                    <td className="fuel-text-cell maintenance-operations-cell" title={operations.join(', ')}>{operations.length ? operations.join(', ') : '—'}</td>
                    <td className="fuel-text-cell">{technicianName(item) ?? '—'}</td>
                    <td>{item.cost === null ? '—' : formatAmount(item.cost)}</td>
                    <td>{next || '—'}</td>
                    {canManage && (
                      <td className="fuel-row-actions">
                        <button type="button" aria-label={fr.common.edit} title={fr.common.edit} onClick={() => onEdit(item)}><ActionIcon name="edit" /></button>
                        {canDelete && <button type="button" aria-label={fr.common.delete} title={fr.common.delete} onClick={() => onDelete(item)}><ActionIcon name="delete" /></button>}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <Pagination
          meta={{
            current_page: currentPage,
            last_page: lastPage,
            from: maintenances.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0,
            to: Math.min(currentPage * PAGE_SIZE, maintenances.length),
            total: maintenances.length,
          }}
          onPageChange={setPage}
          label={t('Pages des interventions')}
        />
      </div>
    </Modal>
  )
}
