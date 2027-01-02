import { definePage } from '@objectstack/spec/ui';
import { Inspection } from '../objects/inspection.object.js';
import { linesByState, linesToRead } from './lines.js';
import { OWN_FIELDS, ownFieldsOf } from './own-fields.js';

/** The title of the checks, here and on the inspection sheet. */
export const CHECKS = { en: 'Checks', 'zh-Hans': '检验项目' };

const details = (...sections: { group: string }[]) => ({ type: 'record:details' as const, properties: { sections } });

/** The page of a plan or an inspection is the platform's, except that Edit opens a form over it: see `linesToRead`. So nobody presses Finish while a value is not saved. */
export const InspectionPlanPage = definePage({
  name: 'erp_inspection_plan',
  label: 'Inspection Plan',
  type: 'record',
  object: 'erp_inspection_plan',
  kind: 'slotted',
  isDefault: true,
  slots: {
    details: [
      details({ group: 'plan' }, OWN_FIELDS),
      linesToRead({
        objectName: 'erp_inspection_plan_check',
        relationshipField: 'inspection_plan',
        columns: ['line_number', 'what', 'lowest', 'highest', 'unit', 'pieces', 'device_needed', 'kind', 'picture'],
        title: CHECKS,
        sortBy: 'position', // the number of the line is a formula
      }),
    ],
  },
});

/**
 * The checks are filled in on the form that Fill In opens (src/actions/inspections.action.ts), one below the other. How to do one is on its own page, which a tap on its row
 * opens, and so is the picture of what is not OK: ⛔ not a column of the form, which loses what is typed while a picture is sent (docs/stages/06-quality/trials.md).
 */
export const InspectionPage = definePage({
  name: 'erp_inspection',
  label: 'Inspection',
  type: 'record',
  object: 'erp_inspection',
  kind: 'slotted',
  isDefault: true,
  slots: {
    details: [
      details({ group: 'inspection' }),
      // A phone shows the first four. Who measures needs the device, and who reads what was found needs the note.
      ...linesByState({ objectName: 'erp_inspection_check', relationshipField: 'inspection', title: CHECKS, sortBy: 'position' }, [
        { when: "record.status in ['open', 'in_progress']", columns: ['what', 'piece', 'value', 'result', 'lowest', 'highest', 'unit', 'device', 'note', 'how_to_picture', 'picture'] },
        { when: "!(record.status in ['open', 'in_progress'])", columns: ['what', 'piece', 'value', 'result', 'note', 'lowest', 'highest', 'unit', 'device', 'how_to_picture', 'picture'] },
      ]),
      details({ group: 'result' }),
      details({ group: 'origin' }),
      ownFieldsOf(Inspection),
    ],
  },
});

/** Rule 215: whoever opens a blocked batch reads it before anything else. */
export const BatchPage = definePage({
  name: 'erp_batch',
  label: 'Batch',
  type: 'record',
  object: 'erp_batch',
  kind: 'slotted',
  isDefault: true,
  slots: {
    alerts: [
      {
        type: 'record:alert',
        properties: {
          severity: 'error',
          title: { en: 'This batch is blocked', 'zh-Hans': '批次已冻结' },
          body: { en: 'It can only be scrapped or returned to the supplier.', 'zh-Hans': '只能报废或退回供应商。' },
          visible: 'record.blocked_since != null',
        },
      },
    ],
  },
});
