import { Select } from '@mantine/core'
import { Controller, type Control } from 'react-hook-form'
import type { ServiceGroup, ServiceInput } from '@/types/masters'
import { RADIOLOGY_SECTION } from '@/types/masters'
import { useDepartments, useValueList } from './queries'

/**
 * 18-Dec: the service's department. An investigation belongs to a lab section (Hematology,
 * Biochemistry… from the lab's section list) or to Radiology; anything else to a hospital
 * department.
 */
export function ServiceDepartmentField({ control, group }: { control: Control<ServiceInput>; group: ServiceGroup | undefined }) {
  const { data: departments } = useDepartments()
  const { data: sections } = useValueList('labSection')
  if (group === 'investigation') {
    const data = [
      { group: 'Laboratory', items: (sections ?? []).filter((s) => s.active).map((s) => ({ value: s.code, label: s.label })) },
      { group: 'Radiology', items: [{ value: RADIOLOGY_SECTION, label: 'Radiology' }] },
    ]
    return (
      <Controller
        control={control}
        name="section"
        render={({ field, fieldState }) => (
          <Select
            label="Department (lab section)"
            description="Kept in step with the lab / radiology test master"
            placeholder="Choose the section"
            data={data}
            clearable
            searchable
            value={field.value ?? null}
            onChange={field.onChange}
            error={fieldState.error?.message}
          />
        )}
      />
    )
  }
  return (
    <Controller
      control={control}
      name="departmentId"
      render={({ field }) => (
        <Select label="Department (optional)" data={(departments ?? []).map((d) => ({ value: d.id, label: d.name }))} clearable value={field.value ?? null} onChange={field.onChange} />
      )}
    />
  )
}
