/** IVF (21-Dec): print paths and small helpers, kept apart from components for fast refresh. */
export const consentPrintPath = (coupleId: string, key: string, cycleId?: string | null) => `/print/ivf-consent/${coupleId}/${key}${cycleId ? `?cycle=${cycleId}` : ''}`
export const cyclePrintPath = (id: string) => `/print/ivf-cycle/${id}`
/** "2026-12-21T10:30" for a datetime-local input. */
export const nowLocal = () => {
  const d = new Date(Date.now() + 5.5 * 3600_000)
  return d.toISOString().slice(0, 16)
}
export const num = (v: string | number) => (typeof v === 'number' ? v : v === '' ? undefined : Number(v))
