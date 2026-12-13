import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { getConsultation } from '@/api/emr'
import { listVisits } from '@/api/visits'
import { formatDay, todayIST } from '@/lib/dates'
import { loginAs, renderRoute } from '@/test/utils'

/** App modifications (13-Dec). */
describe('App modifications (13-Dec)', () => {
  it('the ☰ button hides and shows the menu; picking a menu hides it', async () => {
    await loginAs('frontOffice')
    renderRoute('/')
    const hide = await screen.findByRole('button', { name: 'Hide menu' })
    await userEvent.click(hide)
    expect(screen.getByRole('button', { name: 'Show menu' })).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Show menu' }))
    const nav = screen.getByRole('navigation', { name: 'Main menu' })
    await userEvent.click(within(nav).getByText('Patient History'))
    expect(await screen.findByRole('button', { name: 'Show menu' })).toBeInTheDocument()
  })

  it('screens carry no help text under the title', async () => {
    await loginAs('frontOffice')
    renderRoute('/opd/emergency')
    expect(await screen.findByRole('heading', { name: 'Emergency' })).toBeInTheDocument()
    expect(screen.queryByText(/Minimal details now, full registration later/)).toBeNull()
  })

  it('Emergency: panel type picks the list and asks for the card', async () => {
    await loginAs('frontOffice')
    renderRoute('/opd/emergency')
    await userEvent.click(await screen.findByRole('combobox', { name: 'Panel type' }))
    expect(screen.queryByLabelText(/^Card no/)).toBeNull()
    await userEvent.click(await screen.findByRole('option', { name: 'Corporate' }))
    for (const label of [/^Card no/, /^Policy no/, /^Name on card/, /^Card expiry/]) expect(screen.getByLabelText(label)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: /^Panel$/ })).toBeInTheDocument()
  })

  it('Receipt reprint has From / To dates, today by default', async () => {
    await loginAs('cashier')
    renderRoute('/opd/receipts')
    const from = await screen.findByRole('button', { name: 'From date' })
    const today = todayIST().split('-').reverse().join('-')
    expect(from).toHaveTextContent(today)
    expect(screen.getByRole('button', { name: 'To date' })).toHaveTextContent(today)
    expect(screen.queryByText(/Enter at least one/)).toBeNull()
  })

  it('Workbench: no doctor picker; status colours; Review sends the patient for reports and lists under Review', async () => {
    await loginAs('doctor')
    const v = (await listVisits({ doctorId: 'doc-vikram' })).find((x) => x.status === 'inConsultation')!
    const { router } = renderRoute(`/opd/workbench/${v.id}`)
    const review = await screen.findByRole('button', { name: 'Review' })
    expect(screen.getByTestId('consult-scroll')).toBeInTheDocument()
    await userEvent.click(review)
    await waitFor(() => expect(router.state.location.pathname).toBe('/opd/workbench'))
    expect(screen.queryByRole('combobox', { name: 'Doctor' })).toBeNull()
    expect(screen.queryByText('Pick a doctor above.')).toBeNull()
    expect(await screen.findByLabelText('Status colours')).toHaveTextContent(/Review/)
    await userEvent.click(screen.getByRole('radio', { name: 'Review' }))
    const row = await screen.findByRole('row', { name: new RegExp(`Open ${v.patient.name}`) })
    expect(row).toHaveAttribute('data-status', 'review')
    expect(within(row).getByText('Review')).toBeInTheDocument()
  })

  it('a visit in Review can be completed later', async () => {
    await loginAs('doctor')
    const v = (await listVisits({ doctorId: 'doc-vikram' })).find((x) => x.status === 'inConsultation')!
    renderRoute(`/opd/workbench/${v.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Review' }))
    renderRoute(`/opd/workbench/${v.id}`)
    expect(await screen.findByText(/Sent for review \(tests \/ reports\)/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Complete & print' }).length).toBeGreaterThan(0)
  })

  it('Past visits: the eye shows the whole visit', async () => {
    await loginAs('doctor')
    const visits = await listVisits({ doctorId: 'doc-vikram' })
    let target: { visitId: string; date: string; pastVisitId: string } | null = null
    for (const v of visits) {
      const c = await getConsultation(v.id)
      if (c.pastVisits.length) {
        target = { visitId: v.id, date: c.pastVisits[0]!.date, pastVisitId: c.pastVisits[0]!.visitId }
        break
      }
    }
    expect(target).not.toBeNull()
    renderRoute(`/opd/workbench/${target!.visitId}`)
    await userEvent.click((await screen.findAllByRole('button', { name: `View visit of ${formatDay(target!.date)}` }))[0]!)
    const details = await screen.findByTestId('past-visit-details')
    expect(within(details).getByText('Diagnosis')).toBeInTheDocument()
  })
})
