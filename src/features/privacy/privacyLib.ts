import type { ConsentPurpose, ConsentState } from '@/types/privacy'

/** The time in a datetime-local box: now, in the browser's (IST) clock. */
export function nowLocal(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** The changes the form would write: purposes whose choice differs from what is on record (or need renewing). */
export function consentChanges(consents: ConsentState[], choice: Record<string, boolean>): { purpose: ConsentPurpose; given: boolean }[] {
  return consents
    .filter((c) => {
      const want = choice[c.purpose]
      if (want === undefined) return false
      if (want) return c.status !== 'given' || c.renew
      return c.status === 'given'
    })
    .map((c) => ({ purpose: c.purpose, given: choice[c.purpose]! }))
}
