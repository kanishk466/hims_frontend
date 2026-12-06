import { createTheme, type MantineThemeOverride } from '@mantine/core'
import { CUSTOM_COLOR_KEY, DEFAULT_PRIMARY_COLOR, shadesFromHex } from './appearance'

/** Everything except the accent color, which the user picks in Appearance. */
const overrides: MantineThemeOverride = {
  defaultRadius: 'md',
  // Shade 8 (Mantine's dark default) turns filled buttons into dark, muddy blocks on a dark
  // page. Shade 6 is the accent's own shade in both schemes, and white labels stay readable.
  primaryShade: { light: 6, dark: 6 },
  fontFamily: 'Inter, "Segoe UI", system-ui, -apple-system, Roboto, sans-serif',
  headings: { fontWeight: '650' },
  components: {
    Button: { defaultProps: { size: 'sm' } },
    TextInput: { defaultProps: { size: 'sm' } },
  },
}

/** The app theme for the given primary color; a custom hex color gets a generated `brand` scale. */
export function createAppTheme(primaryColor: string = DEFAULT_PRIMARY_COLOR, customColor?: string) {
  return createTheme({
    ...overrides,
    primaryColor,
    ...(primaryColor === CUSTOM_COLOR_KEY && customColor ? { colors: { [CUSTOM_COLOR_KEY]: shadesFromHex(customColor) } } : {}),
  })
}

export const theme = createAppTheme()
