/**
 * Pharmacy (10-Dec). A small in-memory stand-in for the backend's /pharmacy routes, enough for
 * the screens' tests: one store, two items with batches, sales that record what was sent, and
 * requisitions. The real rules (FEFO, stock ledger, returns) are tested in the backend's e2e.
 */
import { http, HttpResponse, type HttpHandler } from 'msw'
import { requireClinic, requirePermission } from '@/api/_server'
import { ApiError } from '@/api/client'
import { authenticateFromRequest, respond, url } from './common.js'

interface State {
  sales: unknown[]
  decisions: { id: string; body: unknown }[]
  requisitions: Record<string, unknown>[]
  legacyMoved?: boolean
}
export const pharmacyMock: State = { sales: [], decisions: [], requisitions: [] }

const STORE = { id: 'store-1', name: 'Main Pharmacy', code: 'PHAR', type: 'pharmacy', active: true }
const WARD = { id: 'ward-1', name: 'Ward Nurse', type: 'role' }
const ITEMS = [
  { itemId: 'item-para', name: 'Crocin 500 mg', code: 'CRO500', generic: 'Paracetamol', form: 'TABLET', unit: 'Tablet', itemType: 'medicine', schedule: 'none', highAlert: false, qty: 460, mrpPaise: 200, nearestExpiry: '2027-02-28', rackName: 'A' },
  { itemId: 'item-gloves', name: 'Surgical gloves', code: 'GLV', generic: '', form: '', unit: 'Pair', itemType: 'consumable', schedule: 'none', highAlert: false, qty: 0, mrpPaise: 1500, nearestExpiry: null, rackName: 'C' },
]

export function resetPharmacyMock() {
  pharmacyMock.sales = []
  pharmacyMock.decisions = []
  pharmacyMock.legacyMoved = false
  pharmacyMock.requisitions = [
    {
      id: 'req-1',
      reqNo: 'REQ/2026-27/000001',
      departmentId: WARD.id,
      departmentName: WARD.name,
      storeId: STORE.id,
      storeName: STORE.name,
      priority: 'urgent',
      lines: [{ itemId: 'item-para', name: 'Crocin 500 mg', unit: 'Tablet', requestedQty: 50, approvedQty: null, issuedQty: 0 }],
      status: 'pending',
      narration: null,
      createdByName: 'Sneha Gaikwad',
      createdAt: '2026-12-10T04:00:00.000Z',
      decidedByName: null,
      decidedAt: null,
      decisionNote: null,
      lastIssuedAt: null,
    },
  ]
}
resetPharmacyMock()

const auth = (request: Request, perms: Parameters<typeof requirePermission>[1]) => {
  const ctx = authenticateFromRequest(request)
  requirePermission(ctx, perms)
  requireClinic(ctx)
  return ctx
}

function previewOf(body: { lines: { itemId: string; qty: number }[]; discountPercent?: number }) {
  const lines = body.lines.map((l, i) => {
    const it = ITEMS.find((x) => x.itemId === l.itemId)
    if (!it) throw new ApiError(400, 'invalid', 'An item on the bill is not available.')
    if (l.qty > it.qty) throw new ApiError(409, 'stock', `Only ${it.qty} ${it.unit} of ${it.name} in stock.`)
    const amount = l.qty * it.mrpPaise
    return {
      id: `line-${i}`,
      serviceId: 'svc-pharmacy',
      code: it.code,
      name: it.name,
      group: 'pharmacy',
      qty: l.qty,
      ratePaise: it.mrpPaise,
      amountPaise: amount,
      panelPaise: 0,
      patientPaise: amount,
      priceNote: '',
      item: { itemId: it.itemId, batchId: 'batch-1', batchNo: 'CR2312', expiry: '2027-02-28', storeId: STORE.id, unit: it.unit, mrpPaise: it.mrpPaise, gstPercent: 12, hsnCode: '3004' },
    }
  })
  const gross = lines.reduce((s, l) => s + l.amountPaise, 0)
  const discount = Math.round((gross * (body.discountPercent ?? 0)) / 100)
  return { lines, grossPaise: gross, panelPaise: 0, panelCredit: null, patientGrossPaise: gross, discountPaise: discount, patientNetPaise: gross - discount, discountNeedsApproval: false, copayPercent: 0, copayPaise: 0 }
}

