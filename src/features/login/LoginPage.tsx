import { zodResolverFor } from '@/lib/zodResolverFor'
import { FormErrorSummary } from '@/components/FormErrorSummary'
import { Alert, Anchor, Button, Divider, Group, Modal, Paper, PasswordInput, Stack, Text, TextInput } from '@mantine/core'
import { IconAlertTriangle, IconLock, IconUsers } from '@tabler/icons-react'
import { AuthLayout } from '@/components/AuthLayout'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { useDemoUsers, usePasswordLogin, useSession } from '@/auth/queries'
import { signInSchema, type SignInInput } from '@/types/auth'
import { goPastLogin } from './goPastLogin'

/** Sign in with username (or mobile) and password. The demo user picker is one click away. */
export function LoginPage() {
  const { token, data: session } = useSession()
  const location = useLocation()
  const navigate = useNavigate()
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const login = usePasswordLogin()
  // BUG-003: ask the server once whether demo login is enabled, and only then offer the picker.
  const demo = useDemoUsers()
  const [forgot, setForgot] = useState(false)
  const { register, handleSubmit, formState, setFocus } = useForm<SignInInput>({ resolver: zodResolverFor(signInSchema), defaultValues: { identifier: '', password: '' } })

  if (token && session) return <Navigate to={from} replace />

  const submit = handleSubmit((input) =>
    login.mutate(input, {
      onSuccess: (result) => goPastLogin(navigate, result, from),
      onError: (e) => {
        if (isApiError(e) && e.code === 'bad_credentials') setFocus('password')
      },
    }),
  )
  const error = login.error
  const locked = isApiError(error) && error.code === 'locked'

  return (
    <AuthLayout subtitle="Hospital Information Management System">
      <Paper withBorder radius="md" p="xl" shadow="md">
        <form onSubmit={submit} noValidate>
          <Stack>
            <TextInput label="Username or mobile number" placeholder="e.g. priya.patil" autoComplete="username" autoFocus {...register('identifier')} error={formState.errors.identifier?.message} />
            <PasswordInput label="Password" autoComplete="current-password" {...register('password')} error={formState.errors.password?.message} />
            {error && (
              <Alert color={locked ? 'orange' : 'red'} variant="light" p="xs" icon={locked ? <IconLock size={16} /> : <IconAlertTriangle size={16} />}>
                <Text size="sm">{isApiError(error) ? error.message : 'Could not sign in. Try again.'}</Text>
              </Alert>
            )}
            <FormErrorSummary errors={formState.errors} />
            <Button type="submit" size="md" loading={login.isPending}>
              Sign in
            </Button>
            <Anchor component="button" type="button" size="sm" ta="center" onClick={() => setForgot(true)}>
              Forgot password?
            </Anchor>
          </Stack>
        </form>
      </Paper>
      {demo.isSuccess && (
        <>
          <Divider label="Trying the demo?" labelPosition="center" />
          <Button component={Link} to="/login/demo" state={location.state} variant="light" leftSection={<IconUsers size={18} />}>
            Pick a demo user (no password)
          </Button>
          <Text size="xs" c="dimmed" ta="center">
            Every demo user’s password is <b>demo@123</b>, e.g. <b>sanjay.kulkarni</b> (Clinic Admin) or <b>vikram.rao</b> (Doctor). Sign in as <b>rohan.mehta</b> (Platform Super Admin) to provision a
            brand-new clinic and walk through its setup wizard.
          </Text>
        </>
      )}
      {/* Account recovery (10-Dec): no SMS service is connected yet, so a forgotten password goes through
          the hospital admin's one-time reset link. ForgotPasswordModal (mobile code) is kept for when SMS is added. */}
      <Modal opened={forgot} onClose={() => setForgot(false)} title="Forgot your password?">
        <Stack>
          <Text size="sm">Ask your hospital admin to reset your password. They will send you a link (for example on WhatsApp) where you choose a new one yourself.</Text>
          <Text size="sm" c="dimmed">
            Lost the phone with your authenticator app too? Ask the admin to reset your two-step login as well. If you saved your recovery codes, you can use one of those instead.
          </Text>
          <Group justify="flex-end">
            <Button onClick={() => setForgot(false)}>OK</Button>
          </Group>
        </Stack>
      </Modal>
    </AuthLayout>
  )
}
