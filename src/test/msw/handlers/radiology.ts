/**
 * Radiology (15-Dec): the radiology screens are tested against the real server
 * (e2e/radiology.spec.ts). Here the doctor's screens only ask where studies stand and for past
 * reports: the mock clinic has no radiology work yet, so those answer with empty lists.
 */
import { http, type HttpHandler } from 'msw'
import { authenticateFromRequest, respond, url } from './common.js'

const empty = (request: Request) =>
  respond(() => {
    authenticateFromRequest(request)
    return []
  })

export const radiologyHandlers: HttpHandler[] = [
  http.get(url('/radiology/patients/:patientId/reports'), ({ request }) => empty(request)),
  http.get(url('/radiology/visits/:visitId/status'), ({ request }) => empty(request)),
  http.get(url('/radiology/lists'), ({ request }) =>
    respond(() => {
      authenticateFromRequest(request)
      return { sections: [], rejectReasons: [] }
    }),
  ),
]
