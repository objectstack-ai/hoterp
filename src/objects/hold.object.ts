import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { HOLD_REASONS } from './hold-reasons.js';
import { goods, goodsQuantity, KEPT_BY_THE_SYSTEM, madeAt, source, whereTheyStand } from './quality-fields.js';

/**
 * Goods or pieces that nobody may use until somebody has decided what becomes of them. Finish and *Hold Goods* make it, and nobody deletes it. Cause and what
 * is changed can be written at any time, also when it is decided: so it has no closed states, and what is not for a person is `readonly`.
 */
export const Hold = ObjectSchema.create({
  name: 'erp_hold',
  label: 'Held Goods',
  pluralLabel: 'Held Goods',
  description: 'Goods that are not OK or were put aside, and what was decided about them.',
  icon: 'octagon-pause',
  color: 'pink',
  ...KEPT_BY_THE_SYSTEM,
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'hold_number',
  stageField: false,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['hold_number', 'item', 'left_quantity', 'what_is_wrong', 'where_they_stand', 'warehouse', 'batch', 'status'],
  searchableFields: ['hold_number', 'what_is_wrong', 'source_document_number'],
  relatedLists: [
    { list: 'erp_hold_decision', columns: ['decision', 'quantity', 'decided_on', 'decided_by', 'note', 'document_number', 'inspection', 'taken_back'] },
    { list: 'erp_inspection', label: 'Second Inspections' },
  ],
  enable: { files: true, clone: false },
  fieldGroups: [
    {
      key: 'goods',
      label: 'Held Goods',
      fields: ['hold_number', 'status', 'kind', 'item', 'quantity', 'left_quantity', 'not_ok_quantity', 'warehouse', 'batch', 'shelf', 'reason', 'what_is_wrong', 'pictures', 'where_they_stand', 'responsible'],
    },
    { key: 'cause', label: 'Cause', fields: ['cause', 'what_we_change'] },
    { key: 'origin', label: 'Origin', fields: ['inspection', 'source_document_number', 'source_line_number', 'source_line', 'supplier', 'work_order', 'operation'] },
  ],
  fields: {
    hold_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'HG-{000000}' },
    status: {
      type: 'select',
      label: 'Status',
      readonly: true,
      defaultValue: 'open',
      options: [
        { value: 'open', label: 'Open', color: 'red' },
        { value: 'decided', label: 'Decided', color: 'green' },
        { value: 'cancelled', label: 'Cancelled', color: 'gray' },
      ],
    },
    kind: {
      type: 'select',
      label: 'Kind',
      required: true,
      readonly: true,
      defaultValue: 'goods',
      options: [
        { value: 'goods', label: 'Goods in Stock', color: 'blue' },
        { value: 'pieces', label: 'Pieces at an Operation', color: 'purple' },
      ],
    },
    ...goods,
    quantity: { ...goodsQuantity('Quantity'), required: true },
    left_quantity: goodsQuantity('Left', 'What nobody has decided about yet.'),
    // Rule 219, for the list of reasons: what is held, less what was good after all.
    not_ok_quantity: goodsQuantity('Not OK in the End', 'What was held, less what turned out to be good after all.'),
    inspection: { type: 'lookup', label: 'Inspection', reference: 'erp_inspection', readonly: true, deleteBehavior: 'restrict' },
    ...madeAt,
    ...source,
    reason: { type: 'select', label: 'Reason', required: true, readonly: true, options: HOLD_REASONS },
    what_is_wrong: { type: 'textarea', label: 'What Is Wrong', readonly: true, maxLength: 5000 },
    pictures: { type: 'image', label: 'Pictures', multiple: true, readonly: true },
    where_they_stand: { ...whereTheyStand, readonly: true },
    responsible: { type: 'user', label: 'Responsible', reference: 'sys_user', readonly: true, deleteBehavior: 'set_null', inlineHelpText: 'Who was told, and whom to ask.' },
    cause: { type: 'textarea', label: 'Cause', maxLength: 5000, inlineHelpText: 'Why it happened.' },
    what_we_change: { type: 'textarea', label: 'What We Change', maxLength: 5000, inlineHelpText: 'So that it does not happen again.' },
    // Rule 220: what the notice says, in the language of the company. The flow writes both (src/flows/hold-notice.flow.ts).
    notice_title: { type: 'text', label: 'Title of the Notice', readonly: true, hidden: true, maxLength: 500 },
    notice_message: { type: 'textarea', label: 'Text of the Notice', readonly: true, hidden: true },
  },
  // Rule 389 of docs/stages/07/design.md. *Move* says so in words of its own; this holds for whatever writes a hold.
  validations: [
    {
      name: 'erp_shelf_of_hold',
      type: 'script',
      condition: P`record.shelf != null && (record.status == 'decided' || record.kind == 'pieces')`,
      message: '{{ record.hold_number }} is decided or about pieces at an operation, so it names no shelf.',
    },
  ],
  indexes: [
    { fields: ['status', 'hold_number'] }, // Held Goods
    { fields: ['item', 'warehouse', 'status'] }, // who holds these goods (rule 204)
    { fields: ['source_record'] }, // reversing (rule 216)
    { fields: ['inspection'] },
    { fields: ['batch'] },
    { fields: ['work_order', 'status'] }, // pieces that are held at an operation (rule 211)
  ],
});
