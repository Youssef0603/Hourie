import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FuelSection } from './FuelSection'
import { unzipSync, strFromU8 } from 'fflate'
import { buildFuelLogWorkbook, fuelMeterUnit, takesFuel } from '../fuel'

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))

vi.mock('../../../shared/api/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/api/http')>()),
  apiRequest,
  initializeCsrfProtection: vi.fn(),
}))

const summary = {
  meter_unit: 'km', fill_count: 2, total_litres: 200, total_cost: 160000, usage: 400,
  average_rate: 4, litres_per_100_km: 25, average_unit_price: 800, cost_per_unit: 200, last_reading: 10400,
}
const logs = [
  { id: 2, filled_on: '2026-11-05', litres: '100.00', unit_price: '800.00', total_cost: 80000, meter_reading: '10400.00', meter_unit: 'km', project: { id: 1, name: 'Bassam' }, operator: { id: 7, name: 'Koffi' }, notes: null, usage_since_previous: 400, rate: 4, is_abnormal: true, created_by: { id: 1, name: 'Admin' }, created_at: '' },
  { id: 1, filled_on: '2026-11-01', litres: '100.00', unit_price: '800.00', total_cost: 80000, meter_reading: '10000.00', meter_unit: 'km', project: null, operator: null, notes: null, usage_since_previous: null, rate: null, is_abnormal: false, created_by: null, created_at: '' },
]

describe('fuel meter by category', () => {
  it('counts km for vehicles, hours for machines and skips containers', () => {
    expect(fuelMeterUnit('truck_dumper')).toBe('km')
    expect(fuelMeterUnit('generator')).toBe('hours')
    expect(takesFuel('portacabin')).toBe(false)
    expect(takesFuel('earthmoving')).toBe(true)
  })
})

describe('FuelSection', () => {
  it('shows the averages, flags the abnormal fill-up and records a new one with the last price', async () => {
    apiRequest.mockImplementation((_path: string, init?: RequestInit) => init?.method === 'POST'
      ? Promise.resolve({ data: logs[0] })
      : Promise.resolve({ data: logs, summary }))
    const onChanged = vi.fn()
    render(<FuelSection equipmentId={5} assetCode="A.H-CAM-158" categoryCode="truck_dumper" employees={[{ id: 7, name: 'Koffi' }]} canManage canDelete={false} onChanged={onChanged} />)

    expect(await screen.findByText('4 km/L')).toBeInTheDocument()
    expect(screen.getByText('25 L/100 km')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Voir les 2 plein/ }))
    const dialog = screen.getByRole('dialog', { name: 'Pleins de carburant — A.H-CAM-158' })
    expect(dialog).toHaveTextContent('Départ')
    expect(dialog).toHaveTextContent('Koffi')
    expect(screen.getByTitle('Consommation anormale')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exporter Excel' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(apiRequest.mock.calls[0][0]).toMatch(/^\/api\/v1\/equipment\/5\/fuel-logs\?from=\d{4}-\d{2}-01$/)

    await userEvent.click(screen.getByRole('button', { name: 'Tout' }))
    await waitFor(() => expect(apiRequest).toHaveBeenLastCalledWith('/api/v1/equipment/5/fuel-logs'))

    await userEvent.click(screen.getByRole('button', { name: 'Ajouter un plein' }))
    expect(screen.getByLabelText(/Prix du litre/)).toHaveValue(800)
    await userEvent.type(screen.getByLabelText(/Compteur \(km\)/), '10800')
    await userEvent.type(screen.getByLabelText(/Litres/), '90')
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    const post = apiRequest.mock.calls.find(([, init]) => init?.method === 'POST')!
    expect(post[0]).toBe('/api/v1/equipment/5/fuel-logs')
    expect(post[1].method).toBe('POST')
    expect(JSON.parse(post[1].body)).toMatchObject({ litres: 90, unit_price: 800, meter_reading: 10800, operator_employee_id: 7 })
  })
})

describe('buildFuelLogWorkbook', () => {
  it('writes the fill-ups oldest first, numbers as numbers, the abnormal one in red and a totals row', () => {
    const files = unzipSync(buildFuelLogWorkbook(logs as never, summary as never, 'A.H-CAM-158', '3 mois'))
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml'])

    expect(sheet).toContain('Suivi carburant — A.H-CAM-158')
    expect(sheet.indexOf('10000')).toBeLessThan(sheet.indexOf('10400'))
    expect(sheet).toContain('<c r="B4" s="4"><v>10000</v></c>')
    expect(sheet).toContain('<c r="B5" s="8"><v>10400</v></c>')
    expect(sheet).toContain('Total / moyenne')
    expect(sheet).toContain('<c r="G6" s="6"><v>160000</v></c>')
  })
})
