import { MultiSelect, Select, type SelectProps } from '@mantine/core'
import { formatINR } from '@/lib/money'
import { PLANS, planLabel } from '@/types/clinic'
import { useAllPlans } from './queries'

/** 18-Dec: choose a clinic's plan from the catalogue (the starting plans until it loads). */
export function PlanSelect({ value, onChange, ...rest }: Omit<SelectProps, 'data' | 'value' | 'onChange'> & { value: string | undefined; onChange: (v: string) => void }) {
  const { data } = useAllPlans()
  const options = data
    ? data.plans.filter((p) => p.active || p.key === value).map((p) => ({ value: p.key, label: p.pricePaise ? `${p.name} · ${formatINR(p.pricePaise)}/month` : p.name }))
    : PLANS.map((p) => ({ value: p, label: planLabel(p) }))
  if (value && !options.some((o) => o.value === value)) options.push({ value, label: planLabel(value) })
  return <Select label="Plan" data={options} allowDeselect={false} value={value ?? null} onChange={(v) => v && onChange(v)} {...rest} />
}

/** 18-Dec: features added on top of the clinic's plan (a "configurable" package). */
export function AddOnsSelect({ plan, value, onChange }: { plan: string | undefined; value: string[]; onChange: (v: string[]) => void }) {
  const { data } = useAllPlans()
  if (!data) return null
  const inPlan = new Set(data.plans.find((p) => p.key === plan)?.features ?? [])
  return (
    <MultiSelect
      label="Add-ons"
      description="Features on top of the plan"
      placeholder={value.length ? undefined : 'None'}
      data={data.features.filter((f) => !inPlan.has(f.key)).map((f) => ({ value: f.key, label: f.label }))}
      value={value.filter((v) => !inPlan.has(v))}
      onChange={onChange}
      clearable
    />
  )
}
