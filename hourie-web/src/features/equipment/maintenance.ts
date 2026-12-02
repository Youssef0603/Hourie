import { fr } from '../../i18n/fr'
import { localized, operationPhrase as t } from '../../i18n/operations'
import { buildSimpleWorkbook } from '../../shared/excelWorkbook'
import { formatDate } from '../../shared/format'
import { catalogLabel } from './catalogs'
import type { CatalogOption, EquipmentMaintenance, FuelMeterUnit } from './types'

export type MaintenanceOperation =
  | 'oil_changed'
  | 'oil_filter_changed'
  | 'fuel_filter_changed'
  | 'air_filter_changed'
  | 'hydraulic_oil_changed'
  | 'greasing_done'
  | 'tyres_serviced'
  | 'brakes_serviced'
  | 'battery_serviced'
  | 'coolant_serviced'

export type MaintenanceProfile = {
  /** Counter read at the intervention: km, engine hours, or none (no engine). */
  unit: FuelMeterUnit | null
  operations: MaintenanceOperation[]
}

const ENGINE: MaintenanceOperation[] = ['oil_changed', 'oil_filter_changed', 'fuel_filter_changed', 'air_filter_changed']

const PROFILES: Record<string, MaintenanceProfile> = {
  car: { unit: 'km', operations: [...ENGINE, 'tyres_serviced', 'brakes_serviced', 'battery_serviced', 'coolant_serviced'] },
  truck_dumper: { unit: 'km', operations: [...ENGINE, 'tyres_serviced', 'brakes_serviced', 'battery_serviced', 'coolant_serviced'] },
  generator: { unit: 'hours', operations: [...ENGINE, 'battery_serviced', 'coolant_serviced'] },
  formwork_scaffolding: { unit: null, operations: [] },
  portacabin: { unit: null, operations: [] },
}
const HEAVY_MACHINES = ['earthmoving', 'compaction', 'road_equipment', 'concrete_equipment', 'tower_crane', 'hoist']
const HEAVY: MaintenanceProfile = { unit: 'hours', operations: [...ENGINE, 'hydraulic_oil_changed', 'greasing_done', 'battery_serviced', 'coolant_serviced'] }
const SMALL: MaintenanceProfile = { unit: 'hours', operations: [...ENGINE, 'greasing_done', 'battery_serviced'] }

/** What a maintenance of this kind of equipment records. */
export function maintenanceProfile(categoryCode: string): MaintenanceProfile {
  return PROFILES[categoryCode] ?? (HEAVY_MACHINES.includes(categoryCode) ? HEAVY : SMALL)
}

export function maintenanceOperationLabel(operation: MaintenanceOperation): string {
  switch (operation) {
    case 'oil_changed': return fr.maintenance.oil_changed
    case 'oil_filter_changed': return fr.maintenance.oil_filter_changed
    case 'fuel_filter_changed': return fr.maintenance.fuel_filter_changed
    case 'air_filter_changed': return fr.maintenance.air_filter_changed
    case 'battery_serviced': return fr.maintenance.battery
    case 'coolant_serviced': return fr.maintenance.coolant
    case 'hydraulic_oil_changed': return t('Huile hydraulique')
    case 'greasing_done': return t('Graissage')
    case 'tyres_serviced': return t('Pneus')
    case 'brakes_serviced': return t('Freins')
  }
}

const ALL_OPERATIONS: MaintenanceOperation[] = [...ENGINE, 'hydraulic_oil_changed', 'greasing_done', 'tyres_serviced', 'brakes_serviced', 'battery_serviced', 'coolant_serviced']

/** The operations ticked on this intervention, in a fixed order. */
export function doneOperations(maintenance: EquipmentMaintenance): MaintenanceOperation[] {
  return ALL_OPERATIONS.filter((operation) => maintenance[operation] === true)
}

export function counterUnitLabel(unit: FuelMeterUnit | null): string {
  return unit === 'km' ? 'km' : unit === 'hours' ? 'h' : ''
}

export function technicianName(maintenance: EquipmentMaintenance): string | null {
  return maintenance.technician?.name ?? maintenance.technician_name
}

/** Every intervention of one machine as an Excel sheet, oldest first, with the total cost. */
export function buildMaintenanceWorkbook(
  maintenances: EquipmentMaintenance[],
  profile: MaintenanceProfile,
  assetCode: string,
  catalogs: CatalogOption[],
): Uint8Array {
  const chronological = [...maintenances].reverse()
  const unit = counterUnitLabel(profile.unit)
  const withCounter = profile.unit !== null
  const totalCost = maintenances.reduce((sum, item) => sum + (item.cost === null ? 0 : Number(item.cost)), 0)
  const headers = [
    localized('Date', 'التاريخ'),
    localized('Type', 'النوع'),
    ...(withCounter ? [localized(`Compteur (${unit})`, `العداد (${unit})`), localized(`Prochaine à (${unit})`, `الصيانة التالية (${unit})`)] : []),
    localized('Prochaine date', 'التاريخ التالي'),
    localized('Opérations', 'العمليات'),
    localized('Huile (L)', 'الزيت (لتر)'),
    localized('Technicien', 'الفني'),
    localized('Coût (FCFA)', 'التكلفة (فرنك)'),
    localized('Saisi par', 'أدخله'),
    localized('Observations', 'ملاحظات'),
  ]

  return buildSimpleWorkbook({
    title: localized(`Maintenance — ${assetCode}`, `الصيانة — ${assetCode}`),
    subtitle: localized(
      `${maintenances.length} intervention(s) · exporté le ${formatDate(new Date().toISOString().slice(0, 10))}`,
      `${maintenances.length} عملية · تاريخ التصدير ${formatDate(new Date().toISOString().slice(0, 10))}`,
    ),
    sheetName: localized('Maintenance', 'الصيانة'),
    headers,
    rows: chronological.map((item) => [
      formatDate(item.maintenance_date),
      catalogLabel(catalogs, 'maintenance_type', item.intervention_type),
      ...(withCounter ? [
        item.engine_hours === null ? null : Number(item.engine_hours),
        item.next_maintenance_engine_hours === null ? null : Number(item.next_maintenance_engine_hours),
      ] : []),
      item.next_maintenance_date ? formatDate(item.next_maintenance_date) : '',
      doneOperations(item).map(maintenanceOperationLabel).join(', '),
      item.oil_quantity_litres === null ? null : Number(item.oil_quantity_litres),
      technicianName(item),
      item.cost === null ? null : Number(item.cost),
      item.created_by?.name,
      item.observations,
    ]),
    highlightedRows: chronological.flatMap((item, index) => (item.intervention_type === 'urgent' ? [index] : [])),
    footer: headers.map((_, index) => index === 0
      ? localized('Total', 'المجموع')
      : index === headers.length - 3 ? totalCost : ''),
  })
}
