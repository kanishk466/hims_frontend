/**
 * Three small sample templates for the form engine tests (spec §7.1, decision 3). They are test
 * data only: no business rules live here. The server owns the real templates.
 */
import type { FormSchema } from '@/lib/forms/formSchema'
import type { FormDetail, FormResponse, FormTemplate } from '@/types/forms'

/** 1. yesNoRows with details and comment, plus an "All normal" preset. */
export const personalHistorySchema: FormSchema = {
  sections: [
    {
      key: 'personal',
      title: 'Personal history',
      normalPreset: {
        habits: {
          smoking: { status: 'No' },
          alcohol: { status: 'No' },
          tobacco: { status: 'No' },
        },
      },
      fields: [
        {
          key: 'habits',
          label: 'Habits',
          type: 'yesNoRows',
          rows: [
            { value: 'smoking', label: 'Smoking' },
            { value: 'alcohol', label: 'Alcohol' },
            { value: 'tobacco', label: 'Tobacco / gutka' },
          ],
          details: true,
          comment: true,
        },
      ],
    },
  ],
}

/**
 * 2. Chained showIf and computed fields.
 *  - pregnancy_details is shown only when pregnant = yes (section-level chain).
 *  - edd and pregnancy_note read lmp, so they are hidden whenever lmp is hidden, even though their
 *    section is visible (field-level chain).
 *  - edd = lmp + 280 days; gest_days = inclusive days from lmp to visit_date; bmi from weight and height.
 */
export const obstetricSchema: FormSchema = {
  sections: [
    {
      key: 'pregnancy',
      title: 'Pregnancy',
      fields: [
        {
          key: 'pregnant',
          label: 'Pregnant?',
          type: 'radio',
          options: [
            { value: 'yes', label: 'Yes' },
            { value: 'no', label: 'No' },
          ],
        },
      ],
    },
    {
      key: 'pregnancy_details',
      title: 'Pregnancy details',
      showIf: { field: 'pregnant', eq: 'yes' },
      fields: [
        { key: 'lmp', label: 'Last menstrual period', type: 'date', notFuture: true, required: true },
        { key: 'visit_date', label: 'Visit date', type: 'date' },
        { key: 'gest_days', label: 'Gestation (days)', type: 'computed', fn: 'daysBetweenInclusive', args: ['lmp', 'visit_date'] },
      ],
    },
    {
      key: 'obstetric_extra',
      title: 'Expected delivery',
      columns: 2,
      fields: [
        { key: 'edd', label: 'Estimated date of delivery', type: 'computed', fn: 'addDays', args: ['lmp', '280'], showIf: { field: 'lmp', truthy: true } },
        { key: 'pregnancy_note', label: 'Note', type: 'textarea', showIf: { field: 'lmp', truthy: true } },
      ],
    },
    {
      key: 'anthropometry',
      title: 'Body measurements',
      columns: 2,
      fields: [
        { key: 'weight', label: 'Weight', type: 'number', unit: 'kg', min: 1, max: 300, decimals: 1 },
        { key: 'height', label: 'Height', type: 'number', unit: 'cm', min: 30, max: 250, decimals: 0 },
        { key: 'bmi', label: 'BMI', type: 'computed', fn: 'bmi', args: ['weight', 'height'] },
      ],
    },
  ],
}

/** 3. A document with merge fields (its body is in `referralTemplateBody`). */
export const referralSchema: FormSchema = {
  sections: [
    {
      key: 'referral',
      title: 'Referral',
      fields: [
        { key: 'reason', label: 'Reason for referral', type: 'textarea', required: true },
        {
          key: 'urgency',
          label: 'Urgency',
          type: 'select',
          options: [
            { value: 'routine', label: 'Routine' },
            { value: 'urgent', label: 'Urgent' },
          ],
        },
      ],
    },
  ],
}

export const referralTemplateBody =
  '<p><b>{{clinic.name}}</b></p>' +
  '<p>Re: {{patient.name}}, {{patient.age}} Y, UHID {{patient.uhid}}</p>' +
  '<p>Date: {{doc.date}}</p>' +
  '<p>Reason: {{f.reason}} ({{f.urgency}})</p>' +
  '<p>{{doctor.name}}</p>'

export function templateFixture(overrides: Partial<FormTemplate> & Pick<FormTemplate, 'id' | 'code' | 'name' | 'schema'>): FormTemplate {
  return {
    version: 1,
    kind: 'structured',
    category: 'history',
    scope: 'visit',
    numberSeries: null,
    pinned: false,
    appliesTo: {},
    status: 'active',
    body: null,
    ...overrides,
  }
}

export function responseFixture(overrides: Partial<FormResponse> & Pick<FormResponse, 'id' | 'templateId' | 'templateCode'>): FormResponse {
  return {
    patientId: 'patient-1',
    visitId: 'visit-1',
    carriedFromResponseId: null,
    data: {},
    status: 'draft',
    docNumber: null,
    renderedHtml: null,
    confidential: false,
    outcome: null,
    voidReason: null,
    updatedAt: '2026-12-02T10:00:00.000Z',
    finalizedAt: null,
    ...overrides,
  }
}

export function detailFixture(template: FormTemplate, response: Partial<FormResponse> & Pick<FormResponse, 'id'>): FormDetail {
  return {
    response: responseFixture({ templateId: template.id, templateCode: template.code, ...response }),
    template,
    carriedFrom: null,
  }
}
