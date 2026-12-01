import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BondDetails } from './BondDetails'
import type { Bond } from '../types'

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))

vi.mock('../../../shared/api/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/api/http')>()),
  apiRequest,
}))

const bond: Bond = {
  id: 4, bond_type: 'performance', issuer: 'SGCI', amount: '25000000.00', currency: 'XOF',
  issued_on: '2025-03-01', expires_on: '2030-02-28', notes: null,
  project: { id: 2, name: 'Bassam', locations: [] }, location: null,
  documents: [], created_at: null, released_on: null, closing_note: null,
}

function renderDetails(current: Bond, onChanged = vi.fn()) {
  render(
    <BondDetails bond={current} onClose={vi.fn()} onEdit={vi.fn()} onRenew={vi.fn()} onChanged={onChanged} onDeleted={vi.fn()} />,
  )
  return onChanged
}

describe('BondDetails closing', () => {
  beforeEach(() => apiRequest.mockReset())

  it('releases a bond with a date and a reason', async () => {
    apiRequest.mockImplementation((path: unknown, init?: RequestInit) => {
      if (String(path).endsWith('/release')) return Promise.resolve({ data: { ...bond, ...JSON.parse(String(init?.body)) } })
      return Promise.resolve({ data: bond })
    })
    const onChanged = renderDetails(bond)

    await userEvent.click(screen.getByRole('button', { name: 'Libérer la caution' }))
    const dialog = await screen.findByRole('dialog', { name: 'Libérer la caution' })
    await userEvent.type(within(dialog).getByLabelText('Motif (facultatif)'), 'Fin du chantier')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Libérer' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ closing_note: 'Fin du chantier' })))
    const [, init] = apiRequest.mock.calls.find(([path]) => String(path).endsWith('/release'))!
    expect(JSON.parse(String(init.body))).toMatchObject({ closing_note: 'Fin du chantier', released_on: expect.any(String) })
  })

  it('shows a released bond as closed, without renewal, and can reopen it', async () => {
    const released = { ...bond, released_on: '2026-11-30', closing_note: 'Fin du chantier' }
    apiRequest.mockImplementation((path: unknown) =>
      Promise.resolve({ data: String(path).endsWith('/reopen') ? { ...released, released_on: null, closing_note: null } : released }),
    )
    const onChanged = renderDetails(released)

    expect(screen.getByText(/Caution libérée le/)).toBeVisible()
    expect(screen.getByText('Fin du chantier')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Renouveler' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Libérer la caution' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Rouvrir' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ released_on: null })))
  })
})
