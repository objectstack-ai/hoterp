import { ObjectSchema } from '@objectstack/spec/data';
import { FOR_WHO_SEES_COSTS, WRITTEN_BY_POSTING, baseUnit, companyAmount, inBaseUnit } from './costs.js';

/**
 * What work orders cost and no goods carry: rule 132 of docs/stages/04/design.md, with what stands beside it (rules 131 and 133). The costing job writes the rows when it works out an order or values an item, changes them when
 * the cost does, and takes one away as soon as nothing is left of it.
 */
export const ProductionLoss = ObjectSchema.create({
  name: 'erp_production_loss',
  label: 'Loss in Production',
  pluralLabel: 'Losses in Production',
  description: 'What work orders cost that is in no goods.',
  icon: 'flame',
  color: 'orange',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  nameField: 'source_document_number',
  highlightFields: ['loss_date', 'order_number', 'kind', 'amount', 'item', 'quantity', 'source_document_number'],
  searchableFields: ['order_number', 'source_document_number'],
  fields: {
    loss_date: { type: 'date', label: 'Date', required: true },
    kind: {
      type: 'select',
      label: 'Kind',
      required: true,
      options: [
        { value: 'nothing_made', label: 'Nothing Was Made', color: 'red' },
        { value: 'used_again', label: 'Used What It Had Made', color: 'orange' },
        { value: 'reversed', label: 'Left by a Reversal', color: 'gray' },
        { value: 'taken_off', label: 'Taken Off', color: 'purple' },
        { value: 'at_no_cost', label: 'Went Out at Zero', color: 'blue' },
      ],
    },
    work_order: { type: 'lookup', label: 'Work Order', reference: 'erp_work_order', required: true, deleteBehavior: 'cascade' },
    // Kept here too: who sees costs may not read work orders, as Accounts.
    order_number: { type: 'text', label: 'Work Order Number', required: true, maxLength: 100 },
    amount: companyAmount('Amount', { ...FOR_WHO_SEES_COSTS, required: true, inlineHelpText: "In the company's own currency. Below zero for a gain." }),
    item: { type: 'lookup', label: 'Item', reference: 'erp_item', deleteBehavior: 'restrict', descriptionField: 'code', relatedList: false },
    quantity: inBaseUnit('Quantity', { inlineHelpText: 'How many of the item were used at zero.' }),
    unit: baseUnit,
    // Of what an item leaves: the line that used it.
    stock_ledger: { type: 'lookup', label: 'Ledger Row', reference: 'erp_stock_ledger', deleteBehavior: 'restrict', relatedList: false },
    // The order that was finished, or the document that was reversed or used the goods. The name of its object is hidden as in the value ledger.
    source_object: { type: 'text', label: 'Source Object', required: true, hidden: true, maxLength: 100 },
    source_record: { type: 'text', label: 'Source Record', required: true, maxLength: 100, referenceVia: 'source_object' },
    source_document_number: { type: 'text', label: 'Document', required: true, maxLength: 100 },
  },
  indexes: [{ fields: ['work_order'] }, { fields: ['item', 'loss_date'] }, { fields: ['loss_date'] }],
});
