import { useMediaQuery } from '@mantine/hooks'
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

/** Bottom padding of the app shell's main area ("lg"). */
const BOTTOM_GAP = 20

/**
 * Two-pane screens (list on the left, details on the right): on a wide screen each pane scrolls
 * on its own and the two fill the window below whatever sits above them, so the page itself
 * hardly scrolls. On a phone or small tablet the panes stack and the page scrolls as usual.
 *
 * Put `ref` on the Grid and `pane` on each Grid.Col.
 */
export function useSplitPanes(minHeight = 420) {
  const wide = useMediaQuery('(min-width: 62em)')
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!wide || !el) {
      setHeight(null)
      return
    }
    const measure = () => {
      const top = el.getBoundingClientRect().top + window.scrollY
      setHeight(Math.max(minHeight, Math.floor(window.innerHeight - top - BOTTOM_GAP)))
    }
    measure()
    // What sits above the panes (a patient card, an alert) can grow or shrink: the panes follow.
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (ro && el.parentElement) ro.observe(el.parentElement)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [wide, minHeight])

  const pane: CSSProperties | undefined = height ? { height, overflowY: 'auto', overscrollBehavior: 'contain' } : undefined
  return { ref, pane }
}
