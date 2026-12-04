import { Alert, Button, Card, Group, Loader, Stack, Text, TextInput } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Can } from '@/auth/Can'
import { useSession } from '@/auth/queries'
import { useCan } from '@/auth/useCan'
import { PageHeader } from '@/components/PageHeader'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { formatINR } from '@/lib/money'
import type { BillNote, BillView } from '@/types/opd'
import { useApprovalsInbox, useBillingSettings, useDecideDiscount, useDecideNote } from './queries'
import { NeedsAnotherApprover, SelfApprovalInput } from './SelfApprovalInput'

/** P1 §6 screen 7 — the two genuinely pending states in this system: a discount above the
 *  requester's own limit, and a credit note. Outstanding, pay-later and advance refunds are
 *  synchronous allow-or-403 by design, so there's nothing of theirs to list here.
 *
 *  The route itself opens for opd.billing.approve OR opd.creditNotes.approve OR
 *  opd.advance.approve (router.tsx) — an advance-only approver lands on a page that's
 *  correctly always empty for them, rather than a 403, matching the doc comment above.
 *  Each section below is gated by its own permission via Can, independent of the other:
 *  a credit-notes approver who doesn't also hold opd.billing.approve never sees discounts
 *  awaiting someone else's decision, and the reverse. */
export function ApprovalsInboxPage() {
  const { data, isPending } = useApprovalsInbox()
  // Also used by the reject-confirm panel below; the approve button lives in NoteDecision.
  const decideNote = useDecideNote()
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const canSeeDiscounts = useCan('opd.billing.approve')
  const canSeeNotes = useCan('opd.creditNotes.approve')

  if (isPending) return <Loader />
  const nothing = (!canSeeDiscounts || !data?.discounts.length) && (!canSeeNotes || !data?.creditNotes.length)

  return (
    <Stack gap="lg">
      <PageHeader title="Approvals inbox" subtitle="Discounts above the requester's own limit, and credit notes awaiting a decision." />

      {nothing && (
        <Alert color="gray" variant="light">
          Nothing is waiting for approval.
        </Alert>
      )}

      <Can permission="opd.billing.approve">
      {!!data?.discounts.length && (
        <Card withBorder radius="md">
          <Text fw={600} mb="xs">
            Discounts
          </Text>
          <Stack gap="xs">
            {data.discounts.map((b) => (
              <Group key={b.id} justify="space-between" py={4} wrap="nowrap">
                <Text size="sm">
                  <Text component={Link} to={`/opd/billing?visit=${b.visitId}`} fw={600} span>
                    {b.billNo}
                  </Text>{' '}
                  · {b.patient.name} · <b>{b.discount?.percent}%</b> on {formatINR(b.patientNetPaise)} · asked by {b.discount?.requestedByName}
                </Text>
                <DiscountDecision bill={b} />
              </Group>
            ))}
          </Stack>
        </Card>
      )}
      </Can>

      <Can permission="opd.creditNotes.approve">
      {!!data?.creditNotes.length && (
        <Card withBorder radius="md">
          <Text fw={600} mb="xs">
            Credit notes
          </Text>
          <Stack gap="xs">
            {data.creditNotes.map((n) => (
              <Stack key={n.id} gap={4} py={4}>
                <Group justify="space-between" wrap="nowrap">
                  <Text size="sm">
                    <b>{n.noteNo}</b> · {n.billNo} · {formatINR(n.patientPaise)} · {n.reason} · asked by {n.requestedByName}
                    <Text span c="dimmed">
                      {' '}
                      · {formatDateTime(n.createdAt)}
                    </Text>
                  </Text>
                  <Group gap="xs">
                    <Button size="xs" variant="default" component="a" href={`/print/note/${n.id}`} target="_blank">
                      Print
                    </Button>
                    <NoteDecision note={n} rejecting={rejecting === n.id} onRejecting={() => setRejecting(rejecting === n.id ? null : n.id)} />
                  </Group>
                </Group>
                {rejecting === n.id && (
                  <Group gap="xs" wrap="nowrap">
                    <TextInput size="xs" placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.currentTarget.value)} style={{ flex: 1 }} />
                    <Button
                      size="xs"
                      color="red"
                      onClick={() =>
                        decideNote.mutate(
                          { noteId: n.id, approve: false, reason: reason || undefined },
                          {
                            onSuccess: () => {
                              notifySaved(`${n.noteNo} rejected.`)
                              setRejecting(null)
                              setReason('')
                            },
                            onError: (e) => showApiError(e),
                          },
                        )
                      }
                    >
                      Confirm reject
                    </Button>
                  </Group>
                )}
              </Stack>
            ))}
          </Stack>
        </Card>
      )}
      </Can>
    </Stack>
  )
}

/** BUG-032: the requester's own discount is hidden until someone else can decide it, or
 *  (single-user mode) decided by them with a typed reason. */
function DiscountDecision({ bill }: { bill: BillView }) {
  const decide = useDecideDiscount()
  const { data: settings } = useBillingSettings()
  const { data: session } = useSession()
  const me = session?.user.id
  const mine = !!me && bill.discount?.requestedBy === me
  const blocked = mine && !settings?.singleUserMode
  const [reason, setReason] = useState('')
  return (
    <Group gap="xs" align="flex-end" wrap="nowrap">
      {mine && settings?.singleUserMode && <SelfApprovalInput value={reason} onChange={setReason} />}
      {blocked ? (
        <NeedsAnotherApprover />
      ) : (
        <Button
          size="xs"
          color="teal"
          disabled={mine && !reason.trim()}
          onClick={() =>
            decide.mutate(
              { billId: bill.id, approve: true, selfReason: mine ? reason.trim() : undefined },
              { onSuccess: () => notifySaved('Discount approved.'), onError: (e) => showApiError(e) },
            )
          }
        >
          Approve
        </Button>
      )}
      <Button
        size="xs"
        variant="default"
        onClick={() => decide.mutate({ billId: bill.id, approve: false }, { onSuccess: () => notifySaved('Discount rejected: full amount due.'), onError: (e) => showApiError(e) })}
      >
        Reject
      </Button>
    </Group>
  )
}

/** BUG-032: same rule for a credit note — the requester's own note waits for someone
 *  else, unless single-user mode lets them decide it with a typed reason. */
function NoteDecision({ note, rejecting, onRejecting }: { note: BillNote; rejecting: boolean; onRejecting: () => void }) {
  const decide = useDecideNote()
  const { data: settings } = useBillingSettings()
  const { data: session } = useSession()
  const me = session?.user.id
  const mine = !!me && note.requestedBy === me
  const blocked = mine && !settings?.singleUserMode
  const [reason, setReason] = useState('')
  return (
    <Group gap="xs" align="flex-end" wrap="nowrap">
      {mine && settings?.singleUserMode && <SelfApprovalInput value={reason} onChange={setReason} />}
      {blocked ? (
        <NeedsAnotherApprover />
      ) : (
        <Button
          size="xs"
          color="teal"
          disabled={mine && !reason.trim()}
          onClick={() =>
            decide.mutate(
              { noteId: note.id, approve: true, selfReason: mine ? reason.trim() : undefined },
              { onSuccess: () => notifySaved(`${note.noteNo} approved.`), onError: (e) => showApiError(e) },
            )
          }
        >
          Approve
        </Button>
      )}
      <Button size="xs" variant="default" onClick={onRejecting} aria-expanded={rejecting}>
        Reject
      </Button>
    </Group>
  )
}
