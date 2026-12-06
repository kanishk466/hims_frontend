import { Button, ColorInput, Group, type MantineColorScheme, Modal, SegmentedControl, SimpleGrid, Stack, Text, UnstyledButton, useMantineColorScheme } from '@mantine/core'
import { IconCheck } from '@tabler/icons-react'
import { useState } from 'react'
import { BRAND_PRESETS, CUSTOM_COLOR_KEY, DEFAULT_CUSTOM_COLOR, normalizeHex } from '@/app/appearance'
import { useAppearanceStore } from '@/app/appearanceStore'

/**
 * Lets whoever is using this browser choose the accent color and light/dark mode. The choice is a
 * device preference (localStorage), so it survives reloads without touching the API.
 */
export function AppearanceModal({ onClose }: { onClose: () => void }) {
  const { colorScheme, setColorScheme } = useMantineColorScheme()
  const primaryColor = useAppearanceStore((s) => s.primaryColor)
  const customColor = useAppearanceStore((s) => s.customColor)
  const setPrimaryColor = useAppearanceStore((s) => s.setPrimaryColor)
  const setCustomColor = useAppearanceStore((s) => s.setCustomColor)
  const reset = useAppearanceStore((s) => s.reset)
  // The input holds a half-typed value (e.g. "#0c"); only complete hex colors are applied.
  const [draft, setDraft] = useState(customColor)

  const selectedLabel = primaryColor === CUSTOM_COLOR_KEY ? `Custom ${customColor}` : (BRAND_PRESETS.find((p) => p.name === primaryColor)?.label ?? primaryColor)

  const resetAll = () => {
    reset()
    setDraft(DEFAULT_CUSTOM_COLOR)
  }

  return (
    <Modal opened onClose={onClose} title="Appearance" size="md">
      <Stack gap="lg">
        <div>
          <Text size="sm" fw={600} mb={6}>
            Color mode
          </Text>
          <SegmentedControl
            fullWidth
            value={colorScheme}
            onChange={(value) => setColorScheme(value as MantineColorScheme)}
            data={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
              { value: 'auto', label: 'System' },
            ]}
          />
        </div>

        <div>
          <Text size="sm" fw={600}>Accent color</Text>
          <Text size="xs" c="dimmed" mb={8}>
            Buttons, links, selected menu items and highlights use this color. Currently: {selectedLabel}.
          </Text>
          <SimpleGrid cols={6} spacing="xs">
            {BRAND_PRESETS.map((preset) => {
              const selected = primaryColor === preset.name
              return (
                <UnstyledButton
                  key={preset.name}
                  onClick={() => setPrimaryColor(preset.name)}
                  aria-label={`${preset.label} accent color`}
                  aria-pressed={selected}
                  title={preset.label}
                  style={{
                    height: 34,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 'var(--mantine-radius-md)',
                    background: `var(--mantine-color-${preset.name}-6)`,
                    outline: selected ? '2px solid var(--mantine-color-text)' : '1px solid var(--mantine-color-default-border)',
                    outlineOffset: 2,
                  }}
                >
                  {selected && <IconCheck size={18} stroke={3} color="var(--mantine-color-white)" style={{ filter: 'drop-shadow(0 0 1px rgba(0, 0, 0, 0.7))' }} />}
                </UnstyledButton>
              )
            })}
          </SimpleGrid>
        </div>

        <ColorInput
          label="Or pick your own color"
          description="Any hex color; the app builds a matching set of shades from it."
          format="hex"
          value={draft}
          onChange={(value) => {
            setDraft(value)
            const hex = normalizeHex(value)
            if (hex) {
              setCustomColor(hex)
              setPrimaryColor(CUSTOM_COLOR_KEY)
            }
          }}
          swatches={['#0ca678', '#1971c2', '#7048e8', '#c2255c', '#e03131', '#f08c00', '#2f9e44', '#495057']}
          withEyeDropper
        />

        <Group justify="space-between">
          <Button variant="default" onClick={resetAll}>
            Reset to default
          </Button>
          <Button onClick={onClose}>Done</Button>
        </Group>
      </Stack>
    </Modal>
  )
}
