import { zodResolverFor } from '@/lib/zodResolverFor'
import { FormErrorSummary } from '@/components/FormErrorSummary'
import { Alert, Anchor, Button, Center, Loader, Paper, PasswordInput, Stack, Text, Title } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { IconAlertTriangle, IconInfoCircle } from '@tabler/icons-react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getResetLink, redeemResetLink } from '@/api/auth'
import { isApiError } from '@/api/client'
import { useSessionStore } from '@/auth/sessionStore'
import { goPastLogin } from '@/features/login/goPastLogin'
import { showApiError } from '@/lib/apiErrors'
import { formatDateTime } from '@/lib/dates'
import { hasSessionToken, resetLinkPasswordSchema, type ResetLinkPasswordInput } from '@/types/auth'

/** Public page behind an admin-made reset link (account recovery, 10-Dec): choose a new password and sign in. */
export function ResetLinkPage() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const setToken = useSessionStore((s) => s.setToken)
  const info = useQuery({ queryKey: ['resetLink', token], queryFn: () => getResetLink(token), retry: false })
  const redeem = useMutation({ mutationFn: (input: ResetLinkPasswordInput) => redeemResetLink(token, input) })
  const { register, handleSubmit, formState, setError } = useForm<ResetLinkPasswordInput>({
    resolver: zodResolverFor(resetLinkPasswordSchema),
    defaultValues: { password: '', confirm: '' },
  })

  const onSubmit = handleSubmit((values) =>
    redeem.mutate(values, {
      onSuccess: (result) => {
        if (hasSessionToken(result)) {
          qc.removeQueries()
          setToken(result.token)
        }
        goPastLogin(navigate, result, '/')
      },
      onError: (e) => showApiError(e, setError),
    }),
  )

  return (
    <Center mih="100vh" bg="var(--app-page-bg)" p="md">
      <Paper withBorder radius="md" p="xl" w={440} maw="100%">
        {info.isPending && (
          <Center py="xl">
            <Loader />
          </Center>
        )}
        {info.isError && (
          <Stack>
            <Alert color="red" icon={<IconAlertTriangle />} title="Reset link not valid">
              {isApiError(info.error) ? info.error.message : 'This reset link could not be opened.'}
            </Alert>
            <Anchor component={Link} to="/login" size="sm">
              Go to the login screen
            </Anchor>
          </Stack>
        )}
        {info.data && (
          <form onSubmit={onSubmit} noValidate>
            <Stack>
              <Stack gap={4}>
                <Title order={2} fz={22}>
                  Set a new password
                </Title>
                <Text size="sm" c="dimmed">
                  For {info.data.name} ({info.data.username})
                </Text>
              </Stack>
              <PasswordInput label="New password" description="At least 8 characters" data-autofocus autoFocus autoComplete="new-password" {...register('password')} error={formState.errors.password?.message} />
              <PasswordInput label="Type it again" autoComplete="new-password" {...register('confirm')} error={formState.errors.confirm?.message} />
              <FormErrorSummary errors={formState.errors} />
              <Button type="submit" loading={redeem.isPending} fullWidth>
                Save password and sign in
              </Button>
              <Alert variant="light" color="blue" icon={<IconInfoCircle />} p="xs">
                <Text size="xs">
                  This link works once, until {formatDateTime(info.data.expiresAt)}. You'll be signed out on every other computer. If your account uses an authenticator app, you'll be asked for its code next.
                </Text>
              </Alert>
            </Stack>
          </form>
        )}
      </Paper>
    </Center>
  )
}
