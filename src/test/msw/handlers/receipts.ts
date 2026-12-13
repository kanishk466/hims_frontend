/**
 * P1 §6 screen 8 — receipt reprint search. HTTP-shaped twin of the real backend's
 * src/opd/receipts/receipts.service.ts: a read-only search/print layer over the existing
 * `Receipt`, not scoped to one bill or patient.
 */
import { http, type HttpHandler } from 'msw'
import { todayIST } from '@/lib/dates'
import { ApiError } from '@/api/client'
import { notFound, nowIso, requireClinic, requirePermission } from '@/api/_server'
import { brief } from './opdCommon.js'
import { authenticateFromRequest, respond, url } from './common.js'

export const receiptsHandlers: HttpHandler[] = [
  http.get(url('/opd/receipts'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.print')
      const clinicId = requireClinic(ctx)
      const q = new URL(request.url).searchParams
      const uhid = q.get('uhid') || undefined
      const billNo = q.get('billNo') || undefined
      const receiptNo = q.get('receiptNo') || undefined
      const date = q.get('date') || undefined
      const from = q.get('from') || date
      const to = q.get('to') || date
      if (from && to && from > to) throw new ApiError(400, 'invalid', 'From date is after To date.', { from: 'After To date' })
      if (!uhid && !billNo && !receiptNo && !from && !to) {
        throw new ApiError(400, 'filter', 'Search by at least one of UHID, bill number, receipt number, or date.')
      }

      let rows = ctx.db.receipts.filter((r) => r.clinicId === clinicId)

      if (uhid) {
        const patient = ctx.db.patients.find((p) => p.clinicId === clinicId && p.uhid === uhid)
        if (!patient) return []
        rows = rows.filter((r) => r.patientId === patient.id || ctx.db.bills.find((b) => b.id === r.billId)?.patientId === patient.id)
      }
      if (billNo) {
        const bill = ctx.db.bills.find((b) => b.clinicId === clinicId && b.billNo === billNo)
        if (!bill) return []
        rows = rows.filter((r) => r.billId === bill.id)
      }
      if (receiptNo) rows = rows.filter((r) => r.receiptNo === receiptNo)
      if (from || to) {
        const lo = from ?? to!
        const hi = to ?? from!
        rows = rows.filter((r) => todayIST(new Date(r.at)) >= lo && todayIST(new Date(r.at)) <= hi)
      }

      rows = [...rows].sort((a, b) => b.at.localeCompare(a.at))

      return rows.map((r) => {
        const bill = r.billId ? ctx.db.bills.find((b) => b.id === r.billId && b.clinicId === clinicId) : undefined
        const patientId = r.patientId ?? bill?.patientId
        const patient = patientId ? ctx.db.patients.find((p) => p.id === patientId && p.clinicId === clinicId) : undefined
        return {
          id: r.id,
          receiptNo: r.receiptNo,
          kind: r.kind,
          totalPaise: r.totalPaise,
          at: r.at,
          patientName: patient?.name ?? '?',
          uhid: patient?.uhid ?? '?',
          billId: r.billId,
          billNo: bill?.billNo ?? null,
          receivedByName: r.receivedByName,
        }
      })
    }),
  ),

  http.get(url('/opd/receipts/:id/print-view'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.billing.print')
      const clinicId = requireClinic(ctx)
      const receipt = ctx.db.receipts.find((r) => r.id === (params.id as string) && r.clinicId === clinicId) ?? notFound('Receipt')
      const bill = receipt.billId ? ctx.db.bills.find((b) => b.id === receipt.billId && b.clinicId === clinicId) : null
      const patientId = receipt.patientId ?? bill?.patientId ?? null
      const patient = patientId ? ctx.db.patients.find((p) => p.id === patientId && p.clinicId === clinicId) : null
      if (!patient) throw new ApiError(409, 'incomplete', 'This receipt has no patient on record.')
      const c = ctx.db.clinics.find((x) => x.id === clinicId)!
      const duplicate = new URL(request.url).searchParams.get('duplicate') === 'true'
      return {
        clinic: {
          name: c.name,
          legalName: c.legalName,
          addressLine: c.addressLine,
          city: c.city,
          pinCode: c.pinCode,
          phone: c.phone,
          email: c.email,
          logoDataUrl: c.logoDataUrl,
          registrationNo: c.registrationNo,
        },
        patient: brief(ctx.db, patient),
        bill: bill ? { id: bill.id, billNo: bill.billNo } : null,
        receipt,
        duplicate,
        printedAt: nowIso(),
      }
    }),
  ),
]
