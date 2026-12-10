import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createClinic, listClinicUsers, listClinics, listSuperAdmins, platformResetMfa, platformResetPasswordLink, resendAdminInvite, updateClinic } from '@/api/platform'
import type { UpdateClinicInput } from '@/types/clinic'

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
