import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, beforeEach } from 'vitest'
import { detailFixture, obstetricSchema, templateFixture } from '@/test/fixtures/forms'
import { failNextFinalize, failNextPutWithStale, formPuts, resetForms, seedForm } from '@/test/msw/handlers/forms'
import { useFormResponse } from './useFormResponse'

const TEMPLATE = templateFixture({ id: 'tpl-obs', code: 'obstetric', name: 'Obstetric history', schema: obstetricSchema })

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

function newClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
}

const DEBOUNCE = 20

beforeEach(() => resetForms())

describe('useFormResponse autosave', () => {
  it('saves a change after the pause, with the updatedAt the client last saw', async () => {
    seedForm(detailFixture(TEMPLATE, { id: 'resp-1', data: { pregnant: 'no' } }))
    const { result } = renderHook(() => useFormResponse('resp-1', { debounceMs: DEBOUNCE }), { wrapper: wrapper(newClient()) })
    await waitFor(() => expect(result.current.response).toBeDefined())

    act(() => result.current.setPatch({ pregnant: 'yes' }))
    expect(result.current.status).toBe('pending')

    await waitFor(() => expect(result.current.status).toBe('saved'))
    expect(formPuts()).toHaveLength(1)
    expect(formPuts()[0]!.body.data).toEqual({ pregnant: 'yes' })
    expect(formPuts()[0]!.body.expectedUpdatedAt).toBe('2026-12-02T10:00:00.000Z')
  })

  it('sends one save for several quick changes', async () => {
    seedForm(detailFixture(TEMPLATE, { id: 'resp-2' }))
    const { result } = renderHook(() => useFormResponse('resp-2', { debounceMs: DEBOUNCE }), { wrapper: wrapper(newClient()) })
    await waitFor(() => expect(result.current.response).toBeDefined())

    act(() => {
      result.current.setPatch({ pregnant: 'yes' })
      result.current.setPatch({ lmp: '2026-01-01' })
    })
    await waitFor(() => expect(result.current.status).toBe('saved'))
    expect(formPuts()).toHaveLength(1)
    expect(formPuts()[0]!.body.data).toEqual({ pregnant: 'yes', lmp: '2026-01-01' })
  })

  it('pauses on a stale save and reloads the server copy on request', async () => {
    seedForm(detailFixture(TEMPLATE, { id: 'resp-3', data: { pregnant: 'no' } }))
    const { result } = renderHook(() => useFormResponse('resp-3', { debounceMs: DEBOUNCE }), { wrapper: wrapper(newClient()) })
    await waitFor(() => expect(result.current.response).toBeDefined())

    failNextPutWithStale()
    act(() => result.current.setPatch({ pregnant: 'yes' }))
    await waitFor(() => expect(result.current.status).toBe('conflict'))

    await act(() => result.current.resolveConflict('reload'))
    expect(result.current.values).toEqual({ pregnant: 'no' })
    expect(result.current.status).toBe('saved')
  })

  it('exposes who saved the server copy and when, and clears it on reload', async () => {
    seedForm(detailFixture(TEMPLATE, { id: 'resp-5', data: { pregnant: 'no' } }))
    const { result } = renderHook(() => useFormResponse('resp-5', { debounceMs: DEBOUNCE }), { wrapper: wrapper(newClient()) })
    await waitFor(() => expect(result.current.response).toBeDefined())

    failNextPutWithStale()
    act(() => result.current.setPatch({ pregnant: 'yes' }))
    await waitFor(() => expect(result.current.status).toBe('conflict'))
    expect(result.current.conflict).toEqual({ updatedAt: expect.any(String), updatedByName: 'Dr. Asha Rao' })

    await act(() => result.current.resolveConflict('reload'))
    expect(result.current.conflict).toBeNull()
  })

  it('keeps the user’s values over a stale save when they choose to keep them', async () => {
    seedForm(detailFixture(TEMPLATE, { id: 'resp-4', data: { pregnant: 'no' } }))
    const { result } = renderHook(() => useFormResponse('resp-4', { debounceMs: DEBOUNCE }), { wrapper: wrapper(newClient()) })
    await waitFor(() => expect(result.current.response).toBeDefined())

    failNextPutWithStale()
    act(() => result.current.setPatch({ pregnant: 'yes' }))
    await waitFor(() => expect(result.current.status).toBe('conflict'))

    await act(() => result.current.resolveConflict('keep'))
    await waitFor(() => expect(result.current.status).toBe('saved'))
    expect(formPuts().at(-1)!.body.data).toEqual({ pregnant: 'yes' })
  })
})

describe('useFormResponse read-only forms', () => {
  it('is read-only once final and never autosaves', async () => {
    seedForm(detailFixture(TEMPLATE, { id: 'resp-5', status: 'final', finalizedAt: '2026-12-01T09:00:00.000Z', docNumber: 'REF/2026-27/000001' }))
    const { result } = renderHook(() => useFormResponse('resp-5', { debounceMs: DEBOUNCE }), { wrapper: wrapper(newClient()) })
    await waitFor(() => expect(result.current.response).toBeDefined())

    expect(result.current.readOnly).toBe(true)
    act(() => result.current.setPatch({ pregnant: 'yes' }))
    await new Promise((r) => setTimeout(r, DEBOUNCE * 3))
    expect(formPuts()).toHaveLength(0)
  })

  it('is read-only when the server hides the data (confidential, no permission)', async () => {
    seedForm(detailFixture(TEMPLATE, { id: 'resp-6', data: null, confidential: true }))
    const { result } = renderHook(() => useFormResponse('resp-6', { debounceMs: DEBOUNCE }), { wrapper: wrapper(newClient()) })
    await waitFor(() => expect(result.current.response).toBeDefined())
    expect(result.current.readOnly).toBe(true)
    expect(result.current.values).toEqual({})
  })
})

describe('useFormResponse finalize', () => {
  it('puts the server field errors on the form and still rejects, so the caller can stop', async () => {
    seedForm(detailFixture(TEMPLATE, { id: 'resp-f1', data: { pregnant: 'no' } }))
    failNextFinalize({ bpSystolic: 'Enter the systolic BP' })
    const { result } = renderHook(() => useFormResponse('resp-f1', { debounceMs: DEBOUNCE }), { wrapper: wrapper(newClient()) })
    await waitFor(() => expect(result.current.response).toBeDefined())

    await act(async () => {
      await expect(result.current.finalize()).rejects.toThrow()
    })

    expect(result.current.fieldErrors).toEqual({ bpSystolic: 'Enter the systolic BP' })
    expect(result.current.status).toBe('error')
    expect(result.current.response?.status).toBe('draft')
  })

  it('clears the field errors once finalize goes through', async () => {
    seedForm(detailFixture(TEMPLATE, { id: 'resp-f2', data: { pregnant: 'no' } }))
    failNextFinalize({ bpSystolic: 'Enter the systolic BP' })
    const { result } = renderHook(() => useFormResponse('resp-f2', { debounceMs: DEBOUNCE }), { wrapper: wrapper(newClient()) })
    await waitFor(() => expect(result.current.response).toBeDefined())
    await act(async () => {
      await expect(result.current.finalize()).rejects.toThrow()
    })
    await act(async () => {
      await result.current.finalize()
    })
    expect(result.current.fieldErrors).toEqual({})
  })
})
