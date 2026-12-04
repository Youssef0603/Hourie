import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BreakdownDetails } from './BreakdownDetails'
import type { Breakdown } from '../types'

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))

vi.mock('../../../shared/api/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/api/http')>()),
  apiRequest,
  initializeCsrfProtection: vi.fn(),
}))

const breakdown: Breakdown = {
  id: 3, reference: 'PN-0003', status: 'reported', equipment: { id: 158, asset_code: 'A.H-CAM-158', brand: 'SINOTRUK', model: null },
  meter_unit: 'km', project: { id: 1, name: 'Bassam' }, reported_on: '2026-12-02', reported_by: 'Koffi', description: 'Fuite hydraulique',
  is_stopped: true, days_stopped: 2, taken_by: null, taken_on: null, expected_on: null, repaired_on: null, repairer: null, closed_by: null,
  repair_description: null, cost: null, photos: [],
}
const catalogs = [{ id: 1, group: 'maintenance_type' as const, code: 'mechanical', label_fr: 'Mécanique', label_ar: null, color: null, sort_order: 1, is_active: true }]

describe('BreakdownDetails', () => {
  it('lets the workshop take a breakdown with an expected date', async () => {
    apiRequest.mockResolvedValue({ data: { ...breakdown, status: 'in_progress' } })
    const onChanged = vi.fn()
    render(<BreakdownDetails breakdown={breakdown} canRepair catalogs={catalogs} employees={[]} onClose={vi.fn()} onChanged={onChanged} />)
    expect(screen.getByText('À l’arrêt depuis 2 j')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Je m’en occupe' }))
    await userEvent.type(screen.getByLabelText('Réparation prévue le'), '2026-12-06')
    await userEvent.click(screen.getByRole('button', { name: 'Prendre en charge' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    const [path, init] = apiRequest.mock.calls[0]
    expect(path).toBe('/api/v1/breakdowns/3/take')
    expect((init.body as FormData).get('expected_on')).toBe('2026-12-06')
  })

  it('offers no action to someone who only reports', () => {
    render(<BreakdownDetails breakdown={breakdown} canRepair={false} catalogs={catalogs} employees={[]} onClose={vi.fn()} onChanged={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Elle est réparée' })).not.toBeInTheDocument()
  })
})
