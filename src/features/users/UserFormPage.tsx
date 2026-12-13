import { zodResolverFor } from '@/lib/zodResolverFor'
import { FormErrorSummary } from '@/components/FormErrorSummary'
import { Alert, Button, CopyButton, Grid, Group, Loader, MultiSelect, NumberInput, Select, Stack, Switch, Tabs, Text, Textarea, TextInput } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { IconId, IconListCheck, IconUserShield } from '@tabler/icons-react'
import { toFormValues } from '@/lib/formValues'
import { useHotkeys } from '@mantine/hooks'
import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router-dom'
import type { Permission } from '@/auth/permissions'
import { cleanUserRights } from '@/auth/rights'
import { useCan } from '@/auth/useCan'
import { FormPage } from '@/components/FormPage'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { INDIAN_STATES } from '@/lib/india'
import { inviteUrl } from '@/lib/invite'
import { userInputSchema, type UserInput } from '@/types/auth'
import { useDoctors, useValueList } from '../masters/queries'
import { UserRightsGrid } from './UserRightsGrid'
import { useRoles, useSaveUser, useUsers } from './queries'

const LIST_PATH = '/admin/users'
const TEXT_KEYS = ['email', 'title', 'gender', 'department', 'dateOfBirth', 'joiningDate', 'address', 'state', 'city', 'pincode']
const DETAIL_FIELDS = ['name', 'mobile', 'email', 'designation', 'title', 'gender', 'department', 'dateOfBirth', 'joiningDate', 'address', 'state', 'city', 'pincode']
const GENDER_BY_TITLE: Record<string, string> = { MR: 'M', MASTER: 'M', MRS: 'F', MS: 'F', MISS: 'F', BABY: 'F' }

const toYmd = (d: Date | string | null) =>
  d ? (typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) : ''
type Tab = 'details' | 'roles' | 'rights'

const DESIGNATION_BY_ROLE: Record<string, string> = {
  frontOffice: 'Front Office Executive',
  cashier: 'OPD Cashier',
  nurse: 'Staff Nurse',
  doctor: 'Consultant',
  accounts: 'Accounts Executive',
  admin: 'Administrator',
  md: 'Medical Director',
}

/**
 * Stage 7b: Add/Edit user, converted from UserFormModal to its own route. This is the standalone
 * Admin → User Registration and Right screen only; the setup wizard keeps UserFormModal (it
 * needs its own "preset roles" quick-add flow mid-wizard).
 * 13-Dec: three tabs — staff details, roles, and rights (what the user may do on each of their
 * roles' menus, plus their discount limit).
 */
