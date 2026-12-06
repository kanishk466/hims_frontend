import type { MantineColorsTuple } from '@mantine/core'

/**
 * Appearance preferences (accent color + light/dark mode) are a device-level UI preference stored
 * in the browser, never on the server. `primaryColor` is either one of Mantine's built-in color
 * names below, or `'brand'` for a user-picked hex color whose shade scale is generated at runtime.
 */

/** Ready-made accent colors. Each one is a Mantine theme color name, so no palette is bundled. */
export const BRAND_PRESETS = [
  { name: 'teal', label: 'Teal' },
  { name: 'cyan', label: 'Cyan' },
  { name: 'blue', label: 'Blue' },
  { name: 'indigo', label: 'Indigo' },
  { name: 'violet', label: 'Violet' },
  { name: 'grape', label: 'Grape' },
  { name: 'pink', label: 'Pink' },
  { name: 'red', label: 'Red' },
  { name: 'orange', label: 'Orange' },
  { name: 'yellow', label: 'Yellow' },
  { name: 'lime', label: 'Lime' },
  { name: 'green', label: 'Green' },
] as const

export type BrandPresetName = (typeof BRAND_PRESETS)[number]['name']
/** Theme color key that holds the generated scale of a custom color. */
export const CUSTOM_COLOR_KEY = 'brand'
export const DEFAULT_PRIMARY_COLOR: BrandPresetName = 'teal'
export const DEFAULT_CUSTOM_COLOR = '#0ca678'

/** Mantine treats a color as "light" above this luminance and would print black text on it. */
const LIGHT_LUMINANCE = 0.179

/** Accepts `#abc`, `abc`, `#aabbcc`; returns lower-case `#aabbcc`, or null when it is not a hex color. */
export function normalizeHex(input: string): string | null {
  const raw = input.trim().replace(/^#/, '')
  if (!/^([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw)) return null
  const six = raw.length === 3 ? raw.split('').map((ch) => ch + ch).join('') : raw
  return `#${six.toLowerCase()}`
}

function toRgb(hex: string): [number, number, number] {
  const value = normalizeHex(hex) ?? DEFAULT_CUSTOM_COLOR
  return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as [number, number, number]
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0')).join('')}`
}

/** Mixes `weight` of `target` into `hex` (0 = hex, 1 = target). */
function mix(hex: string, target: [number, number, number], weight: number): string {
  const from = toRgb(hex)
  return toHex([from[0] + (target[0] - from[0]) * weight, from[1] + (target[1] - from[1]) * weight, from[2] + (target[2] - from[2]) * weight])
}

function relativeLuminance(hex: string): number {
  const linear = toRgb(hex).map((channel) => {
    const c = channel / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

const WHITE: [number, number, number] = [255, 255, 255]
const BLACK: [number, number, number] = [0, 0, 0]

/**
 * Builds the 10 shades Mantine expects around the user's color (shade 6 is the primary shade in the
 * light scheme). Filled primary controls print white text, so a pale pick is darkened just enough to
 * stay readable; dark picks are used exactly as chosen.
 */
export function shadesFromHex(input: string): MantineColorsTuple {
  const base = normalizeHex(input) ?? DEFAULT_CUSTOM_COLOR
  const [tint0, tint1, tint2, tint3, tint4, tint5] = [0.92, 0.76, 0.58, 0.4, 0.24, 0.1].map((weight) => mix(base, WHITE, weight))
  let primary = base
  for (let i = 0; i < 24 && relativeLuminance(primary) > LIGHT_LUMINANCE; i += 1) primary = mix(primary, BLACK, 0.1)
  const [shade7, shade8, shade9] = [0.15, 0.3, 0.45].map((weight) => mix(primary, BLACK, weight))
  return [tint0, tint1, tint2, tint3, tint4, tint5, primary, shade7, shade8, shade9]
}
