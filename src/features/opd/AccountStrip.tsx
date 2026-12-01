import { Badge, Group } from '@mantine/core'
import { useCan } from '@/auth/useCan'
import { formatINR } from '@/lib/money'
import { usePatientAccount } from './queries'

/** P1 §6 screen 1 — "Outstanding ₹X · Advance ₹Y", shown on patient detail, check-in and
 *  billing (step 3). Reads the same account summary (P1 §5.3) the full account page (step 4)
 *  will use; renders nothing for a patient with no outstanding balance and no advance. */
export function AccountStrip({ patientId }: { patientId: string | null | undefined }) {
  const canView = useCan('opd.settlement.view')
  const { data } = usePatientAccount(canView ? patientId : null)
  if (!data || (data.outstandingPaise === 0 && data.advancePaise === 0)) return null
  return (
    <Group gap="xs" wrap="nowrap">
      {data.outstandingPaise > 0 && (
        <Badge color="orange" variant="light">
          Outstanding {formatINR(data.outstandingPaise)}
        </Badge>
      )}
      {data.advancePaise > 0 && (
        <Badge color="teal" variant="light">
          Advance {formatINR(data.advancePaise)}
        </Badge>
      )}
    </Group>
  )
}