export const pharmacyHandlers: HttpHandler[] = [
  http.get(url('/pharmacy/stores'), ({ request }) => respond(() => (auth(request, ['pharmacy.issue.view', 'pharmacy.stock.view', 'pharmacy.requisitions.create', 'pharmacy.requisitions.view', 'pharmacy.reports.view']), [STORE]))),
  // Role-wise stores (12-Dec): one department left over with stock from before.
  http.get(url('/pharmacy/legacy-locations'), ({ request }) =>
    respond(() => (auth(request, ['admin.roles.edit']), pharmacyMock.legacyMoved ? [] : [{ id: 'dept-old', name: 'Old Ward', batches: 2, stockQty: 35, openRequisitions: 0 }])),
  ),
  http.post(url('/pharmacy/legacy-locations/:id/move'), ({ request }) =>
    respond(() => {
      auth(request, ['admin.roles.edit'])
      pharmacyMock.legacyMoved = true
      return { ok: true }
    }, 201),
  ),
  http.get(url('/pharmacy/locations'), ({ request }) => respond(() => (auth(request, ['pharmacy.issue.view', 'pharmacy.stock.view', 'pharmacy.requisitions.create', 'pharmacy.requisitions.view', 'pharmacy.consume.create']), [{ id: STORE.id, name: STORE.name, type: 'pharmacy' }, WARD]))),
  http.get(url('/pharmacy/search'), ({ request }) =>
    respond(() => {
      auth(request, 'pharmacy.issue.view')
      const q = (new URL(request.url).searchParams.get('q') ?? '').toLowerCase()
      return ITEMS.filter((i) => i.name.toLowerCase().includes(q) || i.generic.toLowerCase().includes(q))
    }),
  ),
  http.get(url('/pharmacy/stock/:storeId/items/:itemId/batches'), ({ request }) =>
    respond(() => {
      auth(request, ['pharmacy.issue.view', 'pharmacy.stock.view'])
      return [{ id: 'batch-1', storeId: STORE.id, itemId: 'item-para', batchNo: 'CR2312', expiry: '2027-02-28', qty: 60, costPaise: 115, mrpPaise: 200, gstPercent: 12, expired: false, daysToExpiry: 80 }]
    }),
  ),
  http.get(url('/pharmacy/stock'), ({ request }) =>
    respond(() => {
      auth(request, ['pharmacy.stock.view', 'pharmacy.issue.view'])
      return [
        { itemId: 'item-para', name: 'Crocin 500 mg', code: 'CRO500', generic: 'Paracetamol', itemType: 'medicine', unit: 'Tablet', rackName: 'A', shelfName: '1', qty: 460, expiredQty: 0, batches: 2, nearestExpiry: '2027-02-28', mrpPaise: 200, costValuePaise: 55000, mrpValuePaise: 92000, minLevel: 50, maxLevel: 500, reorderLevel: 100, reorderQty: 300, status: 'ok' },
        { itemId: 'item-pan', name: 'Pan 40 mg', code: 'PAN40', generic: 'Pantoprazole', itemType: 'medicine', unit: 'Tablet', rackName: 'B', shelfName: '1', qty: 25, expiredQty: 0, batches: 1, nearestExpiry: '2028-03-31', mrpPaise: 1150, costValuePaise: 16250, mrpValuePaise: 28750, minLevel: 30, maxLevel: 300, reorderLevel: 60, reorderQty: 150, status: 'low' },
      ]
    }),
  ),
  http.get(url('/pharmacy/patients/:patientId/prescriptions'), ({ request }) => respond(() => (auth(request, 'pharmacy.issue.view'), []))),
  http.post(url('/pharmacy/sales/preview'), async ({ request }) => {
    const body = (await request.json()) as Parameters<typeof previewOf>[0]
    return respond(() => (auth(request, 'pharmacy.issue.create'), previewOf(body)), 201)
  }),
  http.post(url('/pharmacy/sales'), async ({ request }) => {
    const body = (await request.json()) as Parameters<typeof previewOf>[0] & { walkIn?: { name: string } }
    return respond(() => {
      const ctx = auth(request, 'pharmacy.issue.create')
      const p = previewOf(body)
      pharmacyMock.sales.push(body)
      return {
        ...p,
        id: `bill-ph-${pharmacyMock.sales.length}`,
        clinicId: ctx.clinicId,
        billNo: `PHB/2026-27/00000${pharmacyMock.sales.length}`,
        visitId: 'v-ph',
        patientId: 'walk-in',
        payerId: 'cash',
        discount: null,
        paidPaise: 0,
        adjustmentPaise: 0,
        status: 'unpaid',
        clearance: 'pending',
        creditApproval: null,
        details: { pharmacy: { storeId: STORE.id, storeName: STORE.name, walkIn: body.walkIn, dispenserName: 'Rahul Pawar' } },
        cancelReason: null,
        cancelledBy: null,
        cancelledAt: null,
        createdBy: ctx.user.id,
        createdByName: ctx.user.name,
        createdAt: new Date().toISOString(),
        patient: { id: 'walk-in', uhid: 'WALK-IN', name: body.walkIn?.name ?? 'Patient', gender: 'O', dob: '1900-01-01', dobApprox: true, mobile: '', category: 'general', allergies: [] },
        visit: { visitNo: 'P1', tokenNo: 1, token: 'P1', mlc: null, date: '2026-12-10', visitType: 'pharmacy', doctorName: 'SELF', visitTypeLabel: 'Pharmacy sale' },
        payerName: 'Cash',
        receipts: [],
      }
    }, 201)
  }),
  http.get(url('/pharmacy/requisitions'), ({ request }) =>
    respond(() => {
      auth(request, ['pharmacy.requisitions.view', 'pharmacy.requisitions.approve', 'pharmacy.deptIssue.view'])
      const status = new URL(request.url).searchParams.get('status')
      return pharmacyMock.requisitions.filter((r) => !status || status.split(',').includes(r.status as string))
    }),
  ),
  http.post(url('/pharmacy/requisitions/:id/decide'), async ({ request, params }) => {
    const body = (await request.json()) as { approve: boolean; lines: { itemId: string; approvedQty: number }[] }
    return respond(() => {
      auth(request, 'pharmacy.requisitions.approve')
      pharmacyMock.decisions.push({ id: params.id as string, body })
      const r = pharmacyMock.requisitions.find((x) => x.id === params.id)!
      r.status = body.approve ? 'approved' : 'rejected'
      r.lines = (r.lines as { itemId: string }[]).map((l) => ({ ...l, approvedQty: body.lines.find((x) => x.itemId === l.itemId)?.approvedQty ?? null }))
      return r
    }, 201)
  }),
  http.get(url('/pharmacy/suppliers'), ({ request }) => respond(() => (auth(request, ['masters.suppliers.view', 'pharmacy.stock.create']), [{ id: 'sup-1', name: 'Shree Medical Distributors', gstin: '27AAACS1234F1Z5', drugLicenseNo: 'MH-1', phone: null, address: 'Pune', active: true }]))),
  // Main Drug Store (13-Dec).
  http.get(url('/pharmacy/manufacturers'), ({ request }) =>
    respond(() => (auth(request, ['masters.manufacturers.view', 'masters.drugs.view', 'pharmacy.stock.view']), [{ id: 'mfr-1', name: 'Cipla Ltd', address: null, city: 'Mumbai', country: 'India', phone: null, active: true }])),
  ),
  http.get(url('/pharmacy/purchase-requests'), ({ request }) => respond(() => (auth(request, ['pharmacy.purchaseRequests.view', 'pharmacy.purchaseApproval.view', 'pharmacy.purchaseOrders.create', 'pharmacy.stock.create']), []))),
  http.get(url('/pharmacy/purchase-orders'), ({ request }) => respond(() => (auth(request, ['pharmacy.purchaseOrders.view', 'pharmacy.stock.create', 'pharmacy.stock.edit']), []))),
  http.get(url('/pharmacy/reports'), ({ request }) =>
    respond(() => (auth(request, 'pharmacy.reports.view'), [{ key: 'currentStock', title: 'Current stock', description: 'Every item in the store.', needs: ['store'] }])),
  ),
  http.get(url('/pharmacy/reports/:key'), ({ request }) =>
    respond(() => {
      auth(request, 'pharmacy.reports.view')
      return {
        key: 'currentStock',
        title: 'Current stock',
        query: { from: '2026-12-10', to: '2026-12-10' },
        tiles: [{ label: 'Items in stock', value: 2, format: 'int' }],
        columns: [
          { key: 'item', label: 'Item', format: 'text' },
          { key: 'qty', label: 'Qty', format: 'int' },
        ],
        rows: [
          { item: 'Crocin 500 mg', qty: 460 },
          { item: 'Pan 40 mg', qty: 25 },
        ],
        generatedAt: new Date().toISOString(),
        clinicName: 'Sunrise',
      }
    }),
  ),
  // Anything else under /pharmacy answers an empty list, so screens render.
  http.get(url('/pharmacy/*'), () => HttpResponse.json([])),
]
