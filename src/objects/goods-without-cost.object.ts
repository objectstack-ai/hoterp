import { ObjectSchema } from '@objectstack/spec/data';
import { WRITTEN_BY_POSTING, baseUnit, inBaseUnit, itemCode, itemOf } from './costs.js';
import { OTHER_REASON, RECEIPT_REASONS, LEDGER_ONLY_REASONS } from './stock-reasons.js';

/**
 * What is behind *Costs missing* of an item: each row of the stock ledger with which goods came in that nobody knows a cost of (rule 78 of docs/stages/03/design.md). The costing job writes them when it values
 * the item, and takes one away as soon as the goods have a cost.
 */
export const GoodsWithoutCost = ObjectSchema.create({
  name: 'erp_goods_without_cost',
  label: 'Goods Without a Cost',
  pluralLabel: 'Goods Without a Cost',
  description: 'Goods that came in and have no cost yet.',
  icon: 'circle-help',
  color: 'blue',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  nameField: 'source_document_number',
  highlightFields: ['ledger_date', 'item', 'quantity', 'reason', 'source_document_number', 'source_line_number'],
  searchableFields: ['source_document_number'],
  fields: {
    item_cost: { type: 'lookup', label: 'Item Cost', reference: 'erp_item_cost', required: true, deleteBehavior: 'cascade' },
    item: itemOf({ relatedList: false }),
    item_code: itemCode,
    ledger_date: { type: 'date', label: 'Date', required: true, inlineHelpText: 'The day on which they came in.' },
    quantity: inBaseUnit('Quantity', { required: true, inlineHelpText: 'What is still here of them, or was used. What went back to the supplier needs no cost.' }),
    unit: { ...baseUnit, required: true },
    reason: { type: 'select', label: 'Reason', options: [...RECEIPT_REASONS, OTHER_REASON, ...LEDGER_ONLY_REASONS] },
    stock_ledger: { type: 'lookup', label: 'Ledger Row', reference: 'erp_stock_ledger', required: true, deleteBehavior: 'restrict' },
    // The document that brought them, as in the stock ledger. The name of its object is hidden as in the value ledger.
    source_object: { type: 'text', label: 'Source Object', required: true, hidden: true, maxLength: 100 },
    source_record: { type: 'text', label: 'Source Record', required: true, maxLength: 100, referenceVia: 'source_object' },
    source_line_number: { type: 'number', label: 'Line', required: true, scale: 0 },
    source_document_number: { type: 'text', label: 'Document', required: true, maxLength: 100 },
  },
  indexes: [{ fields: ['stock_ledger'], unique: 'organization' }, { fields: ['item_cost', 'ledger_date'] }, { fields: ['item'] }],
});
