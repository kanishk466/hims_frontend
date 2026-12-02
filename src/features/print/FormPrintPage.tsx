import { useParams } from 'react-router-dom'
import { isApiError } from '@/api/client'
import { FormPrint } from '@/features/forms/FormPrint'
import { useFormPrintView } from '@/features/forms/queries'
import { PrintSheet } from './PrintLayout'

/** Print page for one final form or document (spec §7.2). Route: /print/form/:responseId. */
export function FormPrintPage() {
  const { responseId } = useParams()
  const { data: view, error } = useFormPrintView(responseId)
  return (
    <PrintSheet title={view ? view.templateName : 'Document'} size="a5" sizes={['a5']} ready={!!view} error={isApiError(error) ? error.message : undefined}>
      {view && <FormPrint view={view} />}
    </PrintSheet>
  )
}
