import { Badge, Button, Card, Group, Loader, Modal, Stack, Table, Text } from '@mantine/core'
import { IconLockOpen, IconShieldOff } from '@tabler/icons-react'
import { useState } from 'react'
import { StatusBadge } from '@/components/StatusBadge'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import type { PlatformUserRow, ResetLinkResult } from '@/types/auth'
import { ResetMfaModal, ResetPasswordLinkModal, type RecoveryTarget } from '../users/AccountRecovery'
import { useClinicUsers, usePlatformResetMfa, usePlatformResetPasswordLink, useSuperAdmins } from './queries'

/** Reset password / two-step login for a list of people (account recovery, 10-Dec). Never your own account. */
function RecoveryTable({ rows, label }: { rows: PlatformUserRow[]; label: string }) {
  const resetMfa = usePlatformResetMfa()
  const makeLink = usePlatformResetPasswordLink()
  const [mfaTarget, setMfaTarget] = useState<RecoveryTarget | null>(null)
  const [linkTarget, setLinkTarget] = useState<RecoveryTarget | null>(null)
  const [link, setLink] = useState<ResetLinkResult | null>(null)
  return (
    <>
      <Table verticalSpacing="xs" aria-label={label}>
        <Table.Tbody>
          {rows.map((u) => (
            <Table.Tr key={u.id}>
              <Table.Td>
                <Group gap={6}>
                  <Text size="sm" fw={600}>
                    {u.name}
                  </Text>
                  {u.isAdmin && (
                    <Badge size="xs" variant="light">
                      Admin
                    </Badge>
                  )}
                  {u.isMe && (
                    <Badge size="xs" variant="outline">
                      you
                    </Badge>
                  )}
                </Group>
                <Text size="xs" c="dimmed">
                  {u.username}
                  {u.designation ? ` · ${u.designation}` : ''} · {u.mfaEnabled ? 'Authenticator app on' : 'No authenticator app'}
                </Text>
              </Table.Td>
              <Table.Td>
                <StatusBadge status={u.status} />
              </Table.Td>
              <Table.Td>
                {u.isMe ? (
                  <Text size="xs" c="dimmed">
                    Ask another super admin
                  </Text>
                ) : u.status === 'active' ? (
                  <Group gap="xs" justify="flex-end" wrap="nowrap">
                    <Button size="compact-xs" variant="light" leftSection={<IconLockOpen size={14} />} onClick={() => setLinkTarget(u)} aria-label={`Reset password for ${u.name}`}>
                      Reset password
                    </Button>
                    {u.mfaEnabled && (
                      <Button size="compact-xs" variant="light" color="red" leftSection={<IconShieldOff size={14} />} onClick={() => setMfaTarget(u)} aria-label={`Reset two-step login for ${u.name}`}>
                        Reset two-step login
                      </Button>
                    )}
                  </Group>
                ) : null}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <ResetMfaModal
        user={mfaTarget}
        pending={resetMfa.isPending}
        onClose={() => setMfaTarget(null)}
        onConfirm={(u) =>
          resetMfa.mutate(u.id, {
            onSuccess: () => {
              notifySaved(`Two-step login reset for ${u.name}. They set up the app again at their next login.`)
              setMfaTarget(null)
            },
            onError: (e) => showApiError(e),
          })
        }
      />
      <ResetPasswordLinkModal
        user={linkTarget}
        link={link}
        pending={makeLink.isPending}
        onClose={() => {
          setLinkTarget(null)
          setLink(null)
        }}
        onCreate={(u) => makeLink.mutate(u.id, { onSuccess: setLink, onError: (e) => showApiError(e) })}
      />
    </>
  )
}

/** A clinic's people, admins first: for when the clinic's only admin is locked out. */
export function ClinicUsersModal({ clinic, onClose }: { clinic: { id: string; name: string } | null; onClose: () => void }) {
  const { data, isPending } = useClinicUsers(clinic?.id ?? null)
  return (
    <Modal opened={!!clinic} onClose={onClose} title={`Logins · ${clinic?.name ?? ''}`} size="lg">
      <Stack>
        <Text size="sm" c="dimmed">
          Use this when the clinic has no other admin who can help. Normally the clinic's own admin resets their staff from the Users screen.
        </Text>
        {isPending ? <Loader size="sm" /> : <RecoveryTable rows={data ?? []} label="Clinic logins" />}
      </Stack>
    </Modal>
  )
}

/** The platform's super admins: they reset each other. */
export function SuperAdminsCard() {
  const { data } = useSuperAdmins()
  if (!data) return null
  return (
    <Card withBorder radius="md">
      <Stack gap="xs">
        <Text fw={600}>Super admins</Text>
        {data.length < 2 && (
          <Text size="sm" c="orange.8">
            You are the only super admin. Add a second one so you can't get locked out: on the server, run npm run account -- create-super-admin "Full name" username mobile.
          </Text>
        )}
        <RecoveryTable rows={data} label="Super admins" />
      </Stack>
    </Card>
  )
}
