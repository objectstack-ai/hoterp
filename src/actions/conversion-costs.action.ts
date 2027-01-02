import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { addCostToConversion } from '../logic/conversions/add-cost.js';
import { conversionCosts } from '../logic/costs/conversion-costs.js';
import { whatAConversionIsWorth } from '../logic/costs/what-a-conversion-is-worth.js';
import { refusals } from '../posting/refusals.js';

/** What a conversion costs: rules 368 and 372 of docs/stages/07/design.md, and *Screens* there. A label says what is wrong, because a body has no word for it in the language of the reader. */
const table = (path: string, label: string, columns: Record<string, string>) => ({
  path, label, format: 'table' as const, columns: Object.entries(columns).map(([name, title]) => ({ path: name, label: title })),
});

export const AddCostToConversion = defineAction({
  objectName: 'erp_conversion',
  name: 'erp_add_cost_to_conversion',
  label: 'Add Cost',
  icon: 'circle-plus',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.status == 'posted'`,
  description: 'Makes a draft cost entry for work or a bill that belongs to this conversion. What came in gets the amount, shared as the cost of the conversion is.',
  successMessage: '{{ result.entry_number }} is a new draft. Enter the amount or the line of the bill, and post it.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_cost_entry/record/${result.id}' },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'CONVERSION_NOT_IN_FORCE'),
  handler: addCostToConversion,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

const SIDE = { line: 'Line', item: 'Item', batch: 'Batch', quantity: 'Quantity' };
export const WhatAConversionIsWorth = defineAction({
  objectName: 'erp_conversion',
  name: 'erp_what_a_conversion_is_worth',
  label: 'What It Is Worth',
  icon: 'coins',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_see_stock_value'],
  visible: P`record.status != 'draft'`,
  description: 'Shows what went out was worth, and at what each line came in.',
  resultDialog: {
    title: 'What It Is Worth',
    description: "In the company's own currency. What went out leaves at the average of its day, and what came in shares that. A bill that comes later changes both.",
    acknowledge: 'Close',
    fields: [
      { path: 'not_valued', label: 'Not Worked Out Yet. Look Again in Some Minutes', format: 'text' },
      { path: 'not_known', label: 'Cost Not Known: These Items Were Converted Into Each Other, and Nothing Was Left of Them', format: 'text' },
      { path: 'stays', label: 'This Conversion Was Reversed: What Came In Stays at What It Was Worth', format: 'text' },
      { path: 'went_out', label: 'Went Out', format: 'text' },
      { path: 'came_in', label: 'Came In', format: 'text' },
      table('out', 'Out', { ...SIDE, value: 'Value', each: 'Cost of One' }),
      table('in', 'In', { ...SIDE, value: 'Value', extra: 'Added Cost', each: 'Cost of One' }),
    ],
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOT_POSTED'),
  handler: whatAConversionIsWorth,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});

const LINE = { conversion: 'Conversion', date: 'Date', item: 'Item', quantity: 'Quantity' };
export const ConversionCosts = defineAction({
  objectName: 'erp_conversion',
  name: 'erp_conversion_costs',
  label: 'Conversion Costs',
  icon: 'scale',
  type: 'script',
  locations: ['list'],
  requiredPermissions: ['erp_see_stock_value'],
  visible: P`current_user.can('erp_value_ledger', 'read')`,
  description: 'Compares what goods came in at with what they were worth the day before, to find slips.',
  submitText: 'Show',
  params: [
    { name: 'from_date', label: 'From', type: 'date', helpText: 'Leave empty for the first day of the month.' },
    { name: 'to_date', label: 'To', type: 'date', helpText: 'Leave empty for today.' },
    { name: 'item', label: 'Item', type: 'lookup', reference: 'erp_item', helpText: 'Shows every line of this item that came in. Empty shows all items, and the first 200 lines of each table.' },
  ],
  resultDialog: {
    title: 'Conversion Costs',
    description:
      "The cost of one base unit, in the company's own currency, with added costs and later bills. Before is what the item was worth at the end of the day before the conversion. The lines that are furthest off come first. Conversions that were reversed are left out.",
    acknowledge: 'Close',
    fields: [
      { path: 'period', label: 'Period', format: 'text' },
      { path: 'not_valued', label: 'Lines Not Worked Out Yet', format: 'text' },
      table('compared', 'Items That Had a Cost Before', { ...LINE, worth_before: 'Worth Before', came_in_at: 'Came In At', times_before: 'Times Before', line: 'Line' }),
      { path: 'more_compared', label: 'More Lines of Items That Had a Cost Before', format: 'text' },
      table('others', 'Items Without a Cost Before', { ...LINE, came_in_at: 'Came In At', worth: 'Value', line: 'Line' }),
      { path: 'more_others', label: 'More Lines of Items Without a Cost Before', format: 'text' },
    ],
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'PERIOD_BACKWARDS'),
  handler: conversionCosts,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});
