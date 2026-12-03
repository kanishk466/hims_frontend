/**
 * One open form: loads it, keeps the values on screen, and autosaves them (spec §7.1).
 *
 * - Changes are saved after a short pause (debounced). Only one save runs at a time; a change
 *   made while a save is in flight is sent next.
 * - Every save sends the `updatedAt` the client last saw. A 409 "stale" means someone else saved
 *   first: autosave pauses and the user chooses to keep their changes or reload the server copy.
 * - A 409 "locked" means the form was finalized elsewhere: the form turns read-only.
 * - Business rules (visibility, validation, numbering, carry-forward) stay on the server. This
 *   hook only moves values and reports the outcome.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { finalizeResponse, getResponse, saveResponse } from '@/api/forms'
import { isApiError, type FieldErrors } from '@/api/client'
import type { FormDetail, FormResponse } from '@/types/forms'

/** Pause after the last change before a save is sent. */
export const AUTOSAVE_DEBOUNCE_MS = 800

/** What the 409 "stale" response says about the server copy: when it was saved and by whom. */
export interface FormConflict {
  updatedAt: string
  updatedByName: string | null
}

function conflictFrom(details: unknown): FormConflict {
  const d = (details ?? {}) as { updatedAt?: unknown; updatedByName?: unknown }
  return {
    updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : new Date().toISOString(),
    updatedByName: typeof d.updatedByName === 'string' ? d.updatedByName : null,
  }
}

export type FormSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'conflict'

export const formQueryKey = (id: string) => ['forms', 'response', id] as const

export interface UseFormResponseOptions {
  /** Override for tests. Defaults to AUTOSAVE_DEBOUNCE_MS. */
  debounceMs?: number
}

