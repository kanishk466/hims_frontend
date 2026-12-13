import { Grid, Select, TextInput } from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { PANEL_TYPE_LABELS, PANEL_TYPES } from '@/types/masters'

export type PanelTypeChoice = 'cash' | (typeof PANEL_TYPES)[number]

const PANEL_TYPE_OPTIONS = [{ value: 'cash', label: 'Cash' }, ...PANEL_TYPES.map((t) => ({ value: t, label: PANEL_TYPE_LABELS[t] }))]

export interface PanelCardValues {
  panelCardNo?: string | null
  panelPolicyNo?: string | null
  panelCardName?: string | null
  panelCardExpiry?: string | null
}

interface Props {
  panels: { id: string; name: string; type: string; active?: boolean }[]
  /** The type picked, or null to work it out from the panel (cash when none). */
  panelType: string | null | undefined
  panelId: string | null
  card: PanelCardValues
  onTypeChange: (type: PanelTypeChoice) => void
  onPanelChange: (id: string | null) => void
  onCardChange: (key: keyof PanelCardValues, value: string) => void
  errors?: Partial<Record<'panelId' | keyof PanelCardValues, string | undefined>>
  /** Card no. is required (registration); the casualty desk may leave it for later. */
  cardRequired?: boolean
  /** Grid span of each field. */
  span?: number
}

/** The panel's type when one is picked, else cash. */
function effectivePanelType(panelType: string | null | undefined, panelId: string | null, panels: { id: string; type: string }[]): PanelTypeChoice {
  if (panelType) return panelType as PanelTypeChoice
  if (!panelId || panelId === 'cash') return 'cash'
  return (panels.find((p) => p.id === panelId)?.type as PanelTypeChoice) ?? 'cash'
}

/**
 * App modifications (13-Dec): Panel type first (Cash, Corporate, TPA, Insurer, Government
 * scheme, Other); the panel list shows only that type. Every type except Cash asks for the
 * card no., policy no., name on card and card expiry.
 */
export function PanelCardFields({ panels, panelType, panelId, card, onTypeChange, onPanelChange, onCardChange, errors = {}, cardRequired, span = 6 }: Props) {
  const type = effectivePanelType(panelType, panelId, panels)
  const options = panels.filter((p) => p.type === type && (p.active !== false || p.id === panelId)).map((p) => ({ value: p.id, label: p.active === false ? `${p.name} (inactive)` : p.name }))
  const ymd = (d: Date | string | null) => (d ? (typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10)) : '')
  return (
    <Grid gap="sm">
      <Grid.Col span={{ base: 12, sm: span }}>
        <Select
          label="Panel type"
          data={PANEL_TYPE_OPTIONS}
          value={type}
          allowDeselect={false}
          onChange={(v) => {
            const next = (v ?? 'cash') as PanelTypeChoice
            onTypeChange(next)
            if (next !== type) onPanelChange(null)
          }}
        />
      </Grid.Col>
      {type !== 'cash' && (
        <>
          <Grid.Col span={{ base: 12, sm: span }}>
            <Select
              label="Panel"
              withAsterisk
              placeholder={options.length ? 'Choose' : `No ${PANEL_TYPE_LABELS[type as keyof typeof PANEL_TYPE_LABELS]} panels`}
              data={options}
              searchable
              value={panelId && panelId !== 'cash' ? panelId : null}
              onChange={(v) => onPanelChange(v)}
              error={errors.panelId}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: span }}>
            <TextInput label="Card no." withAsterisk={cardRequired} value={card.panelCardNo ?? ''} onChange={(e) => onCardChange('panelCardNo', e.currentTarget.value)} error={errors.panelCardNo} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: span }}>
            <TextInput label="Policy no." value={card.panelPolicyNo ?? ''} onChange={(e) => onCardChange('panelPolicyNo', e.currentTarget.value)} error={errors.panelPolicyNo} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: span }}>
            <TextInput label="Name on card" value={card.panelCardName ?? ''} onChange={(e) => onCardChange('panelCardName', e.currentTarget.value)} error={errors.panelCardName} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: span }}>
            <DatePickerInput
              label="Card expiry"
              valueFormat="DD-MM-YYYY"
              clearable
              value={card.panelCardExpiry || null}
              onChange={(d) => onCardChange('panelCardExpiry', ymd(d))}
              error={errors.panelCardExpiry}
            />
          </Grid.Col>
        </>
      )}
    </Grid>
  )
}
