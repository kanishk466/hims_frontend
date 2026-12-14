/**
 * Laboratory (14-Dec): the lab screens are tested against the real server (e2e/laboratory.spec.ts).
 * Here the doctor's screens only ask where tests stand and for past reports: the mock clinic has
 * no lab work yet, so those answer with empty lists.
 */
import { http, type HttpHandler } from 'msw'
import { authenticateFromRequest, respond, url } from './common.js'

const empty = (request: Request) =>
  respond(() => {
    authenticateFromRequest(request)
    return []
  })

export const labHandlers: HttpHandler[] = [
  http.get(url('/lab/patients/:patientId/reports'), ({ request }) => empty(request)),
  http.get(url('/lab/visits/:visitId/status'), ({ request }) => empty(request)),
  http.get(url('/lab/lists'), ({ request }) =>
    respond(() => {
      authenticateFromRequest(request)
      return { sections: [], sampleTypes: [], containers: [], rejectReasons: [], comments: [] }
    }),
  ),
]
