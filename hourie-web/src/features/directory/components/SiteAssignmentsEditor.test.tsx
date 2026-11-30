import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it } from 'vitest'
import { SiteAssignmentsEditor } from './SiteAssignmentsEditor'
import { siteAssignmentsPayload, type SiteAssignmentDraft } from '../siteAssignments'

const projects = [{ id: 1, name: 'Bassam' }, { id: 2, name: 'Abidjan Tower' }, { id: 3, name: 'BX' }]
const saved: SiteAssignmentDraft[][] = []

function Harness({ initial }: { initial: SiteAssignmentDraft[] }) {
  const [rows, setRows] = useState(initial)
  return <SiteAssignmentsEditor rows={rows} projects={projects} onChange={(next) => { saved.push(next); setRows(next) }} />
}

it('lets one person work on several sites and drops a removed one', async () => {
  const user = userEvent.setup()
  render(<Harness initial={[
    { key: 'a', project_id: '1', project_role: 'Chef de projet', started_on: '2026-01-01' },
    { key: 'b', project_id: '2', project_role: 'Chef de projet', started_on: '' },
  ]} />)

  await user.click(screen.getByRole('button', { name: 'Ajouter un chantier' }))
  expect(screen.getAllByRole('button', { name: /Retirer le chantier/ })).toHaveLength(3)

  await user.click(screen.getByRole('button', { name: 'Retirer le chantier 2' }))

  expect(siteAssignmentsPayload(saved.at(-1) ?? [])).toEqual([
    { project_id: 1, project_role: 'Chef de projet', started_on: '2026-01-01' },
  ])
})
