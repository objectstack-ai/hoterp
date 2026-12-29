import { defineAction } from '@objectstack/spec/ui';
import { whatItCosts } from '../logic/costs/what-it-costs.js';
import { refusals } from '../posting/refusals.js';

/** A label says what is wrong, because a body has no word for it in the language of the reader. */
const table = (path: string, label: string, columns: Record<string, string>) => ({
  path, label, format: 'table' as const, columns: Object.entries(columns).map(([name, title]) => ({ path: name, label: title })),
});

export const WhatItCosts = defineAction({
  name: 'erp_what_it_costs',
  label: 'Where and at Which Cost',
  objectName: 'erp_item_cost',
  icon: 'coins',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_see_costs'],
  description: 'Shows what is worth how much in each warehouse, and what came in last at which cost.',
  resultDialog: {
    title: 'Where and at Which Cost',
    description:
      "In the company's own currency, and in the base unit of the item. The value of the item is shared over the warehouses by what is there. The last 50 receipts are listed, without those that were reversed. An expected cost is the one of the order, until the supplier's bill comes or the work order is finished.",
    acknowledge: 'Close',
    fields: [
      { path: 'off_since', label: 'Scheduled Work Is Off, So Costs Are Not Up to Date. It Last Ran', format: 'datetime' },
      { path: 'never_ran', label: 'Scheduled Work Is Off, So Costs Are Not Up to Date. It Never Ran', format: 'text' },
      table('warehouses', 'Warehouses', { warehouse: 'Warehouse', quantity: 'Quantity', value: 'Value' }),
      table('came_in', 'Came In', { date: 'Date', document: 'Document', quantity: 'Quantity', each: 'Cost of One', cost: 'Cost', expected: 'Expected', line: 'Line' }),
    ],
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED'),
  handler: whatItCosts,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});
