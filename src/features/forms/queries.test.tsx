import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { obstetricSchema, templateFixture } from '@/test/fixtures/forms'
import { formRequests, resetForms, seedPatientHistory, seedTemplate, seedVisitForms } from '@/test/msw/handlers/forms'
import type { FormHistoryItem, VisitForms } from '@/types/forms'
import { useCreateFormResponse, usePatientFormHistory, useVisitForms, useVoidFormResponse } from './queries'

const VISIT = 'visit-1'
const PATIENT = 'patient-1'
const OBS = templateFixture({ id: 'tpl-obs', code: 'hx_obstetric', name: 'Obstetric history', category: 'history', scope: 'patient', schema: obstetricSchema })
const PAST = templateFixture({ id: 'tpl-past', code: 'hx_past', name: 'Past history', category: 'history', scope: 'patient', schema: obstetricSchema })

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
}

const visitForms: VisitForms = { responses: [], available: [OBS, PAST].map(({ schema: _s, body: _b, status: _st, ...s }) => s) }

beforeEach(() => {
  resetForms()
  seedTemplate(OBS)
  seedTemplate(PAST)
  seedVisitForms(VISIT, PATIENT, visitForms)
})

describe('forms query hooks', () => {
  it('lists the forms already open for a visit and the ones still available', async () => {
    const qc = client()
    const { result } = renderHook(() => useVisitForms(VISIT), { wrapper: wrapper(qc) })
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data?.available.map((t) => t.code)).toEqual(['hx_obstetric', 'hx_past'])
    expect(result.current.data?.responses).toEqual([])
  })

  it('opening a form creates a draft on the server and the visit list shows it', async () => {
    const qc = client()
    const { result } = renderHook(
      () => ({ list: useVisitForms(VISIT), create: useCreateFormResponse(VISIT) }),
      { wrapper: wrapper(qc) },
    )
    await waitFor(() => expect(result.current.list.data).toBeDefined())
    await act(async () => {
      await result.current.create.mutateAsync('tpl-past')
    })
    await waitFor(() => expect(result.current.list.data?.responses).toHaveLength(1))
    expect(result.current.list.data?.responses[0]).toMatchObject({ templateCode: 'hx_past', status: 'draft' })
    expect(formRequests().created).toEqual([{ visitId: VISIT, templateId: 'tpl-past' }])
  })

  it('voiding sends the reason to the server and marks the response void', async () => {
    const qc = client()
    const { result } = renderHook(() => ({ list: useVisitForms(VISIT), create: useCreateFormResponse(VISIT), voidForm: useVoidFormResponse(VISIT) }), {
      wrapper: wrapper(qc),
    })
    await waitFor(() => expect(result.current.list.data).toBeDefined())
    let id = ''
    await act(async () => {
      const detail = await result.current.create.mutateAsync('tpl-past')
      id = detail.response.id
    })
    await act(async () => {
      await result.current.voidForm.mutateAsync({ id, reason: 'Entered on wrong patient' })
    })
    expect(formRequests().voids).toEqual([{ id, reason: 'Entered on wrong patient' }])
    await waitFor(() => expect(result.current.list.data?.responses[0]?.status).toBe('void'))
  })

  it('patient history can be filtered to one form code', async () => {
    seedPatientHistory(PATIENT, [
      { id: 'h1', templateCode: 'hx_past', visitId: VISIT, docNumber: null, finalizedAt: '2026-11-01T10:00:00Z', confidential: false, data: { notes: 'Asthma' } },
      { id: 'h2', templateCode: 'hx_obstetric', visitId: VISIT, docNumber: null, finalizedAt: '2026-11-01T10:00:00Z', confidential: false, data: null },
    ] satisfies FormHistoryItem[])
    const qc = client()
    const { result } = renderHook(() => usePatientFormHistory(PATIENT, 'hx_past'), { wrapper: wrapper(qc) })
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data?.map((i) => i.id)).toEqual(['h1'])
  })
})

