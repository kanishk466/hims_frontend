import { Stack, Tabs } from '@mantine/core'
import { IconCalendarEvent, IconUserCheck } from '@tabler/icons-react'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { useCan } from '@/auth/useCan'
import { AppointmentsPage } from './AppointmentsPage'
import { CheckInPage } from './CheckInPage'

type Tab = 'appointments' | 'checkin'

/** Client change (09-Dec): Appointments and Check-in are merged into one menu item, as two tabs. */
export function FrontDeskPage() {
  const [params, setParams] = useSearchParams()
  const canBook = useCan('opd.appointments.view')
  const canCheckIn = useCan('opd.checkin.view')
  const asked = params.get('tab') as Tab | null
  const tab: Tab = asked === 'checkin' && canCheckIn ? 'checkin' : asked === 'appointments' && canBook ? 'appointments' : canBook ? 'appointments' : 'checkin'
  return (
    <Stack gap="md">
      <Tabs value={tab} onChange={(t) => setParams(t === 'checkin' ? { tab: 'checkin' } : {})} keepMounted={false}>
        <Tabs.List>
          {canBook && (
            <Tabs.Tab value="appointments" leftSection={<IconCalendarEvent size={16} />}>
              Appointments
            </Tabs.Tab>
          )}
          {canCheckIn && (
            <Tabs.Tab value="checkin" leftSection={<IconUserCheck size={16} />}>
              Check-in
            </Tabs.Tab>
          )}
        </Tabs.List>
      </Tabs>
      {tab === 'checkin' ? <CheckInPage /> : <AppointmentsPage />}
    </Stack>
  )
}

/** Old links to /opd/checkin keep working: they open the Check-in tab with the same query. */
export function CheckInRedirect() {
  const { search } = useLocation()
  const q = new URLSearchParams(search)
  q.set('tab', 'checkin')
  return <Navigate to={`/opd/appointments?${q.toString()}`} replace />
}
