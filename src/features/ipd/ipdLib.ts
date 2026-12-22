/** IPD (22-Dec): print paths and helpers, kept apart from components for fast refresh. */
export const dischargePrintPath = (id: string) => `/print/ipd-discharge/${id}`
export const ipdBillPrintPath = (id: string) => `/print/ipd-bill/${id}`
export const admissionPrintPath = (id: string) => `/print/ipd-admission/${id}`
/** "2026-12-22T10:30" in India, for a datetime-local input. */
export const nowLocal = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 16)
export const num = (v: string | number) => (typeof v === 'number' ? v : v === '' ? undefined : Number(v))
/** Drops blank optional values so the server's optional fields stay optional. */
export const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T
export const bpText = (d: { bpSys?: number; bpDia?: number }) => (d.bpSys !== undefined && d.bpDia !== undefined ? `${d.bpSys}/${d.bpDia}` : '')
