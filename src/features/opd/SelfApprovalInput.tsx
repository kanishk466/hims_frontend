import { Text, TextInput } from '@mantine/core'
/** BUG-032: the requester cannot decide their own request unless the clinic is in
 *  single-user mode — then they may, but only with a typed reason (which the server stores
 *  and the audit log/reports show). The cards hide Approve with <NeedsAnotherApprover/> and
 *  show <SelfApprovalInput/> only when single-user mode is on. */
export function SelfApprovalInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <TextInput
      size="xs"
      w={200}
      label="Reason (single-user mode)"
      placeholder="Why you are deciding your own request"
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
      aria-label="Reason for deciding your own request"
    />
  )
}

export function NeedsAnotherApprover() {
  return (
    <Text size="xs" c="dimmed">
      Needs another approver or a supervisor PIN
    </Text>
  )
}
