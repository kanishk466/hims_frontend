/**
 * A record saved with every optional field blank comes back from the server with those fields
 * set to null. Each master's edit form must load it, leave the optional fields alone, and save.
 * Before the null convention, the form sent nothing and failed without a message.
 *
 * The API modules are wrapped so their reads return the server's nulls; the saves run for real
 * against the demo data, and are spied so the payload can be checked.
 */
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loginAs, renderWithProviders } from '@/test/utils'
import { DepartmentFormModal } from './DepartmentFormModal'
import { DoctorFormModal } from './DoctorFormModal'
import { PanelFormModal } from './PanelFormModal'
import { ScheduleFormModal } from './ScheduleFormModal'
import { ServiceFormModal } from './ServiceFormModal'
import { UserFormModal } from '@/features/users/UserFormModal'
import { PatientFormModal } from '@/features/opd/PatientFormModal'
import { listDepartments } from '@/api/departments'
import { listDoctors } from '@/api/doctors'
import { listPanels } from '@/api/panels'
import { listSchedules } from '@/api/schedules'
import { listServices } from '@/api/services'
import { listUsers } from '@/api/users'
import { getPatient, searchPatients } from '@/api/patients'
import { updateDrug } from '@/api/drugs'
import { renderRoute } from '@/test/utils'
import { updateDepartment } from '@/api/departments'
import { updateDoctor } from '@/api/doctors'
import { updatePanel } from '@/api/panels'
import { updateSchedule } from '@/api/schedules'
import { updateService } from '@/api/services'
import { updateUser } from '@/api/users'
import { updatePatient } from '@/api/patients'

vi.mock('@/api/departments', async (orig) => {
  const actual = await orig<typeof import('@/api/departments')>()
  return {
    ...actual,
    listDepartments: vi.fn(async (...a: Parameters<typeof actual.listDepartments>) => (await actual.listDepartments(...a)).map((d) => ({ ...d, code: null }))),
    updateDepartment: vi.fn(actual.updateDepartment),
  }
})
vi.mock('@/api/doctors', async (orig) => {
  const actual = await orig<typeof import('@/api/doctors')>()
  return {
    ...actual,
    listDoctors: vi.fn(async (...a: Parameters<typeof actual.listDoctors>) => (await actual.listDoctors(...a)).map((d) => ({ ...d, mobile: null }))),
    updateDoctor: vi.fn(actual.updateDoctor),
  }
})
vi.mock('@/api/panels', async (orig) => {
  const actual = await orig<typeof import('@/api/panels')>()
  return {
    ...actual,
    listPanels: vi.fn(async (...a: Parameters<typeof actual.listPanels>) =>
      (await actual.listPanels(...a)).map((p) => ({ ...p, contactPerson: null, phone: null, email: null, address: null, gstin: null }))),
    updatePanel: vi.fn(actual.updatePanel),
  }
})
vi.mock('@/api/services', async (orig) => {
  const actual = await orig<typeof import('@/api/services')>()
  return {
    ...actual,
    listServices: vi.fn(async (...a: Parameters<typeof actual.listServices>) => (await actual.listServices(...a)).map((s) => ({ ...s, sac: null }))),
    updateService: vi.fn(actual.updateService),
  }
})
vi.mock('@/api/schedules', async (orig) => {
  const actual = await orig<typeof import('@/api/schedules')>()
  return {
    ...actual,
    listSchedules: vi.fn(async (...a: Parameters<typeof actual.listSchedules>) => (await actual.listSchedules(...a)).map((s) => ({ ...s, room: null }))),
    updateSchedule: vi.fn(actual.updateSchedule),
  }
})
vi.mock('@/api/users', async (orig) => {
  const actual = await orig<typeof import('@/api/users')>()
  return {
    ...actual,
    listUsers: vi.fn(async () => (await actual.listUsers()).map((u) => ({ ...u, email: null }))),
    updateUser: vi.fn(actual.updateUser),
  }
})
vi.mock('@/api/drugs', async (orig) => {
  const actual = await orig<typeof import('@/api/drugs')>()
  return {
    ...actual,
    listDrugs: vi.fn(async (...a: Parameters<typeof actual.listDrugs>) => {
      const page = await actual.listDrugs(...a)
      return { ...page, items: page.items.map((d) => ({ ...d, manufacturer: null, drugClass: null })) }
    }),
    updateDrug: vi.fn(actual.updateDrug),
  }
})
vi.mock('@/api/patients', async (orig) => {
  const actual = await orig<typeof import('@/api/patients')>()
  return {
    ...actual,
    getPatient: vi.fn(async (id: string) => {
      const p = await actual.getPatient(id)
      return { ...p, altMobile: null, email: null, addressLine: null, city: null, pinCode: null, idProofNo: null, abhaNumber: null, guardianName: null }
    }),
    updatePatient: vi.fn(actual.updatePatient),
  }
})

