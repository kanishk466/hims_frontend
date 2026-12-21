import { useActiveRole } from '@/auth/activeRole'
import { useSession } from '@/auth/queries'
import { useState } from 'react'
import type { ReportResult } from '@/types/reports'
import type { Drug } from '@/types/masters'
import type { BillView } from '@/types/opd'
import type { PharmacyReportQuery, PharmacyReportResult } from '@/types/pharmacy'
import { todayIST } from '@/lib/dates'
import { useStores } from './queries'
import { useStoreScope } from './storeScope'

/** Helpers shared by the pharmacy screens (kept apart from components for fast refresh). */

export const pharmacyPrintPath = (billId: string) => `/print/pharmacy/${billId}`
/** Main Drug Store (13-Dec). */
export const poPrintPath = (id: string) => `/print/purchase-order/${id}`

export const itemLabel = (d: Pick<Drug, 'brand' | 'strength'>) => `${d.brand}${d.strength ? ` ${d.strength}` : ''}`

const STORE_KEY = 'hims.pharmacy.store'
const remembered = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** The stores this screen offers (Optical, 21-Dec: only optical stores on the optical screens). */
export function useScopedStores() {
  const { data } = useStores()
  const { storeType } = useStoreScope()
  // The pharmacy screens list optical stores last, so the pharmacy's own store is the default.
  return storeType ? data?.filter((s) => s.storeType === storeType) : data && [...data.filter((s) => s.storeType !== 'optical'), ...data.filter((s) => s.storeType === 'optical')]
}

/** The counter's store: the one used last on this computer, else the first. */
export function useStoreChoice(): [string | null, (id: string | null) => void] {
  const stores = useScopedStores()
  // Optical (21-Dec): the optical screens remember their own store.
  const { storeType } = useStoreScope()
  const key = storeType ? `${STORE_KEY}.${storeType}` : STORE_KEY
  const [chosen, setChosen] = useState<string | null>(() => remembered(key))
  const storeId = stores?.some((s) => s.id === chosen) ? chosen : (stores?.[0]?.id ?? null)
  const choose = (id: string | null) => {
    setChosen(id)
    try {
      if (id) localStorage.setItem(key, id)
    } catch {
      /* private mode */
    }
  }
  return [storeId, choose]
}

/** GST inside an MRP-inclusive amount, by rate: what a pharmacy invoice must show. */
export function gstSummary(b: BillView) {
  const byRate = new Map<number, { taxable: number; tax: number }>()
  for (const l of b.lines) {
    const rate = l.item?.gstPercent ?? 0
    const amount = l.patientPaise
    const taxable = Math.round((amount * 100) / (100 + rate))
    const row = byRate.get(rate) ?? { taxable: 0, tax: 0 }
    row.taxable += taxable
    row.tax += amount - taxable
    byRate.set(rate, row)
  }
  return [...byRate.entries()].sort((a, b) => a[0] - b[0])
}

/** The pharmacy report renders with the OPD report body (same tiles/table shape). */
export const asReport = (r: PharmacyReportResult) => r as unknown as ReportResult

export function queryFromParams(p: URLSearchParams): PharmacyReportQuery {
  const today = todayIST()
  return {
    from: p.get('from') ?? today,
    to: p.get('to') ?? today,
    ...(p.get('store') ? { storeId: p.get('store')! } : {}),
    ...(p.get('item') ? { itemId: p.get('item')! } : {}),
    ...(p.get('dept') ? { departmentId: p.get('dept')! } : {}),
    ...(p.get('days') ? { days: Number(p.get('days')) } : {}),
  }
}

/** The default requesting role: the "Working as" role, else the user's only role. */
export function useDefaultRequestingRole(): string | null {
  const { data: session } = useSession()
  const { active } = useActiveRole()
  const roles = session?.roles ?? []
  return active?.id ?? (roles.length === 1 ? roles[0]!.id : null)
}