export function UserFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const back = () => navigate(LIST_PATH)
  const { data: users } = useUsers()
  const user = id ? (users ?? []).find((u) => u.id === id) : null
  const { data: roles } = useRoles()
  const { data: doctors } = useDoctors()
  const save = useSaveUser()
  const canDeactivate = useCan('admin.users.cancel')
  const [invite, setInvite] = useState<{ name: string; token: string } | null>(null)
  const [tab, setTab] = useState<Tab>('details')
  // null = not touched yet: the saved user's rights.
  const [touchedRights, setRights] = useState<Set<Permission> | null>(null)
  const { data: titles } = useValueList('salutation')
  const { data: genders } = useValueList('gender')
  const { data: userDepartments } = useValueList('userDepartment')
  const { register, control, handleSubmit, reset, setError, setValue, getValues, formState } = useForm<UserInput>({ resolver: zodResolverFor(userInputSchema) })
  const e = formState.errors

  useEffect(() => {
    reset(
      user
        ? toFormValues<UserInput>(
            {
              name: user.name,
              mobile: user.mobile,
              email: user.email,
              designation: user.designation,
              roleIds: user.roles.map((r) => r.id),
              doctorId: user.doctor?.id ?? null,
              active: user.status !== 'inactive',
              title: user.title,
              gender: user.gender,
              department: user.department,
              dateOfBirth: user.dateOfBirth,
              joiningDate: user.joiningDate,
              address: user.address,
              state: user.state,
              city: user.city,
              pincode: user.pincode,
              discountLimitPercent: user.discountLimitPercent ?? 0,
            },
            TEXT_KEYS,
          )
        : { name: '', mobile: '', email: '', designation: '', roleIds: [], doctorId: null, active: true, title: '', gender: '', department: '', dateOfBirth: '', joiningDate: '', address: '', state: '', city: '', pincode: '', discountLimitPercent: 0 },
    )
  }, [user, reset])

  const watchedRoles = useWatch({ control, name: 'roleIds' })
  const roleIds = watchedRoles ?? []
  const firstRoleId = roleIds[0]
  const doctorRoleId = roles?.find((r) => r.templateKey === 'doctor')?.id
  const isDoctor = !!doctorRoleId && roleIds.includes(doctorRoleId)
  const chosenRoles = useMemo(() => (roles ?? []).filter((r) => (watchedRoles ?? []).includes(r.id)), [roles, watchedRoles])
  const rights = useMemo(() => touchedRights ?? new Set<Permission>(user?.permissions ?? []), [touchedRights, user])
  const fullAccess = chosenRoles.some((r) => r.templateKey === 'admin')
  const menus = useMemo(() => new Set<string>(chosenRoles.flatMap((r) => r.menus)), [chosenRoles])

  // Fill a sensible job title from the first role, until the user types one.
  useEffect(() => {
    if (user || formState.dirtyFields.designation || !roles) return
    const key = roles.find((r) => r.id === firstRoleId)?.templateKey
    if (key && DESIGNATION_BY_ROLE[key]) setValue('designation', DESIGNATION_BY_ROLE[key])
  }, [firstRoleId, roles, user, formState.dirtyFields.designation, setValue])

  // Picking the linked doctor fills name and mobile when empty.
  const pickDoctor = (id: string | null) => {
    setValue('doctorId', id)
    const d = doctors?.find((x) => x.id === id)
    if (d && !getValues('name')) setValue('name', d.name, { shouldValidate: true })
    if (d?.mobile && !getValues('mobile')) setValue('mobile', d.mobile, { shouldValidate: true })
  }

  const onSubmit = handleSubmit(
    (input) =>
      save.mutate(
        { id: user?.id, input: { ...input, doctorId: isDoctor ? input.doctorId : null, permissions: cleanUserRights([...rights], menus) } },
      {
        onSuccess: (saved) => {
          if (!user && 'inviteToken' in saved) setInvite({ name: saved.name, token: (saved as { inviteToken: string }).inviteToken })
          else {
            notifySaved(`${saved.name} updated.`)
            back()
          }
        },
        onError: (err) => showApiError(err, setError),
      },
    ),
    // Open the tab that holds the first problem.
    (errors) => setTab(Object.keys(errors).some((k) => DETAIL_FIELDS.includes(k)) ? 'details' : Object.keys(errors).includes('discountLimitPercent') ? 'rights' : 'roles'),
  )
  useHotkeys(!invite ? [['mod+S', () => onSubmit()]] : [], [])

  if (!users) return <Loader />
  if (id && !user) return <Alert color="red">User not found.</Alert>

  if (invite) {
    const link = inviteUrl(invite.token)
    return (
      <FormPage title="Invite created" onBack={back}>
        <Stack>
          <Text size="sm">
            {invite.name} gets this link by SMS and email in the live system. It is valid for 72 hours.
          </Text>
          <Group gap="xs" wrap="nowrap">
            <TextInput value={link} readOnly style={{ flex: 1 }} aria-label="Invite link" />
            <CopyButton value={link}>
              {({ copied, copy }) => (
                <Button variant={copied ? 'light' : 'default'} onClick={copy}>
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              )}
            </CopyButton>
          </Group>
          <Text size="xs" c="dimmed">
            Demo: they also appear under “Other users” on the login screen with an “Accept invite” link.
          </Text>
          <Group justify="flex-end">
            <Button onClick={back} data-autofocus>
              Done
            </Button>
          </Group>
        </Stack>
      </FormPage>
    )
  }

  const pickTitle = (v: string | null) => {
    setValue('title', v ?? '', { shouldDirty: true })
    const g = v ? GENDER_BY_TITLE[v] : undefined
    if (g && !getValues('gender')) setValue('gender', g, { shouldDirty: true })
  }
  const dateField = (name: 'dateOfBirth' | 'joiningDate', label: string, maxToday: boolean) => (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <DatePickerInput
          label={label}
          valueFormat="DD-MM-YYYY"
          clearable
          maxDate={maxToday ? new Date() : undefined}
          value={field.value || null}
          onChange={(d) => field.onChange(toYmd(d))}
          error={fieldState.error?.message}
        />
      )}
    />
  )

  return (
    <FormPage title={user ? `Edit ${user.name}` : 'Add user'} subtitle="User Registration and Right" onBack={back} width={1100}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Tabs value={tab} onChange={(v) => setTab((v as Tab) ?? 'details')}>
            <Tabs.List>
              <Tabs.Tab value="details" leftSection={<IconId size={16} />}>
                1. Details
              </Tabs.Tab>
              <Tabs.Tab value="roles" leftSection={<IconUserShield size={16} />}>
                2. Roles{roleIds.length ? ` (${roleIds.length})` : ''}
              </Tabs.Tab>
              <Tabs.Tab value="rights" leftSection={<IconListCheck size={16} />}>
                3. Rights
              </Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="details" pt="md">
              <Grid gap="sm">
                <Grid.Col span={{ base: 12, sm: 3 }}>
                  <Controller
                    control={control}
                    name="title"
                    render={({ field, fieldState }) => (
                      <Select label="Title" data={(titles ?? []).map((t) => ({ value: t.code, label: t.label }))} value={field.value || null} onChange={pickTitle} clearable error={fieldState.error?.message} data-autofocus />
                    )}
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 6 }}>
                  <TextInput label="Full name" withAsterisk {...register('name')} error={e.name?.message} />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 3 }}>
                  <Controller
                    control={control}
                    name="gender"
                    render={({ field, fieldState }) => (
                      <Select label="Gender" data={(genders ?? []).map((g) => ({ value: g.code, label: g.label }))} value={field.value || null} onChange={(v) => field.onChange(v ?? '')} clearable error={fieldState.error?.message} />
                    )}
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 6 }}>
                  <TextInput label="Job title" withAsterisk {...register('designation')} error={e.designation?.message} />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 6 }}>
                  <Controller
                    control={control}
                    name="department"
                    render={({ field, fieldState }) => (
                      <Select
                        label="Department"
                        description="From Masters → Value lists → User departments"
                        data={(userDepartments ?? []).map((d) => ({ value: d.code, label: d.label }))}
                        value={field.value || null}
                        onChange={(v) => field.onChange(v ?? '')}
                        searchable
                        clearable
                        error={fieldState.error?.message}
                      />
                    )}
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 4 }}>
                  <TextInput label="Mobile number" inputMode="numeric" maxLength={10} withAsterisk description="Used to log in" {...register('mobile')} error={e.mobile?.message} />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 8 }}>
                  <TextInput label="Email" type="email" description="Invite is sent here" {...register('email')} error={e.email?.message} />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 4 }}>{dateField('dateOfBirth', 'Date of birth', true)}</Grid.Col>
                <Grid.Col span={{ base: 12, sm: 4 }}>{dateField('joiningDate', 'Joining date', false)}</Grid.Col>
                <Grid.Col span={12}>
                  <Textarea label="Full address" autosize minRows={2} {...register('address')} error={e.address?.message} />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 4 }}>
                  <Controller
                    control={control}
                    name="state"
                    render={({ field, fieldState }) => <Select label="State" data={INDIAN_STATES} value={field.value || null} onChange={(v) => field.onChange(v ?? '')} searchable clearable error={fieldState.error?.message} />}
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 4 }}>
                  <TextInput label="City" {...register('city')} error={e.city?.message} />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 4 }}>
                  <TextInput label="Pin code" inputMode="numeric" maxLength={6} {...register('pincode')} error={e.pincode?.message} />
                </Grid.Col>
              </Grid>
              {user && canDeactivate && (
                <Controller
                  control={control}
                  name="active"
                  render={({ field, fieldState }) => (
                    <Switch mt="md" label="Active" description="Inactive users cannot log in. Their history is kept." checked={field.value} onChange={(ev) => field.onChange(ev.currentTarget.checked)} error={fieldState.error?.message} />
                  )}
                />
              )}
            </Tabs.Panel>

            <Tabs.Panel value="roles" pt="md">
              <Stack>
                <Controller
                  control={control}
                  name="roleIds"
                  render={({ field, fieldState }) => (
                    <MultiSelect
                      label="Roles"
                      description="Each role opens its menus. A small-clinic doctor can also be a Cashier. What the user may do on the menus is set on the Rights tab."
                      withAsterisk
                      data={(roles ?? []).map((r) => ({ value: r.id, label: r.name }))}
                      error={fieldState.error?.message}
                      searchable
                      placeholder="Search and add roles"
                      {...field}
                    />
                  )}
                />
                {isDoctor && (
                  <Controller
                    control={control}
                    name="doctorId"
                    render={({ field, fieldState }) => (
                      <Select
                        label="Linked doctor"
                        description="Their queue and prescriptions are signed as this doctor"
                        data={(doctors ?? []).map((d) => ({ value: d.id, label: d.name }))}
                        searchable
                        clearable
                        error={fieldState.error?.message}
                        value={field.value ?? null}
                        onChange={pickDoctor}
                      />
                    )}
                  />
                )}
              </Stack>
            </Tabs.Panel>

            <Tabs.Panel value="rights" pt="md">
              <Stack>
                <Controller
                  control={control}
                  name="discountLimitPercent"
                  render={({ field, fieldState }) => (
                    <NumberInput
                      label="Discount limit"
                      description="Highest bill discount this user may give without approval"
                      suffix=" %"
                      min={0}
                      max={100}
                      allowDecimal={false}
                      w={260}
                      value={field.value ?? 0}
                      onChange={(v) => field.onChange(Number(v) || 0)}
                      error={fieldState.error?.message}
                    />
                  )}
                />
                <Text size="sm" c="dimmed">
                  View comes from the user’s roles. Tick what this user may do on each menu. A new role starts with View only.
                </Text>
                <UserRightsGrid roles={chosenRoles} value={rights} onChange={setRights} fullAccess={fullAccess} />
              </Stack>
            </Tabs.Panel>
          </Tabs>
          <FormErrorSummary errors={formState.errors} />
          <Group justify="flex-end">
            <Button variant="default" onClick={back}>
              Cancel
            </Button>
            {tab !== 'rights' && (
              <Button variant="light" onClick={() => setTab(tab === 'details' ? 'roles' : 'rights')}>
                Next
              </Button>
            )}
            <Button type="submit" loading={save.isPending}>
              {user ? 'Save' : 'Save and send invite'}
            </Button>
          </Group>
        </Stack>
      </form>
    </FormPage>
  )
}
