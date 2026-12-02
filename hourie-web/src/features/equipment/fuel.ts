import { localized } from '../../i18n/operations'
import { buildSimpleWorkbook } from '../../shared/excelWorkbook'
import { formatDate } from '../../shared/format'
import type { EquipmentFuelLog, FuelMeterUnit, FuelSummary } from './types'

/** Categories that take no fuel: no fuel section on their page. */
const FUEL_FREE_CATEGORIES = ['formwork_scaffolding', 'portacabin']
const KILOMETRE_CATEGORIES = ['car', 'truck_dumper']

export function takesFuel(categoryCode: string) {
  return !FUEL_FREE_CATEGORIES.includes(categoryCode)
}

/** Kilometres for vehicles, engine hours for every other machine. */
export function fuelMeterUnit(categoryCode: string): FuelMeterUnit {
  return KILOMETRE_CATEGORIES.includes(categoryCode) ? 'km' : 'hours'
}

/** The fill-ups of one machine as an Excel sheet, oldest first, with a totals row. */
export function buildFuelLogWorkbook(
  logs: EquipmentFuelLog[],
  summary: FuelSummary,
  assetCode: string,
  periodLabel: string,
): Uint8Array {
  const km = summary.meter_unit === 'km'
  const rateLabel = km ? 'km/L' : 'L/h'
  const chronological = [...logs].reverse()

  return buildSimpleWorkbook({
    title: localized(`Suivi carburant — ${assetCode}`, `متابعة الوقود — ${assetCode}`),
    subtitle: localized(`Période : ${periodLabel} · exporté le ${formatDate(new Date().toISOString().slice(0, 10))}`, `الفترة: ${periodLabel} · تاريخ التصدير ${formatDate(new Date().toISOString().slice(0, 10))}`),
    sheetName: localized('Carburant', 'الوقود'),
    headers: [
      localized('Date', 'التاريخ'),
      km ? localized('Compteur (km)', 'العداد (كم)') : localized('Compteur (h)', 'العداد (س)'),
      km ? localized('Parcouru (km)', 'المسافة (كم)') : localized('Travaillé (h)', 'ساعات العمل'),
      localized('Litres', 'اللترات'),
      rateLabel,
      localized('Prix du litre (FCFA)', 'سعر اللتر (فرنك)'),
      localized('Coût (FCFA)', 'التكلفة (فرنك)'),
      km ? localized('Chauffeur', 'السائق') : localized('Opérateur', 'المشغّل'),
      localized('Chantier', 'ورشة العمل'),
      localized('Saisi par', 'أدخله'),
      localized('Anomalie', 'ملاحظة'),
      localized('Observations', 'ملاحظات'),
    ],
    rows: chronological.map((log) => [
      formatDate(log.filled_on),
      Number(log.meter_reading),
      log.usage_since_previous,
      Number(log.litres),
      log.rate,
      log.unit_price === null ? null : Number(log.unit_price),
      log.total_cost,
      log.operator?.name,
      log.project?.name,
      log.created_by?.name,
      log.is_abnormal ? localized('Consommation anormale', 'استهلاك غير طبيعي') : '',
      log.notes,
    ]),
    highlightedRows: chronological.flatMap((log, index) => (log.is_abnormal ? [index] : [])),
    footer: [
      localized('Total / moyenne', 'المجموع / المتوسط'),
      summary.last_reading,
      summary.usage,
      summary.total_litres,
      summary.average_rate,
      summary.average_unit_price,
      summary.total_cost,
      '', '', '', '', '',
    ],
  })
}