export function useFormResponse(id: string | undefined, options: UseFormResponseOptions = {}) {
  const debounceMs = options.debounceMs ?? AUTOSAVE_DEBOUNCE_MS
  const qc = useQueryClient()
  const key = formQueryKey(id ?? '')
  // Refetch on focus is off: a silent refetch would move updatedAt under unsaved local edits.
  const query = useQuery({ queryKey: key, queryFn: () => getResponse(id!), enabled: !!id, refetchOnWindowFocus: false })
  const detail: FormDetail | undefined = query.data

  const [values, setValues] = useState<Record<string, unknown>>({})
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const [status, setStatus] = useState<FormSaveStatus>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [locked, setLocked] = useState(false)
  const [conflict, setConflict] = useState<FormConflict | null>(null)

  const valuesRef = useRef<Record<string, unknown>>({})
  const pendingRef = useRef(false)
  const conflictRef = useRef(false)
  const lockedRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const inflightRef = useRef<Promise<boolean> | null>(null)

  // Take the server values once per response (keyed on id, so a save's cache update never resets typing).
  if (detail && detail.response.id !== loadedId) {
    setLoadedId(detail.response.id)
    setValues(detail.response.data ?? {})
    setStatus('idle')
    setErrorMessage(null)
    setFieldErrors({})
    setLocked(false)
  }
  useEffect(() => {
    valuesRef.current = values
  })

  // Leaving a form (or switching to another): send anything still waiting, then forget the timer.
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
      timerRef.current = null
      const cached = id ? qc.getQueryData<FormDetail>(formQueryKey(id)) : undefined
      if (id && pendingRef.current && !conflictRef.current && !lockedRef.current && cached) {
        // Fire and forget: the component is gone, so there is no UI to report to.
        void saveResponse(id, { data: valuesRef.current, expectedUpdatedAt: cached.response.updatedAt }).catch(() => {})
      }
      pendingRef.current = false
      conflictRef.current = false
      lockedRef.current = false
      inflightRef.current = null
    }
  }, [id, qc])

  /** One PUT with the current values. Resolves true when saved; false when it failed or a conflict blocks autosave. */
  const putOnce = async (formId: string): Promise<boolean> => {
    const cached = qc.getQueryData<FormDetail>(formQueryKey(formId))
    if (!cached) return false
    pendingRef.current = false
    setStatus('saving')
    try {
      const saved = await saveResponse(formId, { data: valuesRef.current, expectedUpdatedAt: cached.response.updatedAt })
      qc.setQueryData<FormDetail>(formQueryKey(formId), (old) => (old ? { ...old, response: { ...old.response, updatedAt: saved.updatedAt } } : old))
      setFieldErrors({})
      setErrorMessage(null)
      setStatus(pendingRef.current ? 'pending' : 'saved')
      return true
    } catch (e) {
      pendingRef.current = true
      if (isApiError(e) && e.code === 'stale') {
        conflictRef.current = true
        setConflict(conflictFrom(e.details))
        setStatus('conflict')
        setErrorMessage(e.message)
        return false
      }
      if (isApiError(e) && e.code === 'locked') {
        lockedRef.current = true
        setLocked(true)
        setStatus('error')
        setErrorMessage(e.message)
        void qc.invalidateQueries({ queryKey: formQueryKey(formId) })
        return false
      }
      setFieldErrors(isApiError(e) ? (e.fieldErrors ?? {}) : {})
      setErrorMessage(isApiError(e) ? e.message : 'Could not save. Try again.')
      setStatus('error')
      return false
    }
  }

  /** Sends pending changes, one request at a time, until nothing is pending or a save fails. */
  const runSave = async (): Promise<void> => {
    if (!id) return
    while (inflightRef.current) await inflightRef.current
    while (pendingRef.current && !conflictRef.current && !lockedRef.current) {
      const p = putOnce(id)
      inflightRef.current = p
      let ok: boolean
      try {
        ok = await p
      } finally {
        inflightRef.current = null
      }
      if (!ok) return
    }
  }

  /** Applies a partial change ({ key: value }) and schedules an autosave. Hidden fields may be sent; the server strips them. */
  const setPatch = (patch: Record<string, unknown>) => {
    if (!detail || detail.response.status !== 'draft' || detail.response.data === null || lockedRef.current) return
    const next = { ...valuesRef.current, ...patch }
    valuesRef.current = next
    setValues(next)
    pendingRef.current = true
    setStatus((prev) => (prev === 'conflict' ? prev : 'pending'))
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void runSave()
    }, debounceMs)
  }

  /** Save now (used before finalize). Resolves when nothing is pending. */
  const saveNow = async (): Promise<void> => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = null
    await runSave()
  }

  /**
   * Resolves a conflict. 'keep' sends the user's values over the other save (the user chose
   * this). 'reload' replaces the values on screen with the server copy.
   */
  const resolveConflict = async (choice: 'keep' | 'reload'): Promise<void> => {
    if (!id) return
    const latest = await getResponse(id)
    qc.setQueryData<FormDetail>(formQueryKey(id), latest)
    conflictRef.current = false
    setConflict(null)
    setFieldErrors({})
    if (choice === 'reload') {
      const fresh = latest.response.data ?? {}
      valuesRef.current = fresh
      setValues(fresh)
      pendingRef.current = false
      setErrorMessage(null)
      setStatus('saved')
      return
    }
    pendingRef.current = true
    setErrorMessage(null)
    await runSave()
  }

  /** Saves the last changes, then finalizes the form on the server. Throws if the save did not go through. */
  const finalize = async (): Promise<FormResponse> => {
    if (!id) throw new Error('No form is open.')
    await saveNow()
    if (conflictRef.current || pendingRef.current || lockedRef.current) {
      throw new Error(errorMessage ?? 'Save the form before finalizing.')
    }
    setFieldErrors({})
    let final: FormResponse
    try {
      final = await finalizeResponse(id)
    } catch (e) {
      // The server names the fields that block finalize. They go on the form, and the caller still hears about it.
      if (isApiError(e)) {
        setFieldErrors(e.fieldErrors ?? {})
        setErrorMessage(e.message)
        setStatus('error')
      }
      throw e
    }
    void qc.invalidateQueries({ queryKey: formQueryKey(id) })
    return final
  }

  const readOnly = !detail || detail.response.status !== 'draft' || detail.response.data === null || locked

  return {
    response: detail?.response,
    template: detail?.template,
    carriedFrom: detail?.carriedFrom ?? null,
    values,
    setPatch,
    saveNow,
    finalize,
    resolveConflict,
    conflict,
    status,
    errorMessage,
    fieldErrors,
    readOnly,
    isLoading: query.isLoading,
    error: query.error,
  }
}
