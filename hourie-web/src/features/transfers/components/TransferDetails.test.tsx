import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TransferDetails } from './TransferDetails'
import type { Transfer } from '../types'

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))

vi.mock('../../../shared/api/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/api/http')>()),
  apiRequest,
  initializeCsrfProtection: vi.fn(),
}))

const base: Transfer = {
  id: 7, reference: 'TR-0007', status: 'requested', category: { id: 8, code: 'truck_dumper', name: 'Camions et bennes' },
  equipment: null, meter_unit: 'km', from_project: null, to_project: { id: 2, name: 'Bassam' }, to_location: null,
  requested_by: 'Ing. Kouassi', requested_by_employee_id: null, needed_on: '2026-12-10', planned_on: null, departed_on: null,
  departure_reading: null, departure_confirmed: true, arrived_on: null, arrival_reading: null, arrival_condition: null,
  notes: null, closing_note: null, created_by: null, created_at: null, events: [],
}

describe('TransferDetails', () => {
  it('lists the trucks with their site and status, and plans the one picked', async () => {
    apiRequest.mockImplementation((path: string) => path.startsWith('/api/v1/transfer-availability')
      ? Promise.resolve({ data: [
        { id: 1, asset_code: 'A.H-CAM-018', brand: 'Volvo', model: null, condition: 'good', usage_status: 'in_use', project: { id: 5, name: 'Barrage B13' }, location: null, last_filled_on: null, open_transfer: null },
        { id: 2, asset_code: 'A.H-CAM-022', brand: 'SINOTRUK', model: null, condition: 'good', usage_status: null, project: { id: 6, name: 'Gesco' }, location: null, last_filled_on: null, open_transfer: null },
        { id: 3, asset_code: 'A.H-CAM-030', brand: 'MAN', model: null, condition: 'good', usage_status: null, project: { id: 6, name: 'Gesco' }, location: null, last_filled_on: null, open_transfer: { id: 4, reference: 'TR-0004', status: 'planned' } },
      ] })
      : Promise.resolve({ data: { ...base, status: 'planned', equipment: { id: 2, asset_code: 'A.H-CAM-022', brand: 'SINOTRUK', model: null, category_code: 'truck_dumper' }, from_project: { id: 6, name: 'Gesco' } } }))
    const onChanged = vi.fn()
    render(<TransferDetails transfer={base} canManage onClose={vi.fn()} onChanged={onChanged} />)

    await userEvent.click(screen.getByRole('button', { name: 'Choisir le matériel' }))
    expect(await screen.findByText('A.H-CAM-022')).toBeInTheDocument()
    expect(screen.getByText('Libre')).toBeInTheDocument()
    expect(screen.getByText('En utilisation')).toBeInTheDocument()
    const radios = screen.getAllByRole('radio')
    expect(radios.at(-1)).toBeDisabled() // already promised on TR-0004

    await userEvent.click(radios[0])
    await userEvent.click(screen.getByRole('button', { name: 'Planifier ce matériel' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    const plan = apiRequest.mock.calls.find(([path]) => path === '/api/v1/transfers/7/plan')!
    expect(JSON.parse(plan[1].body)).toMatchObject({ equipment_id: 2, planned_on: '2026-12-10' })
  })

  it('narrows the machines by code, brand or site', async () => {
    apiRequest.mockResolvedValue({ data: [
      { id: 1, asset_code: 'A.H-CAM-018', brand: 'Volvo', model: null, condition: 'good', usage_status: null, project: { id: 5, name: 'Barrage B13' }, location: null, last_filled_on: null, open_transfer: null },
      { id: 2, asset_code: 'A.H-CAM-022', brand: 'SINOTRUK', model: null, condition: 'good', usage_status: null, project: { id: 6, name: 'Gesco' }, location: null, last_filled_on: null, open_transfer: null },
    ] })
    render(<TransferDetails transfer={base} canManage onClose={vi.fn()} onChanged={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Choisir le matériel' }))
    await screen.findByText('A.H-CAM-018')

    await userEvent.type(screen.getByLabelText('Rechercher une machine'), 'gesco')
    expect(screen.queryByText('A.H-CAM-018')).not.toBeInTheDocument()
    expect(screen.getByText('A.H-CAM-022')).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('Rechercher une machine'))
    await userEvent.type(screen.getByLabelText('Rechercher une machine'), 'zzz')
    expect(screen.getByText('Aucune machine ne correspond à cette recherche.')).toBeInTheDocument()
  })

  it('records an arrival with damage only with a description', async () => {
    apiRequest.mockResolvedValue({ data: { ...base, status: 'received' } })
    const planned = { ...base, status: 'planned' as const, equipment: { id: 2, asset_code: 'A.H-CAM-022', brand: 'SINOTRUK', model: null, category_code: 'truck_dumper' } }
    render(<TransferDetails transfer={planned} canManage onClose={vi.fn()} onChanged={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Il est arrivé' }))
    expect(screen.getByText(/il sera enregistré à cette date, marqué non confirmé/)).toBeInTheDocument()
    await userEvent.click(screen.getByLabelText('Dommage constaté'))
    expect(screen.getByLabelText('Quel dommage ?')).toBeRequired()
    await userEvent.type(screen.getByLabelText('Quel dommage ?'), 'Rétroviseur cassé')
    await userEvent.type(screen.getByLabelText('Kilométrage (km)'), '48262')
    await userEvent.click(screen.getByRole('button', { name: 'Confirmer l’arrivée' }))

    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/api/v1/transfers/7/receive', expect.anything()))
    const body = JSON.parse(apiRequest.mock.calls.at(-1)![1].body)
    expect(body).toMatchObject({ arrival_condition: 'damaged', note: 'Rétroviseur cassé', arrival_reading: 48262 })
  })

  it('shows no actions to someone who cannot manage transfers', () => {
    render(<TransferDetails transfer={base} canManage={false} onClose={vi.fn()} onChanged={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Choisir le matériel' })).not.toBeInTheDocument()
  })
})
