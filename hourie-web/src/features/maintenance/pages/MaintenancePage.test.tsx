import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MaintenancePage } from './MaintenancePage'

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))

vi.mock('../../../shared/api/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/api/http')>()),
  apiRequest,
}))

const warning = (id: number, code: string, extra: Record<string, unknown>) => ({
  equipment: { id, asset_code: code, brand: 'SINOTRUK', model: null, current_project_assignment: { project: { id: 1, name: 'Bassam' } } },
  status: 'overdue', last_maintenance_date: '2026-09-15', next_maintenance_date: null, days_until_due: null,
  meter_unit: 'km', next_counter: 34800, current_counter: 35100, counter_remaining: -300, ...extra,
})

describe('MaintenancePage', () => {
  it('lists the machines due, says how far past or short of the service they are, and searches', async () => {
    apiRequest.mockResolvedValue({
      data: [warning(1, 'A.H-CAM-158', {}), warning(2, 'A.H-GEN-012', { status: 'due_soon', meter_unit: 'hours', next_counter: 1500, current_counter: 1480, counter_remaining: 20 })],
      summary: { overdue: 1, due_soon: 1, total: 2, horizon_days: 14, horizon_km: 500, horizon_hours: 50 },
    })
    render(<MaintenancePage relatedEquipmentContext={{ user: {} as never, language: 'fr', options: null }} />)

    const truck = (await screen.findByText('A.H-CAM-158')).closest('tr')!
    expect(within(truck).getByText('Dépassé de 300 km')).toBeInTheDocument()
    expect(within(truck).getByText('En retard')).toBeInTheDocument()
    expect(screen.getByText('Reste 20 h')).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Rechercher'), 'GEN')
    expect(screen.queryByText('A.H-CAM-158')).not.toBeInTheDocument()
  })
})
