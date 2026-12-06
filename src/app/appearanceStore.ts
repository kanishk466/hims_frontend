import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_CUSTOM_COLOR, DEFAULT_PRIMARY_COLOR } from './appearance'

/**
 * Accent color preference (whoever uses this browser). Light/dark mode is Mantine's own color scheme
 * manager. Kept in Zustand so the provider re-themes the whole app the moment it changes.
 */
interface AppearanceState {
  /** A Mantine color name, or 'brand' when the user picked their own hex color. */
  primaryColor: string
  customColor: string
  setPrimaryColor: (primaryColor: string) => void
  setCustomColor: (customColor: string) => void
  reset: () => void
}

export const useAppearanceStore = create<AppearanceState>()(
  persist(
    (set) => ({
      primaryColor: DEFAULT_PRIMARY_COLOR,
      customColor: DEFAULT_CUSTOM_COLOR,
      setPrimaryColor: (primaryColor) => set({ primaryColor }),
      setCustomColor: (customColor) => set({ customColor }),
      reset: () => set({ primaryColor: DEFAULT_PRIMARY_COLOR, customColor: DEFAULT_CUSTOM_COLOR }),
    }),
    { name: 'hms-appearance-v1' },
  ),
)
