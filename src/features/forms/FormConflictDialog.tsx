import { Button, Group, Modal, Stack, Text } from '@mantine/core'
import { formatDateTime } from '@/lib/dates'
import type { FormConflict } from './useFormResponse'

export interface FormConflictDialogProps {
  conflict: FormConflict | null
  onReload: () => void
  onKeep: () => void
}

/**
 * Shown when a save was refused as stale. Reload is the primary action. The dialog cannot be
 * dismissed, so the user has to choose one of the two.
 */
export function FormConflictDialog({ conflict, onReload, onKeep }: FormConflictDialogProps) {
  const who = conflict?.updatedByName ?? 'Someone else'
  return (
    <Modal opened={conflict !== null} onClose={() => undefined} withCloseButton={false} closeOnEscape={false} closeOnClickOutside={false} centered title="This form was changed elsewhere">
      <Stack gap="md">
        <Text>{conflict ? `${who} saved this at ${formatDateTime(conflict.updatedAt)}.` : ''}</Text>
        <Text size="sm" c="dimmed">Reload to see their version. Your changes on this screen are not saved yet.</Text>
        <Group justify="space-between" align="flex-start">
          <Stack gap={4}>
            <Button variant="default" data-action="secondary" onClick={onKeep}>
              Keep my changes
            </Button>
            <Text size="xs" c="red">
              {`Keep my changes overwrites what ${who} saved.`}
            </Text>
          </Stack>
          <Button data-action="primary" onClick={onReload}>
            Reload
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
