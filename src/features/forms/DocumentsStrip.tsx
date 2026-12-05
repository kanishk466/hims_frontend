/**
 * The documents strip beside Advice & follow-up (spec §7.2): referral letter, medical certificate,
 * sick leave, a consent menu and "+ More forms" grouped by category. It offers only the templates
 * the server lists for this visit. Opening a template reuses its open draft, or creates one.
 */
import { Badge, Button, Group, Menu, ScrollArea, Stack, Text, UnstyledButton } from '@mantine/core'
import { useState } from 'react'
import { useCan } from '@/auth/useCan'
import { showApiError } from '@/lib/apiErrors'
import type { FormResponseSummary, TemplateSummary } from '@/types/forms'
import type { Patient } from '@/types/opd'
import { DocumentDrawer } from './DocumentDrawer'
import { useCreateFormResponse, useVisitForms } from './queries'

/**
 * BUG-078: a long form list ran past the bottom of the screen; the page could not scroll the
 * floating menu, so the rest of the list was unreachable and the screen looked stuck. The list
 * now scrolls inside the menu.
 */
const MENU_MAX_HEIGHT = 'min(60vh, 420px)'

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
  // Finalized and voided documents (not history or examination forms), newest first. Opening a row shows its drawer.
  const issued = (visit.data?.responses ?? [])
    .filter((r) => (r.status === 'final' || r.status === 'void') && !HISTORY_OR_EXAM.has(r.templateCategory))
    .sort((a, b) => (b.finalizedAt ?? b.updatedAt).localeCompare(a.finalizedAt ?? a.updatedAt))

  if (primary.length === 0 && consent.length === 0 && more.length === 0 && issued.length === 0) return null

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

  const moreByCategory = Object.entries(more.reduce<Record<string, TemplateSummary[]>>((acc, t) => ({ ...acc, [t.category]: [...(acc[t.category] ?? []), t] }), {}))

  return (
    <Stack gap="xs">
      <Text fw={600}>Documents</Text>
      {(primary.length > 0 || consent.length > 0 || more.length > 0) && (
        <Group gap="xs">
          {primary.map((t) => (
            <Button key={t.id} variant="light" size="compact-sm" loading={create.isPending} onClick={() => open(t)}>
              {PRIMARY.find((p) => p.code === t.code)?.label ?? t.name}
            </Button>
          ))}
          {consent.length > 0 && (
            <Menu shadow="md" width={240} position="bottom-start">
              <Menu.Target>
                <Button variant="light" size="compact-sm">
                  Consent
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                <ScrollArea.Autosize mah={MENU_MAX_HEIGHT} type="auto" data-testid="consent-menu-scroll">
                  {consent.map((t) => (
                    <Menu.Item key={t.id} onClick={() => open(t)}>
                      {t.name}
                    </Menu.Item>
                  ))}
                </ScrollArea.Autosize>
              </Menu.Dropdown>
            </Menu>
          )}
          {moreByCategory.length > 0 && (
            <Menu shadow="md" width={260} position="bottom-start">
              <Menu.Target>
                <Button variant="subtle" size="compact-sm">
                  + More forms
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                <ScrollArea.Autosize mah={MENU_MAX_HEIGHT} type="auto" data-testid="more-forms-scroll">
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
                </ScrollArea.Autosize>
              </Menu.Dropdown>
            </Menu>
          )}
        </Group>
      )}
      {issued.length > 0 && (
        <Stack gap={2}>
          <Text size="sm" fw={600} c="dimmed">
            Issued for this visit
          </Text>
          {issued.map((r) => (
            <IssuedRow key={r.id} response={r} onOpen={() => setOpenId(r.id)} />
          ))}
        </Stack>
      )}
      <DocumentDrawer responseId={openId} visitId={visitId} patient={patient} doctorName={doctorName} onClose={() => setOpenId(null)} />
    </Stack>
  )
}

/** The consent outcome as text, or null for forms that have no outcome. */
function outcomeText(r: FormResponseSummary): string | null {
  if (r.templateCategory !== 'consent') return null
  if (!r.outcome) return 'Outcome not recorded'
  return r.outcome.result === 'refused' ? 'Refused' : `Signed by ${r.outcome.signerName}`
}

function IssuedRow({ response: r, onOpen }: { response: FormResponseSummary; onOpen: () => void }) {
  const outcome = outcomeText(r)
  return (
    <UnstyledButton onClick={onOpen} py={4} px={6} style={{ borderRadius: 'var(--mantine-radius-sm)' }}>
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Group gap="xs" wrap="nowrap">
          <Text size="sm">{r.templateName}</Text>
          {r.docNumber && (
            <Text size="sm" c="dimmed">
              {r.docNumber}
            </Text>
          )}
        </Group>
        <Group gap="xs" wrap="nowrap">
          {outcome && (
            <Text size="sm" c="dimmed">
              {outcome}
            </Text>
          )}
          <Badge variant="light" color={r.status === 'void' ? 'red' : 'teal'}>
            {r.status === 'void' ? 'VOID' : 'Finalized'}
          </Badge>
        </Group>
      </Group>
    </UnstyledButton>
  )
}
