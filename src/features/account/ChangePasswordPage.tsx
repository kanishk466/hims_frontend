import { zodResolverFor } from '@/lib/zodResolverFor'
import { FormErrorSummary } from '@/components/FormErrorSummary'
import { Button, Group, PasswordInput, Stack } from '@mantine/core'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import { FormPage } from '@/components/FormPage'
import { useChangePassword } from '@/auth/queries'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { changePasswordSchema, type ChangePasswordInput } from '@/types/auth'

/**
 * Self-service: change your own password. Reached from the user menu, next to "Two-factor
 * authentication" — a routed page (Stage 7a's converted-modal pattern), not a modal, since this
 * is a standalone task rather than a quick toggle. Ending other sessions and keeping this one is
 * the backend's doing; this screen only needs to show success and send the user back.
 */
export function ChangePasswordPage() {
  const navigate = useNavigate()
  const back = () => navigate(-1)
  const changePassword = useChangePassword()
  const { register, handleSubmit, setError, formState } = useForm<ChangePasswordInput>({
    resolver: zodResolverFor(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  })

  const onSubmit = handleSubmit((input) =>
    changePassword.mutate(input, {
      onSuccess: () => {
        notifySaved('Password changed. Your other sessions have been signed out.')
        back()
      },
      // No reset() here — react-hook-form's reset() clears formState.errors along with the
      // values, which would wipe the field error this just set.
      onError: (e) => showApiError(e, setError),
    }),
  )

  return (
    <FormPage title="Change password" subtitle="You'll stay signed in here, but every other session will be signed out." onBack={back}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <PasswordInput
            label="Current password"
            withAsterisk
            data-autofocus
            autoComplete="current-password"
            {...register('currentPassword')}
            error={formState.errors.currentPassword?.message}
          />
          <PasswordInput label="New password" withAsterisk autoComplete="new-password" {...register('newPassword')} error={formState.errors.newPassword?.message} />
          <PasswordInput label="Confirm new password" withAsterisk autoComplete="new-password" {...register('confirm')} error={formState.errors.confirm?.message} />
          <FormErrorSummary errors={formState.errors} />
          <Group justify="flex-end">
            <Button variant="default" onClick={back}>
              Cancel
            </Button>
            <Button type="submit" loading={changePassword.isPending}>
              Change password
            </Button>
          </Group>
        </Stack>
      </form>
    </FormPage>
  )
}
