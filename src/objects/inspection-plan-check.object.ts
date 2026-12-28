import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { place } from './maintenance-fields.js';
import { checkFields, limitFields, limitValidations } from './quality-fields.js';

const MEASURED = P`has(record.kind) && record.kind == 'measured'`;

/** The limits that need nothing but the check are here. Those for all checks of a plan together are rule 201's hook. */
export const InspectionPlanCheck = ObjectSchema.create({
  name: 'erp_inspection_plan_check',
  label: 'Check of a Plan',
  pluralLabel: 'Checks of Plans',
  description: 'One thing to look at or to measure.',
  icon: 'list-checks',
  color: 'green',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'what',
  highlightFields: ['line_number', 'what', 'kind', 'lowest', 'highest', 'unit', 'pieces'],
  fields: {
    inspection_plan: {
      type: 'master_detail',
      label: 'Plan',
      reference: 'erp_inspection_plan',
      required: true,
      deleteBehavior: 'cascade',
    },
    ...place,
    ...checkFields,
    ...limitFields,
    pieces: { type: 'number', label: 'Pieces', scale: 0, min: 1, max: 20, defaultValue: 1, visibleWhen: MEASURED, inlineHelpText: 'How many pieces to measure. Each gets a row of its own.' },
    device_needed: {
      type: 'boolean', label: 'Calibrated Device', defaultValue: false, visibleWhen: MEASURED, inlineHelpText: 'Only for what is measured. The value is entered with the device it was measured with, and its calibration must not be overdue.',
    },
    how_to: { type: 'textarea', label: 'How to Do It', maxLength: 5000 },
    picture: { type: 'image', label: 'Picture' },
  },
  validations: limitValidations,
  indexes: [{ fields: ['inspection_plan', 'position'] }],
});
