import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { getConsultation } from '@/api/emr'
import { listVisits } from '@/api/visits'
import { loginAs, renderRoute } from '@/test/utils'

describe('consultation: Doctor Module doc tabs (UI)', () => {
  it('saves doctor notes and confidential data for a doctor allowed to see it', async () => {
    await loginAs('doctor')
    const v = (await listVisits({ doctorId: 'doc-vikram' })).find((x) => x.status === 'inConsultation')!
    renderRoute(`/opd/workbench/${v.id}`)
    await userEvent.type(await screen.findByRole('textbox', { name: 'Doctor notes' }), 'Recheck CBC')
    await userEvent.type(screen.getByRole('textbox', { name: 'Confidential data' }), 'Partner tested')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await getConsultation(v.id)).note).toMatchObject({ doctorNotes: 'Recheck CBC', confidentialNote: 'Partner tested' }))
  })

  it('shows the refill box and every drug\'s route, oral included', async () => {
    await loginAs('doctor')
    const v = (await listVisits({ doctorId: 'doc-vikram' })).find((x) => x.status === 'inConsultation')!
    renderRoute(`/opd/workbench/${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Templates' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Viral fever \(adult\)/ }))
    expect((await screen.findAllByLabelText('Route of Dolo 650')).length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Refill months for Dolo 650')).toBeInTheDocument()
  })
})
