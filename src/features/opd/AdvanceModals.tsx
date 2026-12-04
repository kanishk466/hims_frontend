import { Alert, Button, Group, Modal, PinInput, Select, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'
import { useState } from 'react'
import { isApiError } from '@/api/client'
import { MoneyInput } from '@/components/MoneyInput'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatINR } from '@/lib/money'
import { useValueList } from '../masters/queries'
import { useBillingSettings, useDepositAdvance, useRefundAdvance } from './queries'
import { SelfApprovalInput } from './SelfApprovalInput'

/** P1 §5.4/§6 screen 9 — deposit money into a patient's advance, not tied to any one bill. */
export function DepositAdvanceModal({ patientId, patientName, onClose }: { patientId: string; patientName: string; onClose: () => void }) {
  const { data: modes } = useValueList('paymentMode')
  const deposit = useDepositAdvance()
  const [mode, setMode] = useState('cash')
  const [amountPaise, setAmountPaise] = useState<number | undefined>(undefined)
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const needsRef = !!modes?.find((m) => m.code === mode)?.meta.needsReference
  const submit = () =>
    deposit.mutate(
      { patientId, input: { lines: [{ mode, amountPaise: amountPaise ?? 0, reference: reference || undefined }], note: note || undefined } },
      {
        onSuccess: (r) => {
          notifySaved(`Receipt ${r.receiptNo}: ${formatINR(r.totalPaise)} deposited to advance.`)
          onClose()
        },
        onError: (e) => showApiError(e),
      },
    )
  return (
    <Modal opened onClose={onClose} title={`Deposit advance · ${patientName}`}>
      <Stack>
        <Select label="Mode" data={(modes ?? []).map((m) => ({ value: m.code, label: m.label }))} value={mode} onChange={(v) => setMode(v ?? 'cash')} allowDeselect={false} />
        <MoneyInput label="Amount" value={amountPaise} onChange={setAmountPaise} autoFocus />
        {needsRef && <TextInput label="Reference (UTR / approval code)" value={reference} onChange={(e) => setReference(e.currentTarget.value)} withAsterisk />}
        <TextInput label="Note (optional)" value={note} onChange={(e) => setNote(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={deposit.isPending} disabled={!amountPaise || (needsRef && !reference)}>
            Deposit {amountPaise ? formatINR(amountPaise) : ''}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** P1 §5.4 — refund part or all of a patient's advance. Always needs `opd.advance.approve`,
 *  directly or via a supervisor PIN (no self-approve-within-limit tier, unlike outstanding/
 *  pay-later — every refund needs approval), mirroring billing's reactive-PIN pattern. */
export function RefundAdvanceModal({ patientId, patientName, advancePaise, onClose }: { patientId: string; patientName: string; advancePaise: number; onClose: () => void }) {
  const { data: modes } = useValueList('paymentMode')
  const refund = useRefundAdvance()
  const [mode, setMode] = useState('cash')
  const [amountPaise, setAmountPaise] = useState<number | undefined>(advancePaise)
  const [reason, setReason] = useState('')
  const [overrideOpen, setOverrideOpen] = useState(false)
  const [supUsername, setSupUsername] = useState('')
  const [supPin, setSupPin] = useState('')
  const [selfReason, setSelfReason] = useState('')
  const [approvalError, setApprovalError] = useState<string | null>(null)
  // BUG-034: above the clinic threshold the same person cannot approve and pay out; a
  // second person or a supervisor PIN is needed. Single-user mode allows the reason.
  const { data: settings } = useBillingSettings()
  const needsSecond = (amountPaise ?? 0) > (settings?.refundApprovalAbovePaise ?? 0)
  const decided = (!!supUsername && supPin.length === 4) || !needsSecond || !!selfReason.trim()
  const submit = () =>
    refund.mutate(
      {
        patientId,
        input: {
          amountPaise: amountPaise ?? 0,
          mode,
          reason,
          ...(overrideOpen && supUsername && supPin ? { supervisorOverride: { username: supUsername, pin: supPin } } : {}),
          ...(selfReason.trim() ? { selfApprovalReason: selfReason.trim() } : {}),
        },
      },
      {
        onSuccess: (r) => {
          notifySaved(`Receipt ${r.receiptNo}: ${formatINR(-r.totalPaise)} refunded from advance.`)
          onClose()
        },
        onError: (e) => {
          if (isApiError(e) && (e.code === 'forbidden' || e.code === 'self' || e.code === 'invalid')) {
            setOverrideOpen(true)
            setApprovalError(e.message)
            return
          }
          showApiError(e)
        },
      },
    )
  return (
    <Modal opened onClose={onClose} title={`Refund advance · ${patientName}`}>
      <Stack>
        <Text size="sm" c="dimmed">
          {formatINR(advancePaise)} available in advance.
        </Text>
        <MoneyInput label="Amount" value={amountPaise} onChange={setAmountPaise} />
        <Select label="Mode" data={(modes ?? []).map((m) => ({ value: m.code, label: m.label }))} value={mode} onChange={(v) => setMode(v ?? 'cash')} allowDeselect={false} />
        <Textarea label="Reason" withAsterisk value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Alert color="yellow" icon={<IconAlertTriangle />} p="xs">
          <Stack gap="xs">
            {approvalError && (
              <Text size="sm" c="red">
                {approvalError}
              </Text>
            )}
            <Group justify="space-between">
              <Text size="sm">
                {approvalError
                  ? 'A supervisor can approve it.'
                  : needsSecond
                    ? `A refund above ${formatINR(settings?.refundApprovalAbovePaise ?? 0)} needs a second person or a supervisor’s PIN.`
                    : 'An advance refund always needs approval — yours or a supervisor’s PIN.'}
              </Text>
              {!overrideOpen && (
                <Button size="compact-xs" variant="default" onClick={() => setOverrideOpen(true)}>
                  Use a supervisor's PIN
                </Button>
              )}
            </Group>
            {settings?.singleUserMode && needsSecond && <SelfApprovalInput value={selfReason} onChange={setSelfReason} />}
            {overrideOpen && (
              <Group gap="xs" align="center" wrap="wrap">
                <TextInput size="xs" placeholder="Supervisor's username" value={supUsername} onChange={(e) => setSupUsername(e.currentTarget.value)} aria-label="Supervisor's username" w={180} />
                <PinInput size="xs" length={4} type="number" value={supPin} onChange={setSupPin} aria-label="Supervisor's PIN" />
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => {
                    setOverrideOpen(false)
                    setSupUsername('')
                    setSupPin('')
                  }}
                >
                  Cancel
                </Button>
              </Group>
            )}
          </Stack>
        </Alert>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            loading={refund.isPending}
            disabled={!amountPaise || amountPaise > advancePaise || !reason.trim() || !decided}
          >
            Refund {amountPaise ? formatINR(amountPaise) : ''}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
