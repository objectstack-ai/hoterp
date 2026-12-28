import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { cameInWith, goodsQuantity } from './quality-fields.js';

/** What was decided about held goods. The decisions write it, and the reversal of what one of them made marks it as taken back. Nobody else ever writes it. */
export const HoldDecision = ObjectSchema.create({
  name: 'erp_hold_decision',
  label: 'Decision',
  pluralLabel: 'Decisions',
  description: 'What became of held goods, how many of them, and who said so.',
  icon: 'gavel',
  color: 'pink',
  managedBy: 'engine-owned',
  sharingModel: 'public_read',
  ownership: 'none',
  enable: { activities: false, feeds: false },
  nameField: 'name',
  highlightFields: ['hold', 'decided_on', 'decision', 'quantity', 'decided_by', 'document_number', 'taken_back'],
  fields: {
    // A phone writes the title of a card as it is stored, so the decision itself is no name. Nor does the name read the held goods: under them, the phone would take the first column in its place.
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.decided_by.name` },
    hold: {
      type: 'lookup',
      label: 'Held Goods',
      reference: 'erp_hold',
      required: true,
      deleteBehavior: 'restrict',
    },
    decided_on: { type: 'date', label: 'Date', required: true },
    decision: {
      type: 'select',
      label: 'Decision',
      required: true,
      options: [
        { value: 'good_after_all', label: 'Good after All', color: 'green' },
        { value: 'use_as_is', label: 'Use as Is', color: 'yellow' },
        { value: 'inspect_again', label: 'Inspect Again', color: 'blue' },
        { value: 'scrap', label: 'Scrap', color: 'red' },
        { value: 'return_to_supplier', label: 'Return to Supplier', color: 'orange' },
        { value: 'rework', label: 'Rework', color: 'purple' },
      ],
    },
    quantity: { ...goodsQuantity('Quantity'), required: true, readonly: undefined },
    unit: { type: 'text', label: 'Unit', required: true, hidden: true },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    decided_by: { type: 'user', label: 'Decided By', reference: 'sys_user', required: true },
    // What it made: a posted issue, a return or an issue of materials, or the inspection. The document is an object and a record, as in the ledger.
    document_object: { type: 'text', label: 'Document Object', hidden: true, maxLength: 100 },
    document_record: { type: 'text', label: 'Document Record', hidden: true, maxLength: 100, referenceVia: 'document_object' },
    document_number: { type: 'text', label: 'Document', maxLength: 100 },
    inspection: { type: 'lookup', label: 'Second Inspection', reference: 'erp_inspection', deleteBehavior: 'restrict', relatedList: false },
    ledger_row: { ...cameInWith, readonly: undefined },
    taken_back: { type: 'boolean', label: 'Taken Back', defaultValue: false },
  },
  indexes: [{ fields: ['hold'] }, { fields: ['document_record'] }],
});
