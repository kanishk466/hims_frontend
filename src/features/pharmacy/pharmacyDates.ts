/** The last day of the month of a YYYY-MM-DD date (2028-12-01 → 2028-12-31). */
export function endOfMonth(ymd: string): string {
  const [y, m] = ymd.slice(0, 7).split('-').map(Number)
  const last = new Date(Date.UTC(y!, m!, 0)).getUTCDate()
  return `${ymd.slice(0, 7)}-${String(last).padStart(2, '0')}`
}
