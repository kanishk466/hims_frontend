import { Alert, Button, Card, Group, Stack, Text } from '@mantine/core'
import { IconX } from '@tabler/icons-react'
import { useState } from 'react'
import { PageHeader } from '@/components/PageHeader'
import { formatINR } from '@/lib/money'
import type { PatientBrief } from '@/types/opd'
import { DepositAdvanceModal, RefundAdvanceModal } from './AdvanceModals'
import { PatientBadge } from './PatientBadge'
import { PatientPicker } from './PatientPicker'
import { useAdvanceBalance } from './queries'

/**
 * Client change (09-Dec): Advance deposit and Advance refund have their own menu items. Search
 * the patient first; the money is received (or refunded) against that patient's UHID.
 */
export function AdvancePage({ mode }: { mode: 'deposit' | 'refund' }) {
  const [patient, setPatient] = useState<PatientBrief | null>(null)
  const [open, setOpen] = useState(false)
  const { data: balance } = useAdvanceBalance(patient?.id)
  const advancePaise = balance?.advancePaise ?? 0
  const deposit = mode === 'deposit'
  return (
    <Stack gap="lg">
      <PageHeader
        title={deposit ? 'Advance deposit' : 'Advance refund'}
        subtitle={deposit ? 'Search the patient, then receive the amount into their advance.' : 'Search the patient, then refund part or all of their advance.'}
      />
      <Card withBorder radius="md">
        {patient ? (
          <Stack gap="sm">
            <Group justify="space-between">
              <PatientBadge patient={patient} size="lg" />
              <Button variant="subtle" color="gray" leftSection={<IconX size={14} />} onClick={() => setPatient(null)}>
                Change patient
              </Button>
            </Group>
            <Text size="sm">
              Advance balance: <b>{formatINR(advancePaise)}</b>
            </Text>
            {!deposit && advancePaise <= 0 && <Alert variant="light">This patient has no advance to refund.</Alert>}
            <Group>
              <Button onClick={() => setOpen(true)} disabled={!deposit && advancePaise <= 0}>
                {deposit ? 'Receive advance' : 'Refund advance'}
              </Button>
            </Group>
          </Stack>
        ) : (
          <PatientPicker autoFocus onPick={setPatient} />
        )}
      </Card>
      {open && patient && deposit && <DepositAdvanceModal patientId={patient.id} patientName={patient.name} onClose={() => setOpen(false)} />}
      {open && patient && !deposit && <RefundAdvanceModal patientId={patient.id} patientName={patient.name} advancePaise={advancePaise} onClose={() => setOpen(false)} />}
    </Stack>
  )
}
