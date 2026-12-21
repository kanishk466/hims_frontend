import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/api/ivf'

/** IVF (21-Dec): any change refreshes every IVF list and the bills. */
function useIvfMutation<TVars, TResult>(fn: (v: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ivf'] })
      void qc.invalidateQueries({ queryKey: ['billing'] })
    },
  })
}

export const useIvfDoctors = () => useQuery({ queryKey: ['ivf', 'doctors'], queryFn: api.ivfDoctors, staleTime: 300_000 })
export const useIvfPackages = (activeOnly = false) => useQuery({ queryKey: ['ivf', 'packages', activeOnly], queryFn: () => api.ivfPackages(activeOnly) })
export const useSaveIvfPackage = () =>
  useIvfMutation(({ id, body }: { id?: string; body: Parameters<typeof api.createIvfPackage>[0] }) => (id ? api.updateIvfPackage(id, body) : api.createIvfPackage(body)))

export const useCouples = (q: Parameters<typeof api.couples>[0]) => useQuery({ queryKey: ['ivf', 'couples', q], queryFn: () => api.couples(q), placeholderData: keepPreviousData })
export const useCouple = (id: string | undefined) => useQuery({ queryKey: ['ivf', 'couple', id], queryFn: () => api.couple(id!), enabled: !!id })
export const useSaveCouple = () => useIvfMutation(({ id, body }: { id?: string; body: Parameters<typeof api.createCouple>[0] }) => (id ? api.updateCouple(id, body) : api.createCouple(body)))
export const useEnrol = () => useIvfMutation(({ id, body }: { id: string; body: Parameters<typeof api.enrol>[1] }) => api.enrol(id, body))
export const useConsentPrint = (coupleId: string | undefined, key: string | undefined, cycleId?: string | null) =>
  useQuery({ queryKey: ['ivf', 'consent', coupleId, key, cycleId], queryFn: () => api.consentPrint(coupleId!, key!, cycleId), enabled: !!coupleId && !!key })
export const useUploadConsent = () =>
  useIvfMutation(({ coupleId, key, file, signedOn, cycleId }: { coupleId: string; key: string; file: Blob; signedOn: string; cycleId?: string }) =>
    api.uploadConsent(coupleId, key, file, signedOn, cycleId),
  )

export const useCycles = (q: Parameters<typeof api.cycles>[0]) => useQuery({ queryKey: ['ivf', 'cycles', q], queryFn: () => api.cycles(q), placeholderData: keepPreviousData })
export const useCycle = (id: string | undefined) => useQuery({ queryKey: ['ivf', 'cycle', id], queryFn: () => api.cycle(id!), enabled: !!id })
export const useCreateCycle = () => useIvfMutation(({ coupleId, body }: { coupleId: string; body: Parameters<typeof api.createCycle>[1] }) => api.createCycle(coupleId, body))
/** One mutation for every lab / cycle step: `step` names the call. */
export const useCycleStep = () =>
  useIvfMutation(({ id, step, body }: { id: string; step: 'stimulation' | 'opu' | 'sperm' | 'fertilization' | 'embryos' | 'transfer' | 'freeze' | 'thaw' | 'outcome' | 'cancel'; body: unknown }) => {
    const call = {
      stimulation: api.saveStimulation,
      opu: api.saveOpu,
      sperm: api.saveSperm,
      fertilization: api.saveFertilization,
      embryos: api.saveEmbryos,
      transfer: api.saveTransfer,
      freeze: api.freeze,
      thaw: api.thaw,
      outcome: api.saveOutcome,
      cancel: api.cancelCycle,
    }[step] as (id: string, b: unknown) => ReturnType<typeof api.cycle>
    return call(id, body)
  })

export const useStraws = (q: Parameters<typeof api.straws>[0]) => useQuery({ queryKey: ['ivf', 'straws', q], queryFn: () => api.straws(q), placeholderData: keepPreviousData })
export const useDiscardStraw = () => useIvfMutation(({ id, body }: { id: string; body: Parameters<typeof api.discardStraw>[1] }) => api.discardStraw(id, body))

export const useIvfReports = () => useQuery({ queryKey: ['ivf', 'reports'], queryFn: api.ivfReports, staleTime: 300_000 })
export const useIvfReport = (key: string | null, q: { from: string; to: string }, enabled = true) =>
  useQuery({ queryKey: ['ivf', 'report', key, q], queryFn: () => api.runIvfReport(key!, q), enabled: !!key && enabled, retry: false })
