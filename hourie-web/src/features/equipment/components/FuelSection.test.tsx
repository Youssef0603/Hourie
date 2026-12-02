import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FuelSection } from './FuelSection'
import { fuelMeterUnit, takesFuel } from '../fuel'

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
    render(<FuelSection equipmentId={5} categoryCode="truck_dumper" employees={[{ id: 7, name: 'Koffi' }]} canManage canDelete={false} onChanged={onChanged} />)

    expect(await screen.findAllByText('4 km/L')).toHaveLength(2)
    expect(screen.getByText('25 L/100 km')).toBeInTheDocument()
    expect(screen.getAllByTitle('Consommation anormale')).toHaveLength(2) // month badge + row
    expect(screen.getByText('Départ')).toBeInTheDocument()
    expect(screen.getByText('Novembre 2026')).toBeInTheDocument()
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
