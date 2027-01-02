import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { WRITTEN_BY_POSTING, baseUnit, companyAmount, inBaseUnit, itemCode, itemOf } from './costs.js';

/**
 * What an item costs now, one row for each item that has moved: kept so that a list and a page need no sum over the value ledger. The costing job makes the rows, and takes one before it values its item
 * (*How it is posted* in docs/stages/03/design.md). ⛔ An empty *Valued Through* means that nobody has valued the item yet: rule 88 then closes no accounts.
 */
export const ItemCost = ObjectSchema.create({
  name: 'erp_item_cost',
  label: 'Item Cost',
  pluralLabel: 'Item Costs',
  description: 'What each item costs, and what the stock of it is worth.',
  icon: 'coins',
  color: 'blue',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  nameField: 'name',
  highlightFields: ['item', 'average', 'value', 'quantity', 'cost_missing', 'not_worked_out', 'valued_through'],
  relatedLists: [{ list: 'erp_goods_without_cost', columns: ['ledger_date', 'source_document_number', 'source_line_number', 'quantity', 'reason'] }],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.item.code + ' · ' + record.item.name` },
    item: itemOf(),
    item_code: itemCode,
    quantity: inBaseUnit('Quantity', { inlineHelpText: 'What was in stock after the last day on which it moved.' }),
    unit: baseUnit,
    value: companyAmount('Value', { requiredPermissions: ['erp_see_costs'] }),
    // Never rounded in what is worked out: that takes value and quantity. This is to be read.
    average: {
      type: 'formula', label: 'Average Cost', returnType: 'number', requiredPermissions: ['erp_see_costs'], inlineHelpText: 'What one of the base unit costs, rounded to 5 decimals.',
      expression: F`has(record.quantity) && record.quantity != null && double(record.quantity) > 0.0 && has(record.value) && record.value != null ? round(double(record.value) / double(record.quantity) * 100000.0) / 100000.0 : null`,
    },
    // The average of the last day on which there was any, as a value and the quantity it is for (rule 78).
    last_value: companyAmount('Value of the Last Known Cost', { hidden: true, requiredPermissions: ['erp_see_costs'] }),
    last_quantity: inBaseUnit('Quantity of the Last Known Cost', { hidden: true }),
    // No where it is the average of nothing but goods that undo a movement and came in at zero because nothing told a cost. Empty on what an earlier version valued.
    last_tells_cost: { type: 'boolean', label: 'Last Known Cost Tells a Cost', hidden: true },
    last_known: {
      type: 'formula', label: 'Last Known Cost', returnType: 'number', requiredPermissions: ['erp_see_costs'], inlineHelpText: 'What one cost on the last day on which there was any. What comes in without a cost of its own takes it.',
      expression: F`has(record.last_quantity) && record.last_quantity != null && double(record.last_quantity) > 0.0 && has(record.last_value) && record.last_value != null ? round(double(record.last_value) / double(record.last_quantity) * 100000.0) / 100000.0 : null`,
    },
    cost_missing: { type: 'boolean', label: 'Cost Missing', defaultValue: false, inlineHelpText: 'Something of it came in without a cost.' },
    // The day on which the first of them came in: what is new later cannot have changed whether its cost is missing.
    missing_since: { type: 'date', label: 'Missing Since', hidden: true },
    valued_through: { type: 'datetime', label: 'Valued Through', inlineHelpText: 'Everything that was posted before is in these figures.' },
    // Taken before the job reads anything for the item, and written by nothing else: whether an exchange rate is new for an item that waits for one. ⛔ Not *updated at*, which others move too.
    looked_at: { type: 'datetime', label: 'Looked At', hidden: true },
    // Empty on what a version before rule 129 of docs/stages/04/design.md valued: it did not look for what a return from a work order had left at.
    orders_counted: { type: 'boolean', label: 'Work Orders Counted', hidden: true },
    // The same for rule 77 of docs/stages/03/design.md, *What goes back*: before, everything left at the average.
    returns_counted: { type: 'boolean', label: 'Returns Counted', hidden: true },
    // How many runs of the job ended while they were at this item, without a word. Only counted for an item with very many rows, and empty once it is valued.
    runs_ended: { type: 'number', label: 'Runs Ended at It', scale: 0, hidden: true },
    // ⛔ The same 2 as `RUNS` in src/logic/costs/waiting.ts: from then on the runs of the day leave it out.
    not_worked_out: {
      type: 'formula', label: 'Not Worked Out', returnType: 'boolean',
      inlineHelpText: 'The figures are not up to date: its cost could not be worked out. It is tried again every night. If it still says so tomorrow, ask an administrator to look for the item in Setup under Job Runs.',
      expression: F`has(record.runs_ended) && record.runs_ended != null && double(record.runs_ended) >= 2.0`,
    },
    // Since when what the item was worth to work orders has changed, and not all of them are worked out again. Empty when they are.
    orders_from: { type: 'datetime', label: 'Work Orders From', hidden: true },
    // Since when what was posted about the item is not in its margins yet. Empty when all of it is.
    margins_from: { type: 'datetime', label: 'Margins From', hidden: true },
  },
  indexes: [{ fields: ['item'], unique: 'organization' }, { fields: ['cost_missing'] }, { fields: ['valued_through'] }, { fields: ['margins_from'] }],
});
