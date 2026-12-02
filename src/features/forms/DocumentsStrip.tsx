/**
 * The documents strip beside Advice & follow-up (spec §7.2): referral letter, medical certificate,
 * sick leave, a consent menu and "+ More forms" grouped by category. It offers only the templates
 * the server lists for this visit. Opening a template reuses its open draft, or creates one.
 */
import { Button, Group, Menu, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { showApiError } from '@/lib/apiErrors'
import type { TemplateSummary } from '@/types/forms'
import type { Patient } from '@/types/opd'
import { DocumentDrawer } from './DocumentDrawer'
import { useCreateFormResponse, useVisitForms } from './queries'

/** The three documents with their own button. Everything else under the consent menu or "+ More forms". */
const PRIMARY: { code: string; label: string }[] = [
  { code: 'ref_letter', label: 'Referral letter' },
  { code: 'cert_medical', label: 'Medical certificate' },
  { code: 'cert_sick_leave', label: 'Sick leave' },
]
const PRIMARY_CODES = new Set(PRIMARY.map((p) => p.code))
const HISTORY_OR_EXAM = new Set(['history', 'examination'])
const CATEGORY_LABEL: Record<string, string> = { referral: 'Referral', certificate: 'Certificates', speciality: 'Speciality', other: 'Other' }

export interface DocumentsStripProps {
  visitId: string
  patient: Patient
  doctorName: string
}

export function DocumentsStrip(props: DocumentsStripProps) {
  const canView = useCan('opd.forms.view')
  if (!canView) return null
  return <StripBody {...props} />
}

function StripBody({ visitId, patient, doctorName }: DocumentsStripProps) {
  const visit = useVisitForms(visitId)
  const canCreate = useCan('opd.forms.create')
  const create = useCreateFormResponse(visitId)
  const [openId, setOpenId] = useState<string | null>(null)

  const available = visit.data?.available ?? []
  const responses = (visit.data?.responses ?? []).filter((r) => r.status !== 'void')
  const draftFor = (t: TemplateSummary) => responses.find((r) => r.templateId === t.id && r.status === 'draft')

  /** Templates offered in the strip: all applicable ones when the user may create, else those with a draft. */
  const offered = available.filter((t) => canCreate || draftFor(t))
  const primary = PRIMARY.map((p) => offered.find((t) => t.code === p.code)).filter((t): t is TemplateSummary => Boolean(t))
  const consent = offered.filter((t) => t.category === 'consent')
  const more = offered.filter((t) => !PRIMARY_CODES.has(t.code) && t.category !== 'consent' && !HISTORY_OR_EXAM.has(t.category))

  if (primary.length === 0 && consent.length === 0 && more.length === 0) return null

  async function open(t: TemplateSummary) {
    const existing = draftFor(t)
    if (existing) {
      setOpenId(existing.id)
      return
    }
    try {
      const detail = await create.mutateAsync(t.id)
      setOpenId(detail.response.id)
    } catch (e) {
      showApiError(e)
    }
  }

  const moreByCategory = Object.entries(
    more.reduce<Record<string, TemplateSummary[]>>((acc, t) => ({ ...acc, [t.category]: [...(acc[t.category] ?? []), t] }), {}),
  )

  return (
    <Stack gap="xs">
      <Text fw={600}>Documents</Text>
      <Group gap="xs">
        {primary.map((t) => (
          <Button key={t.id} variant="light" size="compact-sm" loading={create.isPending} onClick={() => open(t)}>
            {PRIMARY.find((p) => p.code === t.code)?.label ?? t.name}
          </Button>
        ))}
        {consent.length > 0 && (
          <Menu shadow="md" width={240}>
            <Menu.Target>
              <Button variant="light" size="compact-sm">
                Consent
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {consent.map((t) => (
                <Menu.Item key={t.id} onClick={() => open(t)}>
                  {t.name}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        )}
        {moreByCategory.length > 0 && (
          <Menu shadow="md" width={260}>
            <Menu.Target>
              <Button variant="subtle" size="compact-sm">
                + More forms
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {moreByCategory.map(([category, list]) => (
                <div key={category}>
                  <Menu.Label>{CATEGORY_LABEL[category] ?? category}</Menu.Label>
                  {list.map((t) => (
                    <Menu.Item key={t.id} onClick={() => open(t)}>
                      {t.name}
                    </Menu.Item>
                  ))}
                </div>
              ))}
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>
      <DocumentDrawer responseId={openId} visitId={visitId} patient={patient} doctorName={doctorName} onClose={() => setOpenId(null)} />
    </Stack>
  )
}