const spies = { updateDepartment, updateDoctor, updatePanel, updateService, updateSchedule, updateUser, updatePatient, updateDrug }

beforeEach(async () => {
  for (const s of Object.values(spies)) vi.mocked(s).mockClear()
  await loginAs('admin')
})

/** The first save call's payload. */
const sentTo = (spy: unknown) => (spy as { mock: { calls: unknown[][] } }).mock.calls[0]![1] as Record<string, unknown>

describe('masters: a record with blank optional fields saves', () => {
  it('panel', async () => {
    const panel = (await listPanels())[0]!
    renderWithProviders(<PanelFormModal opened onClose={() => {}} panel={panel} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Save panel' }))
    await waitFor(() => expect(updatePanel).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('form-error-summary')).toBeNull()
    expect(sentTo(updatePanel)).toMatchObject({ contactPerson: '', phone: '', email: '', address: '', gstin: '' })
  })

  it('panel keeps its money settings on a plain re-save (BUG-059)', async () => {
    const base = (await listPanels())[0]!
    const panel = { ...base, contract: { ...base.contract, creditLimitPaise: 50000 }, coverage: { ...base.coverage, copayPercent: 20, perVisitCapPaise: 30000 } }
    renderWithProviders(<PanelFormModal opened onClose={() => {}} panel={panel} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Save panel' }))
    await waitFor(() => expect(updatePanel).toHaveBeenCalledTimes(1))
    const sent = sentTo(updatePanel) as { coverage: { perVisitCapPaise: number; copayPercent: number }; contract: { creditLimitPaise: number } }
    expect(sent.coverage.perVisitCapPaise).toBe(30000)
    expect(sent.coverage.copayPercent).toBe(20)
    expect(sent.contract.creditLimitPaise).toBe(50000)
  })

  it('doctor', async () => {
    const doctor = (await listDoctors())[0]!
    renderWithProviders(<DoctorFormModal opened onClose={() => {}} doctor={doctor} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updateDoctor).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('form-error-summary')).toBeNull()
    expect(sentTo(updateDoctor)).toMatchObject({ mobile: '' })
  })

  it('service', async () => {
    const service = (await listServices())[0]!
    renderWithProviders(<ServiceFormModal opened onClose={() => {}} service={service} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updateService).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('form-error-summary')).toBeNull()
    expect(sentTo(updateService)).toMatchObject({ sac: '' })
  })

  it('department with a blank code sends no code, so the current code is kept', async () => {
    const department = (await listDepartments())[0]!
    renderWithProviders(<DepartmentFormModal opened onClose={() => {}} department={department} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updateDepartment).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('form-error-summary')).toBeNull()
    expect(sentTo(updateDepartment).code).toBeUndefined()
  })

  it('schedule', async () => {
    const schedule = (await listSchedules())[0]!
    const doctor = (await listDoctors()).find((d) => d.id === schedule.doctorId)!
    renderWithProviders(<ScheduleFormModal opened onClose={() => {}} doctor={doctor} schedule={schedule} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Save session' }))
    await waitFor(() => expect(updateSchedule).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('form-error-summary')).toBeNull()
    expect(sentTo(updateSchedule)).toMatchObject({ room: '' })
  })

  it('user', async () => {
    const user = (await listUsers())[0]!
    renderWithProviders(<UserFormModal opened onClose={() => {}} user={user} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('form-error-summary')).toBeNull()
    expect(sentTo(updateUser)).toMatchObject({ email: '' })
  })

  it('patient', async () => {
    const brief = (await searchPatients('', 1))[0]!
    const patient = await getPatient(brief.id)
    renderWithProviders(<PatientFormModal opened onClose={() => {}} patient={patient} onSaved={() => {}} onOpenExisting={() => {}} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updatePatient).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('form-error-summary')).toBeNull()
    expect(sentTo(updatePatient)).toMatchObject({ email: '', altMobile: '' })
  })

  it('drug (from the drugs page)', async () => {
    renderRoute('/masters/drugs')
    await userEvent.click((await screen.findAllByRole('button', { name: /Actions for/ }))[0]!)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updateDrug).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('form-error-summary')).toBeNull()
    expect(sentTo(updateDrug)).toMatchObject({ manufacturer: '', drugClass: '' })
  })
})
