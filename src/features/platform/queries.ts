import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createClinic, listClinicUsers, listClinics, listRenewals, listSuperAdmins, platformResetMfa, platformResetPasswordLink, renewClinic, resendAdminInvite, updateClinic } from '@/api/platform'
import type { UpdateClinicInput } from '@/types/clinic'
import type { RenewInput } from '@/types/plans'

export const useClinics = () => useQuery({ queryKey: ['clinics'], queryFn: listClinics })

function useRefresh() {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: ['clinics'] })
    qc.invalidateQueries({ queryKey: ['demoUsers'] })
  }
}

export function useCreateClinic() {
  return useMutation({ mutationFn: createClinic, onSuccess: useRefresh() })
}

export function useUpdateClinic() {
  return useMutation({ mutationFn: ({ id, input }: { id: string; input: UpdateClinicInput }) => updateClinic(id, input), onSuccess: useRefresh() })
}

/** 19-Dec: record a payment; refreshes the clinics list and that clinic's payment history. */
export function useRenewClinic() {
  const qc = useQueryClient()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RenewInput }) => renewClinic(id, input),
    onSuccess: (_r, { id }) => {
      refresh()
      qc.invalidateQueries({ queryKey: ['renewals', id] })
    },
  })
}

export const useRenewals = (clinicId: string | null) => useQuery({ queryKey: ['renewals', clinicId], queryFn: () => listRenewals(clinicId!), enabled: !!clinicId })

export function useResendAdminInvite() {
  return useMutation({ mutationFn: resendAdminInvite, onSuccess: useRefresh() })
}

export const useClinicUsers = (clinicId: string | null) => useQuery({ queryKey: ['platformUsers', clinicId], queryFn: () => listClinicUsers(clinicId!), enabled: !!clinicId })
export const useSuperAdmins = () => useQuery({ queryKey: ['platformUsers', 'super'], queryFn: listSuperAdmins })

export function usePlatformResetMfa() {
  const qc = useQueryClient()
  return useMutation({ mutationFn: platformResetMfa, onSuccess: () => qc.invalidateQueries({ queryKey: ['platformUsers'] }) })
}

export const usePlatformResetPasswordLink = () => useMutation({ mutationFn: platformResetPasswordLink })
