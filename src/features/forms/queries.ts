/**
 * TanStack Query hooks for the clinical forms. Every hook goes through src/api/forms.ts, which
 * calls the real backend. Mutations invalidate the visit list, the response itself and, for
 * patient-scope forms, the patient's history, so each screen shows what the server now holds.
 */
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createResponse,
  finalizeResponse,
  getFormPrintView,
  getTemplate,
  listPatientFormHistory,
  listTemplates,
  listVisitForms,
  recordConsentOutcome,
  voidFormResponse,
  type TemplateFilter,
} from '@/api/forms'
import type { OutcomeInput } from '@/types/forms'
import { formQueryKey } from './useFormResponse'

export const formKeys = {
  templates: (filter: TemplateFilter = {}) => ['forms', 'templates', filter] as const,
  template: (id: string) => ['forms', 'template', id] as const,
  visit: (visitId: string) => ['forms', 'visit', visitId] as const,
  history: (patientId: string, code?: string) => ['forms', 'history', patientId, code ?? ''] as const,
  print: (id: string) => ['forms', 'print', id] as const,
}

export function useFormTemplates(filter: TemplateFilter = {}) {
  return useQuery({ queryKey: formKeys.templates(filter), queryFn: () => listTemplates(filter), placeholderData: keepPreviousData })
}

export function useFormTemplate(id: string | undefined) {
  return useQuery({ queryKey: formKeys.template(id ?? ''), queryFn: () => getTemplate(id as string), enabled: Boolean(id) })
}

/**
 * Forms already opened for the visit, and the templates that can still be opened. `fresh` skips the cached copy
 * (staleTime 0), for the print page, which must see forms finalized a moment ago.
 */
export function useVisitForms(visitId: string | undefined, options: { fresh?: boolean } = {}) {
  return useQuery({
    queryKey: formKeys.visit(visitId ?? ''),
    queryFn: () => listVisitForms(visitId as string),
    enabled: Boolean(visitId),
    ...(options.fresh ? { staleTime: 0 } : {}),
  })
}

/** Opens a draft for the visit. Returns the new response's id. */
export function useCreateFormResponse(visitId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (templateId: string) => createResponse(visitId, templateId),
    onSuccess: (detail) => {
      qc.setQueryData(formQueryKey(detail.response.id), detail)
      return qc.invalidateQueries({ queryKey: formKeys.visit(visitId) })
    },
  })
}

/** Finalizes a draft that the server already holds. The "No change" button on a carry-forward uses this. */
export function useFinalizeFormResponse(visitId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => finalizeResponse(id),
    onSuccess: (response) => {
      qc.invalidateQueries({ queryKey: formQueryKey(response.id) })
      qc.invalidateQueries({ queryKey: formKeys.print(response.id) })
      if (visitId) qc.invalidateQueries({ queryKey: formKeys.visit(visitId) })
      qc.invalidateQueries({ queryKey: ['forms', 'history'] })
    },
  })
}

export function useVoidFormResponse(visitId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => voidFormResponse(id, reason),
    onSuccess: (response) => {
      qc.invalidateQueries({ queryKey: formQueryKey(response.id) })
      qc.invalidateQueries({ queryKey: formKeys.print(response.id) })
      if (visitId) qc.invalidateQueries({ queryKey: formKeys.visit(visitId) })
      qc.invalidateQueries({ queryKey: ['forms', 'history'] })
    },
  })
}

export function useRecordConsentOutcome(visitId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: OutcomeInput }) => recordConsentOutcome(id, input),
    onSuccess: (response) => {
      qc.invalidateQueries({ queryKey: formQueryKey(response.id) })
      qc.invalidateQueries({ queryKey: formKeys.print(response.id) })
      if (visitId) qc.invalidateQueries({ queryKey: formKeys.visit(visitId) })
    },
  })
}

/** The print view for one final response. Only fetched when `enabled` is true, for example when the drawer shows a doc number. */
export function useFormPrintView(id: string | undefined, enabled = true) {
  return useQuery({ queryKey: formKeys.print(id ?? ''), queryFn: () => getFormPrintView(id as string), enabled: Boolean(id) && enabled })
}

/** Final, patient-scope history (newest first). Optionally filtered to one template code. */
export function usePatientFormHistory(patientId: string | undefined, code?: string) {
  return useQuery({
    queryKey: formKeys.history(patientId ?? '', code),
    queryFn: () => listPatientFormHistory(patientId as string, code),
    enabled: Boolean(patientId),
  })
}

/** Print views for several final responses at once (the visit print appends them). `fresh` skips the cached copies. */
export function useFormPrintViews(ids: string[], enabled: boolean, options: { fresh?: boolean } = {}) {
  return useQueries({
    queries: ids.map((id) => ({ queryKey: formKeys.print(id), queryFn: () => getFormPrintView(id), enabled, ...(options.fresh ? { staleTime: 0 } : {}) })),
  })
}
