/** Optical (21-Dec): print paths, kept apart from components for fast refresh. */
export const opticalOrderPrintPath = (id: string) => `/print/optical-order/${id}`
export const glassRxPrintPath = (visitId: string, versionId?: string | null) => `/print/glass-rx/${visitId}${versionId ? `?version=${versionId}` : ''}`
