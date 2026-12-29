import { defineDataset } from '@objectstack/spec/ui';
import { IN, KINDS, OUT, anyOf } from './stock-kinds.js';

/** Part 7A of docs/stages/07/design.md. On every line at start + in + moved in - out - moved out = at end (rules 301 and 304), so whatever counts as out has the opposite sign here. */
const QUANTITY = { aggregate: 'sum', field: 'quantity', format: '0,0.[00000]' } as const;
const VALUE = { aggregate: 'sum', field: 'amount', format: '0,0.00' } as const;

export const StockSummaryDataset = defineDataset({
  name: 'erp_stock_summary',
  label: 'Stock Summary',
  object: 'erp_stock_ledger',
  include: ['item'],
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item that moved.', synonyms: ['product', 'article'] },
    { name: 'item_code', field: 'item.code', type: 'string', label: 'Item Code', description: 'The code of the item that moved.', synonyms: ['article number'] },
    { name: 'item_group', field: 'item.item_group', type: 'lookup', label: 'Group', description: 'The group that the item is in.', synonyms: ['category'] },
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where it moved.', synonyms: ['location', 'store'] },
    { name: 'batch', field: 'batch', type: 'lookup', label: 'Batch', description: 'The batch that moved. Empty for an item without batches.', synonyms: ['lot'] },
    { name: 'unit', field: 'unit', type: 'string', label: 'Unit', description: "The item's base unit.", synonyms: ['unit of measure'] },
    { name: 'ledger_date', field: 'ledger_date', type: 'date', label: 'Date', description: 'The day of the document.', synonyms: ['day'] },
  ],
  measures: [
    { ...QUANTITY, name: 'at_start', balance: { at: 'start' }, label: 'At Start', description: 'What was there before the first day of the period.', synonyms: ['opening stock', 'opening balance'] },
    { ...QUANTITY, name: 'bought', filter: anyOf(KINDS.bought), label: 'Bought', description: 'What was bought, less what went back to suppliers.', synonyms: ['purchased', 'received'] },
    { ...QUANTITY, name: 'made', filter: anyOf(KINDS.made), label: 'Made', description: 'What was made.', synonyms: ['produced', 'manufactured'] },
    { ...QUANTITY, name: 'other_in', filter: anyOf(KINDS.other_in), label: 'Other In', description: 'Opening stock, what was found or brought back, other receipts, and counts that found more.', synonyms: ['other receipts'] },
    { ...QUANTITY, name: 'sold', filter: anyOf(KINDS.sold), reverseSign: true, label: 'Sold', description: 'What was sold, less what customers returned.', synonyms: ['delivered', 'sales'] },
    { ...QUANTITY, name: 'used_in_making', filter: anyOf(KINDS.used_in_making), reverseSign: true, label: 'Used in Making', description: 'What work orders used, less what came back from them.', synonyms: ['consumed', 'materials used'] },
    { ...QUANTITY, name: 'other_out', filter: anyOf(KINDS.other_out), reverseSign: true, label: 'Other Out', description: 'Own use, samples, scrap, other issues, and counts that found less.', synonyms: ['other issues'] },
    { ...QUANTITY, name: 'moved_in', filter: anyOf(KINDS.moved_in), label: 'Moved In', description: 'What transfers brought into the warehouse.', synonyms: ['transferred in'] },
    { ...QUANTITY, name: 'moved_out', filter: anyOf(KINDS.moved_out), reverseSign: true, label: 'Moved Out', description: 'What transfers took out of the warehouse.', synonyms: ['transferred out'] },
    { ...QUANTITY, name: 'at_end', balance: { at: 'end' }, label: 'At End', description: 'What was there at the end of the last day of the period.', synonyms: ['closing stock', 'closing balance'] },
  ],
});

/** Rule 303: a value row counts under the kind of the row of the stock ledger that it values, whatever brought it. */
const valued = (conditions: Parameters<typeof anyOf>[0]) => anyOf(conditions.map((condition) => Object.fromEntries(Object.entries(condition).map(([field, asked]) => [`stock_ledger.${field}`, asked]))));

/** Rule 307: the quantities come from the value ledger too, so that quantity and value of a line speak of the same goods. */
export const StockSummaryAtCostDataset = defineDataset({
  name: 'erp_stock_summary_at_cost',
  label: 'Stock Summary at Cost',
  object: 'erp_value_ledger',
  include: ['item', 'stock_ledger'],
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item that the value is of.', synonyms: ['product', 'article'] },
    { name: 'item_code', field: 'item.code', type: 'string', label: 'Item Code', description: 'The code of the item.', synonyms: ['article number'] },
    { name: 'item_group', field: 'item.item_group', type: 'lookup', label: 'Group', description: 'The group that the item is in.', synonyms: ['category'] },
    { name: 'unit', field: 'unit', type: 'string', label: 'Unit', description: "The item's base unit.", synonyms: ['unit of measure'] },
    { name: 'value_date', field: 'value_date', type: 'date', label: 'Date', description: 'The day from which the amount counts.', synonyms: ['day'] },
  ],
  measures: [
    { ...QUANTITY, name: 'quantity_at_start', balance: { at: 'start' }, label: 'At Start', description: 'The quantity before the first day of the period.', synonyms: ['opening quantity'] },
    { ...VALUE, name: 'value_at_start', balance: { at: 'start' }, label: 'Value at Start', description: 'What the stock was worth before the first day of the period.', synonyms: ['opening value'] },
    { ...QUANTITY, name: 'quantity_in', filter: valued(IN), label: 'In', description: 'What came in, less what of it was taken back. Transfers are not in it.', synonyms: ['received'] },
    { ...VALUE, name: 'value_in', filter: valued(IN), label: 'Value In', description: 'What the goods that came in cost, with freight and duty, and what later bills changed about it.', synonyms: ['value received'] },
    { ...QUANTITY, name: 'quantity_out', filter: valued(OUT), reverseSign: true, label: 'Out', description: 'What went out, less what of it came back. Transfers are not in it.', synonyms: ['issued'] },
    { ...VALUE, name: 'value_out', filter: valued(OUT), reverseSign: true, label: 'Value Out', description: 'What the goods that went out cost.', synonyms: ['value issued', 'cost of goods'] },
    { ...QUANTITY, name: 'quantity_at_end', balance: { at: 'end' }, label: 'At End', description: 'The quantity at the end of the last day of the period.', synonyms: ['closing quantity'] },
    { ...VALUE, name: 'value_at_end', balance: { at: 'end' }, label: 'Value at End', description: 'What the stock was worth at the end of the last day of the period.', synonyms: ['closing value'] },
  ],
});
