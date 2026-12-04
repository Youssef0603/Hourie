import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { MaintenanceSection } from './MaintenanceSection'
import { buildMaintenanceWorkbook, maintenanceProfile } from '../maintenance'
import type { CatalogOption, Equipment, EquipmentMaintenance } from '../types'

const catalogs = [
  { id: 1, group: 'maintenance_type', code: 'mechanical', label_fr: 'Mécanique', label_ar: null, color: '#2563eb', sort_order: 1, is_active: true },
  { id: 2, group: 'maintenance_type', code: 'electrical', label_fr: 'Électrique', label_ar: null, color: '#d97706', sort_order: 2, is_active: true },
] as CatalogOption[]

function maintenance(overrides: Partial<EquipmentMaintenance>): EquipmentMaintenance {
  return {
    id: 1, maintenance_date: '2026-09-15', engine_hours: '15000.00', meter_unit: 'km', maintenance_interval_hours: '10000.00',
    next_maintenance_engine_hours: '25000.00', intervention_type: 'mechanical', oil_changed: true, oil_quantity_litres: '28.00',
    oil_filter_changed: true, fuel_filter_changed: null, air_filter_changed: null, battery_serviced: null, coolant_serviced: null,
    tyres_serviced: null, brakes_serviced: null, hydraulic_oil_changed: null, greasing_done: null, technician: null,
    technician_name: 'Garage Diallo', external_technician_phone: null, next_maintenance_date: '2027-03-15', cost: '185000.00',
    cost_currency: 'XOF', observations: null, created_by: { id: 1, name: 'Youssef' }, created_at: '',
    ...overrides,
  }
}

const history = [
  maintenance({ id: 3, maintenance_date: '2026-11-30', engine_hours: '24800.00', next_maintenance_engine_hours: '34800.00', next_maintenance_date: '2027-05-30', oil_changed: null, oil_quantity_litres: null, oil_filter_changed: null, tyres_serviced: true, brakes_serviced: true, cost: '420000.00' }),
  maintenance({ id: 2, maintenance_date: '2026-10-28', intervention_type: 'electrical', engine_hours: '20500.00', next_maintenance_engine_hours: null, next_maintenance_date: null, battery_serviced: true, oil_changed: null, oil_filter_changed: null, cost: '95000.00' }),
  maintenance({ id: 1 }),
]

function equipmentWith(maintenances: EquipmentMaintenance[]): Equipment {
  const maintenance_schedule = maintenances.length ? {
    status: 'due_soon', last_maintenance_date: '2026-11-30', next_maintenance_date: '2027-05-30', days_until_due: 177,
    meter_unit: 'km', next_counter: 34800, current_counter: 34500, counter_remaining: 300,
  } : null
  return { id: 158, asset_code: 'A.H-CAM-158', maintenances, maintenance_schedule } as unknown as Equipment
}

describe('maintenanceProfile', () => {
  it('reads km with tyres and brakes for trucks, hours with hydraulics for machines and no counter for containers', () => {
    expect(maintenanceProfile('truck_dumper')).toMatchObject({ unit: 'km' })
    expect(maintenanceProfile('truck_dumper').operations).toContain('tyres_serviced')
    expect(maintenanceProfile('earthmoving').operations).toContain('hydraulic_oil_changed')
    expect(maintenanceProfile('generator').operations).not.toContain('tyres_serviced')
    expect(maintenanceProfile('portacabin')).toEqual({ unit: null, operations: [] })
  })
})

describe('MaintenanceSection', () => {
  it('sums up the last and next maintenance and lists every intervention in the dialog', async () => {
    render(<MaintenanceSection equipment={equipmentWith(history)} categoryCode="truck_dumper" employees={[]} catalogs={catalogs} canManage canDelete hideHeading onChanged={async () => {}} />)

    expect(screen.getByText('30/11/2026')).toBeInTheDocument()
    expect(screen.getByText('Reste 300 km')).toBeInTheDocument()
    expect(screen.getByText('à 34 800 km')).toBeInTheDocument()
    expect(screen.getByText('ou le 30/05/2027')).toBeInTheDocument()
    expect(screen.getByText('À prévoir')).toBeInTheDocument()
    expect(screen.getByText('700 000 FCFA')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Voir les 3 intervention/ }))
    const dialog = screen.getByRole('dialog', { name: 'Maintenance — A.H-CAM-158' })
    expect(within(dialog).getAllByRole('row')).toHaveLength(4)
    expect(dialog).toHaveTextContent('Pneus, Freins')
    expect(dialog).toHaveTextContent('Batterie')
    expect(within(dialog).getByRole('button', { name: 'Exporter Excel' })).toBeEnabled()
  })

  it('asks for km and tyres on a truck, and no counter or engine checks on a container', async () => {
    const { unmount } = render(<MaintenanceSection equipment={equipmentWith([])} categoryCode="truck_dumper" employees={[]} catalogs={catalogs} canManage canDelete={false} hideHeading onChanged={async () => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter une intervention' }))
    expect(screen.getByText('Kilométrage (km)')).toBeInTheDocument()
    expect(screen.getByLabelText('Pneus')).toBeInTheDocument()
    unmount()

    render(<MaintenanceSection equipment={equipmentWith([])} categoryCode="portacabin" employees={[]} catalogs={catalogs} canManage canDelete={false} hideHeading onChanged={async () => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter une intervention' }))
    expect(screen.queryByText('Kilométrage (km)')).not.toBeInTheDocument()
    expect(screen.queryByText('Opérations effectuées')).not.toBeInTheDocument()
    expect(screen.getByText('Prochaine date')).toBeInTheDocument()
  })
})

describe('buildMaintenanceWorkbook', () => {
  it('exports oldest first with the km counters, the operations and the total cost', () => {
    const sheet = strFromU8(unzipSync(buildMaintenanceWorkbook(history, maintenanceProfile('truck_dumper'), 'A.H-CAM-158', catalogs))['xl/worksheets/sheet1.xml'])

    expect(sheet).toContain('Maintenance — A.H-CAM-158')
    expect(sheet).toContain('Compteur (km)')
    expect(sheet.indexOf('15000')).toBeLessThan(sheet.indexOf('24800'))
    expect(sheet).toContain('Pneus, Freins')
    expect(sheet).toContain('<v>700000</v>')
  })
})
