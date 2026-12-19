import { zodResolverFor } from '@/lib/zodResolverFor'
import { FormErrorSummary } from '@/components/FormErrorSummary'
import { Alert, Button, Group, Loader, NumberInput, SegmentedControl, Stack, Text, TextInput } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'
import { useEffect } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router-dom'
import { FormPage } from '@/components/FormPage'
import { notifySaved, showApiError } from '@/lib/apiErrors'
import { updateClinicSchema, type UpdateClinicInput } from '@/types/clinic'
import { AddOnsSelect, PlanSelect } from '@/features/plans/PlanSelect'
import { PlanEndDateField } from '@/features/plans/planStatus'
import { isoDayIndia } from '@/types/plans'
import { useClinics, useUpdateClinic } from './queries'

const LIST_PATH = '/platform/clinics'

/** Stage 7c: Edit clinic (plan, beds, status), converted from EditClinicModal to its own route. */
export function EditClinicFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const back = () => navigate(LIST_PATH)
  const { data: clinics } = useClinics()
  const clinic = id ? (clinics ?? []).find((c) => c.id === id) : null
  const update = useUpdateClinic()
  const { register, control, handleSubmit, reset, setError, formState } = useForm<UpdateClinicInput>({ resolver: zodResolverFor(updateClinicSchema) })

  useEffect(() => {
    if (clinic) reset({ name: clinic.name, plan: clinic.plan, status: clinic.status, beds: clinic.beds, planAddOns: clinic.planAddOns ?? [], planMaxUsers: clinic.planMaxUsers ?? null, planExpiresOn: clinic.planStatus?.expiresAt ? isoDayIndia(clinic.planStatus.expiresAt) : null })
  }, [clinic, reset])

  const status = useWatch({ control, name: 'status' })
  const plan = useWatch({ control, name: 'plan' })
  // 19-Dec: the end date goes only when it was changed, so a renewal's exact time is kept.
  const onSubmit = handleSubmit(({ planExpiresOn, ...rest }) =>
    update.mutate(
      { id: clinic!.id, input: formState.dirtyFields.planExpiresOn ? { ...rest, planExpiresOn } : rest },
      {
        onSuccess: () => {
          notifySaved(`${rest.name} updated.`)
          back()
        },
        onError: (e) => showApiError(e, setError),
      },
    ),
  )

  if (!clinics) return <Loader />
  if (!clinic) return <Alert color="red">Clinic not found.</Alert>

  return (
    <FormPage title={`Edit ${clinic.name}`} onBack={back}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <TextInput label="Name" data-autofocus {...register('name')} error={formState.errors.name?.message} />
          <Group grow>
            <Controller
              control={control}
              name="plan"
              render={({ field }) => <PlanSelect value={field.value} onChange={field.onChange} />}
            />
            <Controller
              control={control}
              name="beds"
              render={({ field }) => <NumberInput label="Beds" min={0} allowDecimal={false} value={field.value} onChange={(v) => field.onChange(Number(v) || 0)} />}
            />
          </Group>
          <Group grow align="flex-start">
            <Controller control={control} name="planAddOns" render={({ field }) => <AddOnsSelect plan={plan} value={field.value ?? []} onChange={field.onChange} />} />
            <Controller
              control={control}
              name="planMaxUsers"
              render={({ field }) => (
                <NumberInput
                  label="User limit for this clinic"
                  description="Empty = the plan's limit"
                  min={1}
                  allowDecimal={false}
                  value={field.value ?? ''}
                  onChange={(v) => field.onChange(v === '' ? null : Number(v))}
                />
              )}
            />
          </Group>
          <Group grow align="flex-start">
            <Controller
              control={control}
              name="planExpiresOn"
              render={({ field }) => <PlanEndDateField value={field.value} onChange={field.onChange} error={formState.errors.planExpiresOn?.message} />}
            />
            <div />
          </Group>
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Status
            </Text>
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <SegmentedControl
                  data={[
                    { value: 'trial', label: 'Trial' },
                    { value: 'active', label: 'Active' },
                    { value: 'suspended', label: 'Suspended' },
                  ]}
                  {...field}
                />
              )}
            />
          </Stack>
          {status === 'suspended' && clinic.status !== 'suspended' && (
            <Alert color="red" variant="light" icon={<IconAlertTriangle />}>
              Everyone at this clinic is logged out and cannot log in until you reactivate it. Their data is kept.
            </Alert>
          )}
          <FormErrorSummary errors={formState.errors} />
          <Group justify="flex-end">
            <Button variant="default" onClick={back}>
              Cancel
            </Button>
            <Button type="submit" loading={update.isPending} color={status === 'suspended' && clinic.status !== 'suspended' ? 'red' : undefined}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </FormPage>
  )
}
