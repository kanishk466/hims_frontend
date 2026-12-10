import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { getVitals } from '@/api/vitals'
import { listVisits } from '@/api/visits'
import { mswServer } from '@/test/msw/server.js'
import { loginAs, renderRoute } from '@/test/utils'

async function billedVisit() {
  return (await listVisits({})).find((v) => v.status === 'billed' || v.status === 'checkedIn')!
}

describe('vitals: the doc\'s extra readings (UI)', () => {
  it('records GCS, blood group and a danger sign with the numbers', async () => {
    await loginAs('nurse')
    const v = await billedVisit()
    renderRoute(`/opd/vitals?visit=${v.id}`)

    await userEvent.type(await screen.findByLabelText('BP systolic'), '118')
    await userEvent.type(screen.getByLabelText('BP diastolic'), '76')
    await userEvent.type(screen.getByLabelText('GCS'), '14')
    await userEvent.click(screen.getAllByLabelText('Blood group')[0]!)
    await userEvent.click(await screen.findByRole('option', { name: 'B+' }))
    await userEvent.click(within(screen.getByRole('group', { name: 'Danger signs' })).getByLabelText('Vomits everything'))
    await userEvent.click(screen.getByRole('button', { name: 'Save vitals' }))

    await waitFor(async () => expect((await getVitals(v.id))?.extra).toEqual({ gcs: 14, bloodGroup: 'B+', dangerSigns: ['vomitsEverything'] }))
  })

  it('corrects saved vitals whose blank readings came back as null from the server (BUG-074)', async () => {
    await loginAs('nurse')
    const v = await billedVisit()
    let sent: Record<string, unknown> | null = null
    // The real API answers null for readings that were not taken; the mock leaves them out.
    mswServer.use(
      http.get(/\/opd\/visits\/[^/]+\/vitals$/, () =>
        HttpResponse.json({ id: 'vit-1', clinicId: 'c', visitId: v.id, bpSys: 120, bpDia: 80, pulse: null, tempF: null, spo2: null, rr: null, weightKg: null, heightCm: null, painScore: null, sugar: null, notes: null, extra: null, bmi: null, recordedBy: 'u', recordedByName: 'Nurse', recordedAt: '2026-12-05T04:00:00.000Z' }),
      ),
      http.post(/\/opd\/visits\/[^/]+\/vitals$/, async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ ...sent, id: 'vit-1' }, { status: 201 })
      }),
    )
    renderRoute(`/opd/vitals?visit=${v.id}`)
    await userEvent.type(await screen.findByLabelText('Pulse'), '84')
    await userEvent.click(screen.getByRole('button', { name: 'Save vitals' }))

    await waitFor(() => expect(sent).not.toBeNull())
    expect(sent).toEqual({ bpSys: 120, bpDia: 80, pulse: 84 })
  })
})

describe('vitals on a closed visit (BUG-079)', () => {
  it('shows them read-only instead of offering a save the server refuses', async () => {
    await loginAs('nurse')
    const done = (await listVisits({})).find((v) => v.status === 'completed' && v.hasVitals)!
    renderRoute(`/opd/vitals?visit=${done.id}`)
    expect(await screen.findByText(/The visit is closed, so they can no longer be changed/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save vitals' })).toBeNull()
    expect(screen.queryByText(/You can correct them/)).toBeNull()
  })
})
