import { Alert, Modal } from '@mantine/core'
import { useNavigate } from 'react-router-dom'
import { addYearsApprox, checkInPathFor } from '@/lib/opd/guest'
import type { Appointment, PatientBrief } from '@/types/opd'
import { PatientForm } from './PatientForm'

type Booking = Pick<Appointment, 'id' | 'doctorId' | 'patientId' | 'guest'> & { patient: PatientBrief }


/**
 * Client change (09-Dec): a booking made with basic details is confirmed by registering the
 * person (the form starts with what was given at booking), then checking them in against the
 * booking, then taking payment.
 */
export function GuestArrivalModal({ booking, onClose }: { booking: Booking; onClose: () => void }) {
  const navigate = useNavigate()
  const g = booking.guest
  return (
    <Modal opened onClose={onClose} title={`Register ${booking.patient.name} to confirm the booking`} size="95%">
      <Alert variant="light" mb="md">
        This booking was made without registration. Check the details, add anything missing and save: the patient then goes to check-in for this appointment.
      </Alert>
      <PatientForm
        patient={null}
        initial={g ? { name: g.name, gender: g.gender, mobile: g.mobile, ...(g.ageYears != null ? { dob: addYearsApprox(g.ageYears), dobApprox: true } : {}) } : undefined}
        onCancel={onClose}
        onSaved={(p) => {
          onClose()
          navigate(checkInPathFor(p.id, booking))
        }}
        onOpenExisting={(p) => {
          onClose()
          navigate(checkInPathFor(p.id, booking))
        }}
      />
    </Modal>
  )
}
