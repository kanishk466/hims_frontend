/** HTTP-shaped twin of src/api/patients.ts's old mock logic (Stage 6c-i). */
import { http, type HttpHandler } from 'msw'
import { todayIST } from '@/lib/dates'
import { nextUhid } from '@/mock/numbers'
import type { Patient, PatientBrief, PatientInput, VisitRow } from '@/types/opd'
import { patientInputSchema } from '@/types/opd'
import { ApiError } from '@/api/client'
import { findInClinic, nowIso, requireClinic, requirePermission, validate, writeAudit, type RequestContext } from '@/api/_server'
import { brief, toRow } from './opdCommon.js'
import { authenticateFromRequest, respond, url } from './common.js'
import { verifySupervisorCredentials } from './supervisorCredentials.js'
import type { PatientDocument } from '@/types/opd'

/** App modifications (11-Dec): uploaded documents, kept in memory for the tests. */
const documents: (PatientDocument & { clinicId: string; blob: Blob })[] = []

const SEARCH_PERMS = ['opd.registration.view', 'opd.checkin.view', 'opd.appointments.view', 'opd.billing.view', 'opd.queue.view', 'opd.vitals.view'] as const

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

function possibleDuplicates(ctx: RequestContext, data: PatientInput, selfId?: string): PatientBrief[] {
  const clinicId = requireClinic(ctx)
  const first = norm(data.name.split(/\s+/)[0] ?? '')
  const year = Number(data.dob.slice(0, 4))
  return ctx.db.patients
    .filter(
      (p) =>
        p.clinicId === clinicId &&
        p.id !== selfId &&
        p.mobile === data.mobile &&
        (norm(p.name) === norm(data.name) || norm(p.name.split(/\s+/)[0] ?? '') === first) &&
        Math.abs(Number(p.dob.slice(0, 4)) - year) <= 1,
    )
    .map((p) => brief(ctx.db, p))
}

const clean = (d: PatientInput) => {
  const { confirmNotDuplicate: _c, supervisorOverride: _s, familyOf: _f, ...rest } = d
  return { ...rest, name: rest.name.replace(/\s+/g, ' ').trim(), panelId: rest.panelId || null }
}

