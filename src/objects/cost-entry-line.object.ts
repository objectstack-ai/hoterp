import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { companyAmount } from './costs.js';
import { MADE_ON_ITS_DOCUMENT } from './lines.js';
import { atMostFiveDecimals, PRICE } from './quantity.js';

const posted = [{ field: 'base_quantity', operator: 'gt' as const, value: 0 }];
const goods = (label: string, reference: string, inlineHelpText: string, more: Record<string, unknown> = {}) =>
  ({ type: 'lookup' as const, label, reference, deleteBehavior: 'restrict' as const, descriptionField: 'item', inlineHelpText, ...more });

/** The goods that a cost entry is about: one line of a receipt for an order, of a stock movement that brought goods in, or, to set a cost, of a count. */
export const CostEntryLine = ObjectSchema.create({
  name: 'erp_cost_entry_line',
  label: 'Line of a Cost Entry',
  pluralLabel: 'Lines of Cost Entries',
  description: 'Goods that came in, and what a cost entry gives them.',
  icon: 'list',
  color: 'pink',
  sharingModel: 'controlled_by_parent',
  ...MADE_ON_ITS_DOCUMENT,
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'receipt_line', 'movement_line', 'unit_cost', 'share'],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.cost_entry.entry_number + ' · ' + string(record.line_number)` },
    cost_entry: { type: 'master_detail', label: 'Cost Entry', reference: 'erp_cost_entry', required: true, deleteBehavior: 'cascade' },
    // The line hook writes it: nobody sets a number, so none is there twice.
    line_number: { type: 'number', label: 'Line', scale: 0, readonly: true },
    receipt_line: goods('Receipt Line', 'erp_purchase_receipt_line', 'Goods that were received for an order.', { lookupFilters: posted }),
    movement_line: goods('Movement Line', 'erp_stock_movement_line', 'Goods that a stock movement brought in.', { lookupFilters: posted }),
    count_line: goods('Count Line', 'erp_stock_count_line', 'Goods that were found in a count. Only to set a cost.'),
    // Of an added cost for a conversion. Only Post writes such lines.
    conversion_line: { type: 'lookup', label: 'Conversion Line', reference: 'erp_conversion_line', readonly: true, deleteBehavior: 'restrict', descriptionField: 'item' },
    // On a draft, from the line that it names: the line hook writes it. Post writes the item that came in, from the stock ledger.
    item: { type: 'lookup', label: 'Item', reference: 'erp_item', readonly: true, deleteBehavior: 'restrict', descriptionField: 'code' },
    item_code: { type: 'formula', label: 'Item Code', returnType: 'text', expression: F`record.?item.?code.orValue(null)` },
    unit_cost: { ...PRICE, label: 'Cost per Base Unit', requiredPermissions: ['erp_see_costs'], inlineHelpText: "To set a cost: what one of the item's base unit cost, in the company's own currency." },
    share: companyAmount('Share', { readonly: true, requiredPermissions: ['erp_see_costs'], inlineHelpText: 'Of an added cost: the part that these goods got when it was posted.' }),
    // Rule 76. Whoever posts the return, or takes it back, writes it.
    goods_gone: { type: 'boolean', label: 'Goods Are Gone', defaultValue: false, readonly: true, inlineHelpText: 'Of an added cost: all of these goods were sent back or reversed, so the cost was taken off again.' },
  },
  validations: [atMostFiveDecimals('unit_cost', 'Line {{ record.line_number }}: the cost')],
  indexes: [{ fields: ['cost_entry', 'line_number'] }, { fields: ['receipt_line'] }, { fields: ['movement_line'] }, { fields: ['count_line'] }, { fields: ['conversion_line'] }, { fields: ['goods_gone'] }],
});
