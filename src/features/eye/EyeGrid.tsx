import { Autocomplete, Group, Table, Text, TextInput, Textarea } from '@mantine/core'
import type { GlassRx, Pair } from '@/types/eye'
import { GLASS_USES, LENS_TYPES } from '@/types/eye'

/**
 * Eye (20-Dec): the small grids of the eye forms. Every value is short free text (6/9, -1.25,
 * 90), typed in a narrow box with an accessible name that says what and which eye.
 */
export function Cell({ label, value, onChange, readOnly, w = 72 }: { label: string; value: string | undefined; onChange: (v: string) => void; readOnly?: boolean; w?: number }) {
  return (
    <TextInput
      size="xs"
      w={w}
      aria-label={label}
      value={value ?? ''}
      readOnly={readOnly}
      onChange={(e) => onChange(e.currentTarget.value)}
      styles={{ input: { textAlign: 'center', paddingInline: 4 } }}
    />
  )
}

/** Rows of OD / OS values, e.g. vision: Unaided, With glass, Pinhole… */
export function PairTable({
  title,
  rows,
  value,
  onChange,
  readOnly,
  w = 90,
}: {
  title: string
  rows: readonly (readonly [key: string, label: string])[]
  value: Record<string, Pair | undefined>
  onChange: (key: string, v: Pair) => void
  readOnly?: boolean
  w?: number
}) {
  return (
    <Table withTableBorder withColumnBorders verticalSpacing={2} fz="sm" w="auto" aria-label={title}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>{title}</Table.Th>
          <Table.Th ta="center">Right (OD)</Table.Th>
          <Table.Th ta="center">Left (OS)</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map(([key, label]) => {
          const v = value[key] ?? { od: '', os: '' }
          return (
            <Table.Tr key={key}>
              <Table.Td>{label}</Table.Td>
              <Table.Td>
                <Cell w={w} label={`${title} ${label} OD`} value={v.od} readOnly={readOnly} onChange={(od) => onChange(key, { ...v, od })} />
              </Table.Td>
              <Table.Td>
                <Cell w={w} label={`${title} ${label} OS`} value={v.os} readOnly={readOnly} onChange={(os) => onChange(key, { ...v, os })} />
              </Table.Td>
            </Table.Tr>
          )
        })}
      </Table.Tbody>
    </Table>
  )
}

type Eye = 'od' | 'os'
const EYES: [Eye, string][] = [
  ['od', 'Right (OD)'],
  ['os', 'Left (OS)'],
]

/** Columns per eye, one row per line (e.g. auto refraction Undilated / Dilated: Sph Cyl Axis). */
export function EyeColumnsTable<K extends string>({
  title,
  columns,
  rows,
  get,
  set,
  readOnly,
}: {
  title: string
  columns: readonly (readonly [K, string])[]
  rows: readonly (readonly [string, string])[]
  get: (row: string, eye: Eye, col: K) => string | undefined
  set: (row: string, eye: Eye, col: K, v: string) => void
  readOnly?: boolean
}) {
  return (
    <Table withTableBorder withColumnBorders verticalSpacing={2} fz="sm" w="auto" aria-label={title}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th rowSpan={2}>{title}</Table.Th>
          {EYES.map(([e, l]) => (
            <Table.Th key={e} colSpan={columns.length} ta="center">
              {l}
            </Table.Th>
          ))}
        </Table.Tr>
        <Table.Tr>
          {EYES.map(([e]) =>
            columns.map(([c, l]) => (
              <Table.Th key={`${e}-${c}`} ta="center" fw={500} fz="xs">
                {l}
              </Table.Th>
            )),
          )}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map(([row, label]) => (
          <Table.Tr key={row}>
            <Table.Td>{label}</Table.Td>
            {EYES.map(([e]) =>
              columns.map(([c, l]) => (
                <Table.Td key={`${e}-${c}`}>
                  <Cell w={62} label={`${title} ${label} ${e.toUpperCase()} ${l}`} value={get(row, e, c)} readOnly={readOnly} onChange={(v) => set(row, e, c, v)} />
                </Table.Td>
              )),
            )}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  )
}

/** Spectacle prescription: distance, add and near for each eye, PD, lens type and use. */
export function GlassRxEditor({ title = 'Glass prescription', value, onChange, readOnly }: { title?: string; value: GlassRx; onChange: (rx: GlassRx) => void; readOnly?: boolean }) {
  const distCols = [
    ['sph', 'Sph'],
    ['cyl', 'Cyl'],
    ['axis', 'Axis'],
    ['prism', 'Prism'],
    ['va', 'VA'],
  ] as const
  const nearCols = [
    ['sph', 'Sph'],
    ['cyl', 'Cyl'],
    ['axis', 'Axis'],
    ['nv', 'N.V.'],
  ] as const
  return (
    <div>
      <Group align="flex-start" gap="md">
        <EyeColumnsTable
          title={`${title} distance`}
          columns={distCols}
          rows={[['distance', 'Distance']]}
          readOnly={readOnly}
          get={(_r, e, c) => value.distance[e][c]}
          set={(_r, e, c, v) => onChange({ ...value, distance: { ...value.distance, [e]: { ...value.distance[e], [c]: v } } })}
        />
        <PairTable title={`${title} add`} rows={[['add', 'Add']]} value={{ add: value.add }} readOnly={readOnly} w={72} onChange={(_k, add) => onChange({ ...value, add })} />
      </Group>
      <Group align="flex-start" gap="md" mt="xs">
        <EyeColumnsTable
          title={`${title} near`}
          columns={nearCols}
          rows={[['near', 'Near']]}
          readOnly={readOnly}
          get={(_r, e, c) => value.near[e][c]}
          set={(_r, e, c, v) => onChange({ ...value, near: { ...value.near, [e]: { ...value.near[e], [c]: v } } })}
        />
        <Group gap="xs" align="flex-end">
          <TextInput
            size="xs"
            w={90}
            label="PD distance"
            value={value.pd.distance}
            readOnly={readOnly}
            onChange={(e) => onChange({ ...value, pd: { ...value.pd, distance: e.currentTarget.value } })}
          />
          <TextInput size="xs" w={90} label="PD near" value={value.pd.near} readOnly={readOnly} onChange={(e) => onChange({ ...value, pd: { ...value.pd, near: e.currentTarget.value } })} />
        </Group>
      </Group>
      <Group grow mt="xs" align="flex-start">
        <Autocomplete size="xs" label="Lens type" data={LENS_TYPES} value={value.lensType} readOnly={readOnly} onChange={(lensType) => onChange({ ...value, lensType })} />
        <Autocomplete size="xs" label="Use of glasses" data={GLASS_USES} value={value.use} readOnly={readOnly} onChange={(use) => onChange({ ...value, use })} />
        <TextInput
          size="xs"
          label="Frame / lens advice"
          placeholder="e.g. Anti-glare, photochromic"
          value={value.frame}
          readOnly={readOnly}
          onChange={(e) => onChange({ ...value, frame: e.currentTarget.value })}
        />
      </Group>
      <Textarea size="xs" mt="xs" label="Remarks" autosize minRows={1} value={value.remarks} readOnly={readOnly} onChange={(e) => onChange({ ...value, remarks: e.currentTarget.value })} />
    </div>
  )
}

export function Muted({ children }: { children: React.ReactNode }) {
  return (
    <Text size="xs" c="dimmed">
      {children}
    </Text>
  )
}
