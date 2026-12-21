import { RequisitionsPage } from '@/features/pharmacy/RequisitionsPage'
import { StockPage } from '@/features/pharmacy/StockPage'
import { StockTakePage } from '@/features/pharmacy/StockTakePage'
import { OPTICAL_SCOPE, StoreScopeContext } from '@/features/pharmacy/storeScope'

/** Optical (21-Dec): the pharmacy's Stock & tools on optical stores, with optical rights. */
export function OpticalStockPage() {
  return (
    <StoreScopeContext.Provider value={OPTICAL_SCOPE}>
      <StockPage />
    </StoreScopeContext.Provider>
  )
}

/** Optical (21-Dec): physical verification of the optical store, and its approval. */
export function OpticalStockTakePage() {
  return (
    <StoreScopeContext.Provider value={OPTICAL_SCOPE}>
      <StockTakePage />
    </StoreScopeContext.Provider>
  )
}

/** Optical (21-Dec, "Optical Store Complex"): the optical store asks the main store for items. */
export function OpticalRequisitionsPage() {
  return (
    <StoreScopeContext.Provider value={OPTICAL_SCOPE}>
      <RequisitionsPage />
    </StoreScopeContext.Provider>
  )
}