export const patientsHandlers: HttpHandler[] = [
  http.get(url('/opd/patients/registered'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.registration.view')
      const clinicId = requireClinic(ctx)
      const q = new URL(request.url).searchParams
      const has = (k: string) => (q.get(k) ?? '').trim()
      let rows = ctx.db.patients.filter((p) => p.clinicId === clinicId && !p.mergedIntoId)
      if (has('uhid')) rows = rows.filter((p) => p.uhid.toLowerCase().includes(has('uhid').toLowerCase()))
      if (has('name')) rows = rows.filter((p) => p.name.toLowerCase().includes(has('name').toLowerCase()))
      if (has('mobile')) rows = rows.filter((p) => p.mobile.includes(has('mobile')))
      if (has('from')) rows = rows.filter((p) => p.createdAt.slice(0, 10) >= has('from'))
      if (has('to')) rows = rows.filter((p) => p.createdAt.slice(0, 10) <= has('to'))
      if (has('visitFrom') || has('visitTo'))
        rows = rows.filter((p) =>
          ctx.db.visits.some((v) => v.patientId === p.id && v.status !== 'cancelled' && (!has('visitFrom') || v.date >= has('visitFrom')) && (!has('visitTo') || v.date <= has('visitTo'))),
        )
      rows = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      const page = Number(q.get('page') ?? '1')
      const size = Number(q.get('pageSize') ?? '25')
      return { rows: rows.slice((page - 1) * size, page * size).map((p) => brief(ctx.db, p)), total: rows.length }
    }),
  ),

  http.get(url('/opd/patients/:id/documents'), ({ request, params }) =>
    respond(() => {
      authenticateFromRequest(request)
      return documents.filter((d) => d.patientId === params.id && d.active).map(({ blob: _b, clinicId: _c, ...d }) => d)
    }),
  ),

  http.post(url('/opd/patients/:id/documents'), async ({ request, params }) => {
    const form = await request.formData()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, ['opd.registration.create', 'opd.registration.edit'])
      const p = findInClinic(ctx.db.patients, ctx, params.id as string, 'Patient')
      const file = form.get('file') as File | null
      if (!file) throw new ApiError(400, 'invalid', 'Choose a file to upload.')
      const kind = String(form.get('kind')) as PatientDocument['kind']
      const doc = {
        id: crypto.randomUUID(),
        clinicId: p.clinicId,
        patientId: p.id,
        kind,
        name: String(form.get('name') ?? file.name ?? kind),
        mimeType: file.type || 'image/jpeg',
        sizeBytes: file.size,
        active: true,
        uploadedById: ctx.user.id,
        uploadedByName: ctx.user.name,
        uploadedAt: nowIso(),
        blob: file,
      }
      if (kind === 'photo') {
        for (const d of documents) if (d.patientId === p.id && d.kind === 'photo') d.active = false
        p.photoDocId = doc.id
      }
      documents.push(doc)
      const { blob: _b, clinicId: _c, ...row } = doc
      return row
    }, 201)
  }),

  http.get(url('/opd/patients/:id/documents/:docId/file'), ({ request, params }) => {
    authenticateFromRequest(request)
    const d = documents.find((x) => x.id === params.docId && x.patientId === params.id)
    return d ? new Response(d.blob, { headers: { 'content-type': d.mimeType } }) : new Response(JSON.stringify({ code: 'not_found', message: 'Document not found.' }), { status: 404 })
  }),

  http.delete(url('/opd/patients/:id/documents/:docId'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.registration.edit')
      const d = documents.find((x) => x.id === params.docId && x.patientId === params.id && x.active)
      if (!d) throw new ApiError(404, 'not_found', 'Document not found.')
      d.active = false
      const p = ctx.db.patients.find((x) => x.id === params.id)
      if (p?.photoDocId === d.id) p.photoDocId = null
      return { ok: true }
    }),
  ),

  http.post(url('/opd/patients/:id/biometric'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      const p = findInClinic(ctx.db.patients, ctx, params.id as string, 'Patient')
      p.biometricCapturedAt = nowIso()
      p.biometricRef = `SIMULATED-${p.uhid}`
      return p
    }, 201),
  ),

  http.get(url('/opd/patients'), ({ request }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, [...SEARCH_PERMS])
      const clinicId = requireClinic(ctx)
      const u = new URL(request.url)
      const q = (u.searchParams.get('q') ?? '').trim()
      const limit = Number(u.searchParams.get('limit') ?? '20')
      const mine = ctx.db.patients.filter((p) => p.clinicId === clinicId && !p.mergedIntoId)
      let rows: Patient[]
      if (!q) rows = mine
      else {
        const digits = q.replace(/\D/g, '')
        const n = norm(q)
        rows = mine.filter(
          (p) =>
            norm(p.uhid).includes(n) ||
            (digits.length >= 4 && (p.mobile.includes(digits) || p.altMobile?.includes(digits) || p.abhaNumber?.replace(/\D/g, '').includes(digits))) ||
            p.name.toLowerCase().includes(q.toLowerCase()),
        )
      }
      // Client change (09-Dec): `all=true` with no query lists every registered patient, newest first.
      if (!q && u.searchParams.get('all') === 'true') {
        return [...rows]
          .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
          .slice(0, limit)
          .map((p) => brief(ctx.db, p))
      }
      return rows
        .map((p) => brief(ctx.db, p))
        .sort((a, b) => (b.lastVisitDate ?? '').localeCompare(a.lastVisitDate ?? '') || a.name.localeCompare(b.name))
        .slice(0, limit)
    }),
  ),

  http.get(url('/opd/patients/:id'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, [...SEARCH_PERMS, 'opd.workbench.view'])
      const p = findInClinic(ctx.db.patients, ctx, params.id as string, 'Patient')
      const visits: VisitRow[] = ctx.db.visits
        .filter((v) => v.patientId === p.id)
        .sort((a, b) => b.checkedInAt.localeCompare(a.checkedInAt))
        .map((v) => toRow(ctx.db, v))
      return {
        ...p,
        visits,
        panelName: p.panelId ? (ctx.db.panels.find((x) => x.id === p.panelId)?.name ?? null) : null,
        documents: documents.filter((d) => d.patientId === p.id && d.active).map(({ blob: _b, clinicId: _c, ...d }) => d),
        family: p.familyId ? ctx.db.patients.filter((x) => x.familyId === p.familyId && x.id !== p.id).map((x) => brief(ctx.db, x)) : [],
      }
    }),
  ),

  http.post(url('/opd/patients'), async ({ request }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.registration.create')
      const data = validate(patientInputSchema, raw)
      const dups = possibleDuplicates(ctx, data)
      // App modifications (11-Dec): duplicates are blocked; approve permission or a supervisor's PIN allows one.
      if (dups.length) {
        if (data.supervisorOverride) verifySupervisorCredentials(ctx, data.supervisorOverride, 'opd.registration.approve')
        else if (!(data.confirmNotDuplicate && ctx.permissions.has('opd.registration.approve')))
          throw new ApiError(409, 'possible_duplicate', `${dups.length} patient${dups.length > 1 ? 's' : ''} with the same details already registered.`, undefined, dups)
      }
      const clinicId = requireClinic(ctx)
      const at = nowIso()
      const head = data.familyOf ? ctx.db.patients.find((x) => x.id === data.familyOf) : undefined
      const familyId = head ? (head.familyId ?? head.id) : null
      if (head && !head.familyId) head.familyId = familyId
      const patient: Patient = { ...clean(data), familyId, id: crypto.randomUUID(), clinicId, uhid: nextUhid(ctx.db, clinicId, todayIST()), createdAt: at, updatedAt: at }
      ctx.db.patients.push(patient)
      writeAudit(ctx, { action: 'create', entity: 'patient', entityId: patient.id, summary: `Registered patient ${patient.uhid}${dups.length ? ' (confirmed not a duplicate)' : ''}` })
      return patient
    }, 201)
  }),

  http.patch(url('/opd/patients/:id'), async ({ request, params }) => {
    const raw = await request.json()
    return respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.registration.edit')
      const data = validate(patientInputSchema, raw)
      const p = findInClinic(ctx.db.patients, ctx, params.id as string, 'Patient')
      const before = { ...p }
      if (data.abhaNumber !== p.abhaNumber) delete p.abhaVerifiedAt
      Object.assign(p, clean(data), { updatedAt: nowIso() })
      const changed = Object.keys(clean(data)).filter((k) => JSON.stringify((before as unknown as Record<string, unknown>)[k]) !== JSON.stringify((p as unknown as Record<string, unknown>)[k]))
      writeAudit(ctx, { action: 'edit', entity: 'patient', entityId: p.id, summary: `Edited patient ${p.uhid}: ${changed.join(', ') || 'no changes'}`, before, after: p })
      return p
    })
  }),

  http.post(url('/opd/patients/:id/verify-abha'), ({ request, params }) =>
    respond(() => {
      const ctx = authenticateFromRequest(request)
      requirePermission(ctx, 'opd.registration.edit')
      const clinicId = requireClinic(ctx)
      const clinic = ctx.db.clinics.find((c) => c.id === clinicId)!
      if (!clinic.integrations.abdmEnabled) throw new ApiError(409, 'disabled', 'Turn on ABDM / ABHA in Clinic setup → Integrations first.')
      const p = findInClinic(ctx.db.patients, ctx, params.id as string, 'Patient')
      if (!p.abhaNumber) throw new ApiError(400, 'invalid', 'Add an ABHA number first.', { abhaNumber: 'Add an ABHA number' })
      p.abhaVerifiedAt = nowIso()
      writeAudit(ctx, { action: 'edit', entity: 'patient', entityId: p.id, summary: `Verified ABHA ${p.abhaNumber} for patient ${p.uhid} (simulated)` })
      return p
    }),
  ),
]
