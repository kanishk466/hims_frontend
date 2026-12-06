import { MantineProvider } from '@mantine/core'
import { ModalsProvider } from '@mantine/modals'
import { Notifications } from '@mantine/notifications'
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { type ReactNode, useMemo } from 'react'
import { useAppearanceStore } from './appearanceStore'
import { startCrossTabSync } from './crossTabSync'
import { createQueryClient } from './queryClient'
import { createAppTheme } from './theme'

const queryClient = createQueryClient()
startCrossTabSync(queryClient)

export function AppProviders({ children, client = queryClient }: { children: ReactNode; client?: QueryClient }) {
  // The accent color is a device preference, so the theme is rebuilt whenever the user changes it.
  const primaryColor = useAppearanceStore((s) => s.primaryColor)
  const customColor = useAppearanceStore((s) => s.customColor)
  const theme = useMemo(() => createAppTheme(primaryColor, customColor), [primaryColor, customColor])

  return (
    <MantineProvider theme={theme} defaultColorScheme="light" env={import.meta.env.MODE === 'test' ? 'test' : 'default'}>
      <QueryClientProvider client={client}>
        <ModalsProvider>
          {/* BUG-014: top-right so a success toast never covers Continue / Save at the bottom. */}
          <Notifications position="top-right" limit={3} autoClose={3000} />
          {children}
        </ModalsProvider>
        {import.meta.env.DEV && <ReactQueryDevtools buttonPosition="bottom-left" />}
      </QueryClientProvider>
    </MantineProvider>
  )
}
