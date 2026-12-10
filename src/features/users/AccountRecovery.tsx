import { Alert, Anchor, Button, CopyButton, Group, Modal, Stack, Text, TextInput } from '@mantine/core'
import { IconAlertTriangle, IconBrandWhatsapp, IconCheck, IconCopy, IconShieldCheck } from '@tabler/icons-react'
import { formatDateTime } from '@/lib/dates'
import { resetLinkUrl } from '@/lib/invite'
import type { ResetLinkResult } from '@/types/auth'

/** Who the admin is helping: enough to name them and reach them. */
export interface RecoveryTarget {
  id: string
  name: string
  mobile?: string
}

const CHECK_IDENTITY = 'Check that you are really talking to this person (in person, or by calling the mobile number on their account) before you reset anything.'

/** Account recovery (10-Dec): confirm before wiping someone's authenticator setup. */
export function ResetMfaModal({ user, onClose, onConfirm, pending }: { user: RecoveryTarget | null; onClose: () => void; onConfirm: (u: RecoveryTarget) => void; pending: boolean }) {
  return (
    <Modal opened={!!user} onClose={onClose} title={`Reset two-step login · ${user?.name ?? ''}`}>
      <Stack>
        <Alert color="yellow" icon={<IconAlertTriangle />} p="xs">
          <Text size="sm">{CHECK_IDENTITY}</Text>
        </Alert>
        <Text size="sm">
          {user?.name}'s authenticator app and recovery codes stop working, and they are signed out everywhere. At their next login they set up the app again by scanning a new QR code, and get new
          recovery codes.
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button color="red" loading={pending} onClick={() => user && onConfirm(user)}>
            Reset two-step login
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** Account recovery (10-Dec): first confirm, then show the one-time link to pass on. */
export function ResetPasswordLinkModal({
  user,
  link,
  onClose,
  onCreate,
  pending,
}: {
  user: RecoveryTarget | null
  link: ResetLinkResult | null
  onClose: () => void
  onCreate: (u: RecoveryTarget) => void
  pending: boolean
}) {
  const url = link ? resetLinkUrl(link.token) : ''
  const whatsapp = user?.mobile ? `https://wa.me/91${user.mobile}?text=${encodeURIComponent(`Set a new password for your hospital login with this link (works once, for 24 hours): ${url}`)}` : null
  return (
    <Modal opened={!!user} onClose={onClose} title={`Reset password · ${user?.name ?? ''}`}>
      {!link ? (
        <Stack>
          <Alert color="yellow" icon={<IconAlertTriangle />} p="xs">
            <Text size="sm">{CHECK_IDENTITY}</Text>
          </Alert>
          <Text size="sm">
            You get a link to send to {user?.name}. They open it and choose a new password themselves: you never see it. The link works once, for 24 hours, and making a new one cancels the old one. If
            the account uses an authenticator app, it is still asked for after the new password.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={pending} onClick={() => user && onCreate(user)}>
              Make reset link
            </Button>
          </Group>
        </Stack>
      ) : (
        <Stack>
          <Group gap={6}>
            <IconShieldCheck size={18} color="var(--mantine-color-teal-6)" />
            <Text size="sm" fw={600}>
              Send this link to {user?.name}
            </Text>
          </Group>
          <TextInput value={url} readOnly aria-label="Reset link" onFocus={(e) => e.currentTarget.select()} />
          <Text size="xs" c="dimmed">
            Works once, until {formatDateTime(link.expiresAt)}. Don't post it in a group chat.
          </Text>
          <Group justify="space-between">
            <Group gap="xs">
              <CopyButton value={url}>
                {({ copied, copy }) => (
                  <Button size="sm" variant="light" leftSection={copied ? <IconCheck size={16} /> : <IconCopy size={16} />} onClick={copy} color={copied ? 'teal' : undefined}>
                    {copied ? 'Copied' : 'Copy'}
                  </Button>
                )}
              </CopyButton>
              {whatsapp && (
                <Anchor href={whatsapp} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="light" color="green" leftSection={<IconBrandWhatsapp size={16} />} component="span">
                    WhatsApp
                  </Button>
                </Anchor>
              )}
            </Group>
            <Button onClick={onClose}>Done</Button>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}
