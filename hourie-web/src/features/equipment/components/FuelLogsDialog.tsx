import { useState } from 'react'
import { fr } from '../../../i18n/fr'
import { localized, operationPhrase as t } from '../../../i18n/operations'
import { ActionIcon } from '../../../shared/components/ActionIcon'
import { Modal } from '../../../shared/components/Modal'
import { Pagination } from '../../../shared/components/Pagination'
import { downloadWorkbook } from '../../../shared/excelWorkbook'
import { formatAmount, formatDate } from '../../../shared/format'
import { buildFuelLogWorkbook } from '../fuel'
import type { EquipmentFuelLog, FuelSummary } from '../types'

const PAGE_SIZE = 10

/** Every fill-up of the chosen period, page by page, with an Excel export. */
export function FuelLogsDialog({
  logs,
  summary,
  assetCode,
  periodLabel,
  canManage,
  canDelete,
  onEdit,
  onDelete,
  onClose,
}: {
  logs: EquipmentFuelLog[]
  summary: FuelSummary
  assetCode: string
  periodLabel: string
  canManage: boolean
  canDelete: boolean
  onEdit: (log: EquipmentFuelLog) => void
  onDelete: (log: EquipmentFuelLog) => void
  onClose: () => void
}) {
  const [page, setPage] = useState(1)
  const km = summary.meter_unit === 'km'
  const lastPage = Math.max(1, Math.ceil(logs.length / PAGE_SIZE))
  const currentPage = Math.min(page, lastPage)
  const visible = logs.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  function exportExcel() {
    const workbook = buildFuelLogWorkbook(logs, summary, assetCode, periodLabel)
    downloadWorkbook(workbook, `carburant-${assetCode}-${new Date().toISOString().slice(0, 10)}`)
  }

  return (
    <Modal title={localized(`Pleins de carburant — ${assetCode}`, `تعبئات الوقود — ${assetCode}`)} size="wide" onClose={onClose}>
      <div className="fuel-dialog">
        <div className="fuel-dialog-toolbar">
          <span>{periodLabel} · {localized(`${logs.length} plein(s)`, `${logs.length} تعبئة`)}</span>
          <button type="button" className="secondary-button fuel-export" onClick={exportExcel} disabled={logs.length === 0}>
            <ActionIcon name="download" />
            {t('Exporter Excel')}
          </button>
        </div>
        <div className="fuel-table-scroll">
          <table className="fuel-table">
            <thead>
              <tr>
                <th>{t('Date')}</th>
                <th>{km ? 'km' : 'h'}</th>
                <th>{km ? t('Parcouru') : t('Travaillé')}</th>
                <th>{t('Litres')}</th>
                <th>{km ? 'km/L' : 'L/h'}</th>
                <th>{t('Coût')}</th>
                <th className="fuel-text-cell">{km ? t('Chauffeur') : t('Opérateur')}</th>
                <th className="fuel-text-cell">{t('Chantier')}</th>
                {canManage && <th aria-label={t('Actions')} />}
              </tr>
            </thead>
            <tbody>
              {visible.map((log) => (
                <tr key={log.id} className={log.is_abnormal ? 'abnormal' : undefined} title={log.notes ?? undefined}>
                  <td>{formatDate(log.filled_on)}</td>
                  <td>{formatAmount(log.meter_reading)}</td>
                  <td>{log.usage_since_previous === null ? <span className="fuel-muted">{t('Départ')}</span> : `+${formatAmount(log.usage_since_previous)}`}</td>
                  <td>{formatAmount(log.litres)}</td>
                  <td>
                    {log.rate === null ? '—' : formatAmount(log.rate)}
                    {log.is_abnormal && <em className="fuel-abnormal-dot" title={t('Consommation anormale')}>!</em>}
                  </td>
                  <td>{log.total_cost === null ? '—' : formatAmount(log.total_cost)}</td>
                  <td className="fuel-text-cell">{log.operator?.name ?? '—'}</td>
                  <td className="fuel-text-cell">{log.project?.name ?? '—'}</td>
                  {canManage && (
                    <td className="fuel-row-actions">
                      <button type="button" aria-label={fr.common.edit} title={fr.common.edit} onClick={() => onEdit(log)}><ActionIcon name="edit" /></button>
                      {canDelete && <button type="button" aria-label={fr.common.delete} title={fr.common.delete} onClick={() => onDelete(log)}><ActionIcon name="delete" /></button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          meta={{
            current_page: currentPage,
            last_page: lastPage,
            from: logs.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0,
            to: Math.min(currentPage * PAGE_SIZE, logs.length),
            total: logs.length,
          }}
          onPageChange={setPage}
          label={t('Pages des pleins')}
        />
      </div>
    </Modal>
  )
}
