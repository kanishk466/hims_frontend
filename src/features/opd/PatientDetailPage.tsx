import { Alert, Badge, Button, Card, Group, Image, Loader, Stack, Table, Text, Title } from '@mantine/core'
import { IconFingerprint, IconId, IconPencil, IconReceipt, IconShieldCheck, IconUsersPlus } from '@tabler/icons-react'

import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Can } from '@/auth/Can'
import { useCan } from '@/auth/useCan'
import type { VisitRow } from '@/types/opd'
import { formatDateTime, formatDay, todayIST } from '@/lib/dates'
import { showApiError } from '@/lib/apiErrors'
import { useIntegrationSettings } from '../setup/queries'
import { LabReportsCard } from '@/features/lab/LabReportsCard'
import { RadReportsCard } from '@/features/radiology/RadReportsCard'
import { usePanels, useValueList } from '../masters/queries'
import { AccountStrip } from './AccountStrip'
import { DepositAdvanceModal, RefundAdvanceModal } from './AdvanceModals'
import { ageParts, formatAgeParts, patientAgeSex } from './format'
import { useDocumentBlob, useObjectUrl } from './patientMedia.lib'
import { PATIENT_DOC_KIND_LABELS } from '@/types/opd'
import { useAdvanceBalance, usePatient, useVerifyAbha } from './queries'
import { VisitDetailModal } from './VisitDetailModal'
import { VisitFlow } from './VisitFlow'
import { VisitStatusBadge } from './VisitStatusBadge'

