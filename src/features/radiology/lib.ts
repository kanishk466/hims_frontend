import { todayIST } from '@/lib/dates'

/** Radiology report filters from the URL. */
export const radQueryFromParams = (p: URLSearchParams) => ({ from: p.get('from') ?? todayIST(), to: p.get('to') ?? todayIST(), ...(p.get('section') ? { section: p.get('section')! } : {}) })

/** The printable report of a study, coming back to the current screen. */
export const radPrintUrl = (id: string) => `/print/rad-report/${id}?back=${encodeURIComponent(window.location.pathname)}`

/** Blanks a template leaves to fill ("__ cm"). */
export const hasBlanks = (html: string | null | undefined) => /_{2,}/.test((html ?? '').replace(/<[^>]*>/g, ' '))

/** Text of a report, to tell an empty editor from a written one. */
export const htmlText = (html: string | null | undefined) =>
  (html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
