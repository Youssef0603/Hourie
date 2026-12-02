import type { UserRoleCode } from '../auth/types'
import type { EquipmentSummary } from '../equipment/types'

export type ProjectStatus = string

export type Site = {
  id: number
  name: string
  code: string | null
  status: ProjectStatus
  address: string | null
  start_date: string | null
  expected_end_date: string | null
  notes: string | null
  responsible: { id: number; name: string } | null
  is_active: boolean
  active_equipment_count: number
  locations: Array<{
    id: number
    parent_id: number | null
    name: string
    location_type: string | null
  }>
  changes: SiteChange[]
}

export type SiteChange = {
  id: number
  action: 'created' | 'updated' | 'archived'
  actor: { id: number; name: string } | null
  occurred_at: string
}

export type CreateSitePayload = {
  name: string
  code: string | null
  status: ProjectStatus
  address: string | null
  start_date: string | null
  expected_end_date: string | null
  notes: string | null
  responsible_employee_id: number | null
  locations: string[]
}

export type UpdateSitePayload = Omit<CreateSitePayload, 'locations'> & {
  locations: Array<{ id: number | null; name: string }>
}

export type SiteDetails = Site & {
  equipment: EquipmentSummary[]
}

export type Employee = {
  id: number
  phone_number: string | null
  email: string | null
  passport_number: string | null
  employment_date: string | null
  birth_date: string | null
  name: string
  job_title: string
  is_active: boolean
  equipment_in_custody_count: number
  current_project: { id: number; name: string } | null
  /** Every site the person works on now; a person may work on several. */
  current_projects?: Array<{ id: number; name: string; project_role: string; started_on: string | null }>
  current_company_location: { id: number; name: string } | null
  user: { id: number; username: string; email: string | null; role: UserRoleCode; is_active: boolean } | null
}

export type EmployeeDetails = Employee & {
  equipment_in_custody: EquipmentSummary[]
  assigned_sites: Array<{ id: number; name: string }>
  project_assignments: Array<{
    id: number
    project: { id: number; name: string }
    project_role: string
    started_on: string | null
    ended_on: string | null
  }>
  /** Personal data: sent only to those who manage accounts. */
  health_insurance_policies?: Array<{
    id: number
    policy_number: string
    source: string | null
    starts_on: string | null
    ends_on: string | null
    cancelled_on?: string | null
    total_amount: string | null
  }>
}

export type CreateEmployeePayload = {
  name: string
  job_title: string
  phone_number: string | null
  passport_number: string | null
  employment_date: string | null
  birth_date: string | null
  /** Every site the person works on now; a site left out is ended today. */
  sites: Array<{ project_id: number; project_role: string; started_on: string | null }>
  company_location_id: number | null
  create_account: boolean
  email: string | null
  role: UserRoleCode | null
  password: string | null
  password_confirmation: string | null
}

export type UpdateEmployeePayload = {
  name: string
  job_title: string
  phone_number: string | null
  passport_number: string | null
  employment_date: string | null
  birth_date: string | null
  /** Every site the person works on now; a site left out is ended today. */
  sites: Array<{ project_id: number; project_role: string; started_on: string | null }>
  company_location_id: number | null
  /** Off: the account is kept but can no longer log in. */
  has_access: boolean
  /** Only to rename an existing account; a new account gets one generated from the name. */
  username?: string | null
  email: string | null
  role: UserRoleCode
  password: string | null
  password_confirmation: string | null
}
