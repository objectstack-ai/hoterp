import { ObjectSchema } from '@objectstack/spec/data';
import { atMostFiveDecimals } from './quantity.js';
import { place } from './maintenance-fields.js';
import { checkFields, limitFields, measuredValue } from './quality-fields.js';

const fixed = <T extends Record<string, object>>(fields: T) =>
  Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, { ...field, readonly: true }])) as { [K in keyof T]: T[K] & { readonly: true } };

/**
 * One row to fill in. Start copies the rows from the plan (rule 205), so nobody adds or deletes one, and a plan that is changed later changes nothing here. The
 * result of a measured row is the program's (rule 206).
 */
export const InspectionCheck = ObjectSchema.create({
  name: 'erp_inspection_check',
  label: 'Check',
  pluralLabel: 'Checks',
  description: 'One thing that was looked at or measured, and whether it is OK.',
  icon: 'list-checks',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'what',
  highlightFields: ['line_number', 'what', 'piece', 'value', 'result', 'note'],
  fieldGroups: [
    { key: 'check', label: 'Check', fields: ['inspection', 'line_number', 'what', 'kind', 'piece', 'how_to', 'how_to_picture', 'lowest', 'highest', 'unit', 'device_needed'] },
    { key: 'answer', label: 'Answer', fields: ['value', 'result', 'device', 'note', 'picture'] },
  ],
  fields: {
    inspection: {
      type: 'master_detail',
      label: 'Inspection',
      reference: 'erp_inspection',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Checks',
      // What, value and result are on a phone together. ⛔ No picture: what is typed while one is sent is lost in this table, so it is taken on the page of the row
      // (docs/stages/06-quality/trials.md).
      inlineColumns: [
        { name: 'what', width: 150 },
        { name: 'value', width: 90 },
        { name: 'result', width: 120 },
        { name: 'piece', width: 70 },
        { name: 'lowest', width: 90 },
        { name: 'highest', width: 90 },
        { name: 'unit', width: 80 },
        { name: 'device', width: 150, autofill: false },
        { name: 'note', width: 180 },
      ],
      relatedListTitle: 'Checks',
      relatedListColumns: ['line_number', 'what', 'piece', 'value', 'result', 'lowest', 'highest', 'unit', 'device_needed', 'device', 'note'],
    },
    ...place,
    ...fixed(checkFields),
    ...fixed(limitFields),
    piece: { type: 'number', label: 'Piece', scale: 0, readonly: true, inlineHelpText: 'Which of the pieces that are measured.' },
    device_needed: { type: 'boolean', label: 'Calibrated Device', readonly: true, defaultValue: false },
    how_to: { type: 'textarea', label: 'How to Do It', readonly: true, maxLength: 5000 },
    how_to_picture: { type: 'image', label: 'What to Look At', readonly: true },
    value: measuredValue,
    result: {
      type: 'select',
      label: 'Result',
      options: [
        { value: 'ok', label: 'OK', color: 'green' },
        { value: 'not_ok', label: 'Not OK', color: 'red' },
        { value: 'does_not_apply', label: 'Does Not Apply', color: 'gray' },
      ],
      inlineHelpText: 'What was measured gets its result from the limits.',
    },
    device: {
      type: 'lookup',
      label: 'Measured With',
      reference: 'erp_equipment',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
    },
    note: { type: 'text', label: 'Note', maxLength: 1000, inlineHelpText: 'Needed for what is not OK.' },
    picture: { type: 'image', label: 'Picture' },
  },
  validations: [atMostFiveDecimals('value', 'The value of {{ record.what }}')],
  indexes: [{ fields: ['inspection', 'position'] }, { fields: ['device'] }],
});