export function PatientDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: p, isError } = usePatient(id)
  const { data: categories } = useValueList('patientCategory')
  const { data: religions } = useValueList('religion')
  const { data: languages } = useValueList('language')
  const { data: integrations } = useIntegrationSettings()
  const { data: advance } = useAdvanceBalance(p?.id)
  const canEdit = useCan('opd.registration.edit')
  const verifyAbha = useVerifyAbha()
  const [depositing, setDepositing] = useState(false)
  const [refunding, setRefunding] = useState(false)
  const [viewing, setViewing] = useState<VisitRow | null>(null)
  const { data: panelList } = usePanels()
  const panelName = (id: string) => panelList?.find((x) => x.id === id)?.name ?? 'Panel'
  if (isError) return <Alert color="red">Patient not found.</Alert>
  if (!p) return <Loader />
  // Client change (09-Dec): the patient's basic details sit at the top in two rows and the
  // visits use the full width; check-in and booking live on Appointments & Check-in.
  const item = (label: string, value?: React.ReactNode | null) =>
    value ? (
      <Group gap={6} wrap="nowrap">
        <Text size="sm" c="dimmed">
          {label}
        </Text>
        <Text size="sm" fw={500}>
          {value}
        </Text>
      </Group>
    ) : null

  return (
    <Stack gap="lg">
      <Card withBorder radius="md">
        <Group align="flex-start" wrap="nowrap" gap="md">
          {p.photoDocId && <PatientPhoto patientId={p.id} docId={p.photoDocId} />}
          <Stack gap="sm" style={{ flex: 1 }}>
            <Group justify="space-between" align="flex-start">
              <Group gap="sm" align="baseline">
                <Title order={2} fz="h3">
                  {p.name}
                </Title>
                <Text ff="monospace" c="teal.8" fw={600}>
                  {p.uhid}
                </Text>
                <Text c="dimmed">{patientAgeSex(p)}</Text>
                <Badge variant="light" color="gray">
                  {categories?.find((c) => c.code === p.category)?.label ?? p.category}
                </Badge>
                <AccountStrip patientId={p.id} />
              </Group>
              <Group gap="xs">
                <Can permission="opd.registration.edit">
                  <Button size="xs" variant="default" leftSection={<IconPencil size={14} />} onClick={() => navigate(`/opd/patients/${p.id}/edit`)}>
                    Edit
                  </Button>
                </Can>
                <Can permission="opd.registration.create">
                  <Button size="xs" variant="default" leftSection={<IconUsersPlus size={14} />} onClick={() => navigate(`/opd/registration?familyOf=${p.id}`)}>
                    Register family member
                  </Button>
                </Can>
                <Can permission="opd.registration.print">
                  <Button size="xs" variant="default" leftSection={<IconId size={14} />} component="a" href={`/print/uhid/${p.id}`} target="_blank">
                    UHID card
                  </Button>
                </Can>
                <Can permission="opd.settlement.view">
                  <Button size="xs" variant="default" leftSection={<IconReceipt size={14} />} component={Link} to={`/opd/patients/${p.id}/account`}>
                    Account
                  </Button>
                </Can>
                <Can permission="opd.advance.create">
                  <Button size="xs" variant="default" onClick={() => setDepositing(true)}>
                    Deposit advance
                  </Button>
                </Can>
                <Can permission="opd.advance.create">
                  <Button size="xs" variant="default" disabled={!advance?.advancePaise} onClick={() => setRefunding(true)}>
                    Refund advance
                  </Button>
                </Can>
              </Group>
            </Group>
            <Group gap="xl" data-testid="patient-basic-info">
              {item('Mobile', p.mobile)}
              {item('Alternate mobile', p.altMobile)}
              {item('Date of birth', `${formatDay(p.dob)}${p.dobApprox ? ' (approximate)' : ''}`)}
              {item('Age today', formatAgeParts(ageParts(p.dob, todayIST())))}
              {item(p.otherPanels?.length ? 'Default panel' : 'Panel', p.panelId ? `${p.panelName ?? 'Panel'}${p.panelCardNo ? ` (${p.panelCardNo})` : ''}` : 'Cash')}
              {p.panelId && item('Policy no.', p.panelPolicyNo)}
              {p.panelId && item('Name on card', p.panelCardName)}
              {p.panelId && p.panelCardExpiry && item('Card expiry', formatDay(p.panelCardExpiry))}
              {/* Multiple panels (17-Dec). */}
              {!!p.otherPanels?.length &&
                item(
                  'Other panels',
                  p.otherPanels
                    .map((x) => `${panelName(x.panelId)} (${x.cardNo}${x.policyNo ? `, policy ${x.policyNo}` : ''}${x.cardExpiry ? `, expires ${formatDay(x.cardExpiry)}` : ''})`)
                    .join('; '),
                )}
              {item('Emergency contact', [p.emergencyName, p.emergencyMobile, p.emergencyAddress].filter(Boolean).join(', '))}
              {p.isInternational && item('International', [p.country, p.passportNo ? `passport ${p.passportNo}` : '', p.permanentAddress].filter(Boolean).join(', '))}
              {p.biometricCapturedAt && (
                <Badge variant="light" color="teal" leftSection={<IconFingerprint size={12} />}>
                  Biometric captured (simulated)
                </Badge>
              )}
              {item('Registered', formatDateTime(p.createdAt))}
              {item('Email', p.email)}
              {item('Address', [p.addressLine, p.city, p.pinCode, p.addressCountry].filter(Boolean).join(', '))}
              {item('Guardian', [p.guardianName, p.guardianMobile].filter(Boolean).join(', '))}
              {item('Birth place', p.birthPlace)}
              {item('Religion', p.religion ? (religions?.find((r) => r.code === p.religion)?.label ?? p.religion) : null)}
              {item('Language', p.language ? (languages?.find((r) => r.code === p.language)?.label ?? p.language) : null)}
              {item('Identity marks', [p.identityMark1, p.identityMark2].filter(Boolean).join('; '))}
              {item('Remarks', p.remarks)}
              {p.abhaNumber && (
                <Group gap={6} wrap="nowrap">
                  <Text size="sm" c="dimmed">
                    ABHA
                  </Text>
                  <Text size="sm" fw={500}>
                    {p.abhaNumber}
                  </Text>
                  {p.abhaVerifiedAt ? (
                    <Badge size="sm" color="teal" variant="light" leftSection={<IconShieldCheck size={12} />}>
                      Verified
                    </Badge>
                  ) : integrations?.abdmEnabled && canEdit ? (
                    <Button size="compact-xs" variant="default" loading={verifyAbha.isPending} onClick={() => verifyAbha.mutate(p.id, { onError: (e) => showApiError(e) })}>
                      Verify (simulated)
                    </Button>
                  ) : (
                    <Badge size="sm" color="gray" variant="light">
                      Not verified
                    </Badge>
                  )}
                </Group>
              )}
              {p.allergies.length > 0 && (
                <Group gap={6}>
                  <Text size="sm" c="dimmed">
                    Allergies
                  </Text>
                  {p.allergies.map((a) => (
                    <Badge key={a} color="red" variant="light">
                      {a}
                    </Badge>
                  ))}
                </Group>
              )}
              {item('Conditions', p.chronicConditions.join(', '))}
              {item(
                'Documents',
                (p.documents ?? [])
                  .filter((d) => d.kind !== 'photo')
                  .map((d) => `${PATIENT_DOC_KIND_LABELS[d.kind]}: ${d.name}`)
                  .join('; '),
              )}
            </Group>
            {!!p.family?.length && (
              <Group gap={6} data-testid="patient-family">
                <Text size="sm" c="dimmed">
                  Family
                </Text>
                {p.family.map((m) => (
                  <Badge key={m.id} variant="light" color="blue" style={{ cursor: 'pointer' }} onClick={() => navigate(`/opd/patients/${m.id}`)}>
                    {m.name} · {m.uhid}
                  </Badge>
                ))}
              </Group>
            )}
          </Stack>
        </Group>
      </Card>
      {depositing && <DepositAdvanceModal patientId={p.id} patientName={p.name} onClose={() => setDepositing(false)} />}
      {refunding && <RefundAdvanceModal patientId={p.id} patientName={p.name} advancePaise={advance?.advancePaise ?? 0} onClose={() => setRefunding(false)} />}

      <div>
        {p.visits
          .filter((v) => v.date === todayIST() && !['cancelled', 'noShow'].includes(v.status))
          .map((v) => (
            <Card key={v.id} withBorder radius="md" mb="md">
              <Text fw={600} mb="xs">
                Today · token {v.token} · {v.doctorName}
              </Text>
              <VisitFlow visit={v} />
            </Card>
          ))}
        <LabReportsCard patientId={p.id} limit={20} />
        <RadReportsCard patientId={p.id} limit={20} />
        <Card withBorder radius="md" p={0} mt="md">
          <Group justify="space-between" p="sm">
            <Text fw={600}>Visits ({p.visits.length})</Text>
            {p.visits.length > 0 && (
              <Text size="xs" c="dimmed">
                Click a visit to see that day’s consultation
              </Text>
            )}
          </Group>
          <Table verticalSpacing={8} highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Date</Table.Th>
                <Table.Th>Visit no.</Table.Th>
                <Table.Th>Doctor</Table.Th>
                <Table.Th>Type</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {p.visits.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={6}>
                    <Text c="dimmed" ta="center" py="md">
                      No visits yet.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {p.visits.map((v) => (
                <Table.Tr key={v.id} style={{ cursor: 'pointer' }} onClick={() => setViewing(v)} aria-label={`View visit ${v.visitNo}`}>
                  <Table.Td>{formatDay(v.date)}</Table.Td>
                  <Table.Td>
                    <Text size="sm" ff="monospace">
                      {v.visitNo}
                    </Text>
                  </Table.Td>
                  <Table.Td>{v.doctorName}</Table.Td>
                  <Table.Td>{v.visitTypeLabel}</Table.Td>
                  <Table.Td>
                    <VisitStatusBadge status={v.status} />
                  </Table.Td>
                  <Table.Td>
                    {v.status === 'completed' && (
                      <Can permission="opd.prescription.print">
                        <Button size="compact-xs" variant="subtle" component="a" href={`/print/rx/${v.id}`} target="_blank" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
                          Prescription
                        </Button>
                      </Can>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      </div>
      {viewing && <VisitDetailModal visit={viewing} onClose={() => setViewing(null)} />}
    </Stack>
  )
}

function PatientPhoto({ patientId, docId }: { patientId: string; docId: string }) {
  const url = useObjectUrl(useDocumentBlob(patientId, docId))
  return <Image src={url ?? undefined} alt="Patient photo" w={96} h={110} radius="md" fit="cover" bg="gray.1" />
}
