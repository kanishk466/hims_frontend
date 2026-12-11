import { Loader, Stack, Tabs } from '@mantine/core'
import { IconUserPlus, IconUsers } from '@tabler/icons-react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { FormPage } from '@/components/FormPage'
import type { Patient } from '@/types/opd'
import { PatientForm } from './PatientForm'
import { usePatient } from './queries'
import { RegisteredPatientsPanel } from './RegisteredPatientsPanel'

const LIST_PATH = '/opd/patients'

/**
 * OPD Spec screens 1–2: register a new patient (Stage 7-Patients). Full screen since the
 * App modifications (11-Dec). `?familyOf=<id>` registers a family member on the same mobile:
 * contact, address and emergency contact start from that patient.
 */
export function RegisterPatientPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'registered' ? 'registered' : 'new'
  const prefill = params.get('prefill') ?? ''
  const familyOfId = params.get('familyOf')
  const { data: head, isLoading } = usePatient(familyOfId)
  const back = () => navigate(LIST_PATH)

  if (familyOfId && isLoading) return <Loader />
  const initial = head
    ? {
        mobile: head.mobile,
        addressLine: head.addressLine ?? '',
        city: head.city ?? '',
        pinCode: head.pinCode ?? '',
        emergencyName: head.emergencyName ?? '',
        emergencyMobile: head.emergencyMobile ?? '',
        emergencyAddress: head.emergencyAddress ?? '',
        category: head.category,
      }
    : undefined

  const form = (
    <PatientForm
      key={familyOfId ?? 'new'}
      patient={null}
      prefill={prefill}
      initial={initial}
      familyOf={head ? { id: head.id, uhid: head.uhid, name: head.name } : undefined}
      onCancel={back}
      onSaved={(p: Patient) => navigate(LIST_PATH, { state: { registered: p } })}
      onOpenExisting={(p) => navigate(`/opd/patients/${p.id}`)}
    />
  )

  // The Patient Registration menu screen: register, or search those already registered.
  if (location.pathname === '/opd/registration' && !head)
    return (
      <Stack gap="md">
        <Tabs value={tab} onChange={(v) => setParams(v === 'registered' ? { tab: 'registered' } : {}, { replace: true })}>
          <Tabs.List>
            <Tabs.Tab value="new" leftSection={<IconUserPlus size={16} />}>
              New registration
            </Tabs.Tab>
            <Tabs.Tab value="registered" leftSection={<IconUsers size={16} />}>
              Registered patients
            </Tabs.Tab>
          </Tabs.List>
        </Tabs>
        {tab === 'registered' ? (
          <RegisteredPatientsPanel />
        ) : (
          <FormPage title="Register new patient" onBack={back} width="100%">
            {form}
          </FormPage>
        )}
      </Stack>
    )

  return (
    <FormPage title={head ? `Register family member of ${head.name}` : 'Register new patient'} onBack={back} width="100%">
      {form}
    </FormPage>
  )
}
