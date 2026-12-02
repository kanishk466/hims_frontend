// Copied verbatim from hims-server src/opd/forms/seeds/cert_sick_leave.json. Update together with that seed.
import type { FormSchema } from '@/lib/forms/formSchema'

export const sickLeaveSeed = {
  "body": "<p>This is to certify that {{patient.name}}, aged {{patient.age}}, residing at {{patient.address}}, was suffering from {{f.diagnosis}} and was advised rest from {{f.leaveFrom}} to {{f.leaveTo}} ({{f.days}} days).</p><p>{{patient.heShe}} is fit to resume duty from {{f.resumeOn}}.</p><p>Advice: {{f.advice}}</p><p>{{doctor.name}}<br>{{doctor.qualification}}<br>Reg. No. {{doctor.registrationNo}}, {{doctor.council}}</p><p>Ref: {{doc.number}} · Date: {{doc.date}}</p>",
  "schema": {
    "sections": [
      {
        "key": "leave",
        "title": "Sick leave",
        "fields": [
          {
            "key": "diagnosis",
            "label": "Diagnosis",
            "type": "text",
            "required": true,
            "prefill": "note.diagnosis.final"
          },
          {
            "key": "leaveFrom",
            "label": "Leave from",
            "type": "date",
            "required": true
          },
          {
            "key": "leaveTo",
            "label": "Leave to",
            "type": "date",
            "required": true
          },
          {
            "key": "days",
            "label": "Days",
            "type": "computed",
            "fn": "daysBetweenInclusive",
            "args": [
              "leaveFrom",
              "leaveTo"
            ]
          },
          {
            "key": "resumeOn",
            "label": "Resume on",
            "type": "computed",
            "fn": "addDays",
            "args": [
              "leaveTo",
              "1"
            ]
          },
          {
            "key": "advice",
            "label": "Advice",
            "type": "select",
            "options": [
              {
                "value": "Complete rest",
                "label": "Complete rest"
              },
              {
                "value": "Light duty",
                "label": "Light duty"
              }
            ]
          },
          {
            "key": "backdateReason",
            "label": "Backdate reason",
            "type": "text"
          }
        ]
      }
    ]
  }
} as unknown as { body: string; schema: FormSchema }
