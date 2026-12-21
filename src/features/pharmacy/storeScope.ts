import { createContext, useContext } from 'react'
import type { Permission } from '@/auth/permissions'
import type { StoreType } from '@/types/pharmacy'

/**
 * Optical (21-Dec): the pharmacy's stock screens also serve the optical store. A scope says
 * which stores a screen offers and which rights its buttons need; pharmacy screens use the
 * default, the optical menu wraps the same screens in OPTICAL_SCOPE.
 */
export interface StoreScope {
  /** Offer only stores of this type (all stores when unset). */
  storeType?: StoreType
  stockEdit: Permission
  stockTakeCreate: Permission
  stockTakeApprove: Permission
  requisitionCreate: Permission
  requisitionApprove: Permission
  /** Put before the page titles ("Optical stock & tools"). */
  titlePrefix: string
}

export const PHARMACY_SCOPE: StoreScope = {
  stockEdit: 'pharmacy.stock.edit',
  stockTakeCreate: 'pharmacy.stockTake.create',
  stockTakeApprove: 'pharmacy.stockTake.approve',
  requisitionCreate: 'pharmacy.requisitions.create',
  requisitionApprove: 'pharmacy.requisitions.approve',
  titlePrefix: '',
}

export const OPTICAL_SCOPE: StoreScope = {
  storeType: 'optical',
  stockEdit: 'optical.stock.edit',
  stockTakeCreate: 'optical.stockTake.create',
  stockTakeApprove: 'optical.stockTake.approve',
  requisitionCreate: 'optical.requisitions.create',
  requisitionApprove: 'optical.requisitions.approve',
  titlePrefix: 'Optical ',
}

export const StoreScopeContext = createContext<StoreScope>(PHARMACY_SCOPE)
export const useStoreScope = () => useContext(StoreScopeContext)
