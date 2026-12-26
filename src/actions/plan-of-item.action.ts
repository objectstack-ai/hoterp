import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { planOfItem } from '../logic/planning/plan-of-item.js';
import { refusals } from '../posting/refusals.js';

/** *Screens* of docs/stages/05/design.md: stock, needs, supplies and suggestions of an item by date, with the balance after each. */
export const PlanOfItem = defineAction({
  name: 'erp_plan_of_item',
  label: 'Plan',
  objectName: 'erp_item',
  icon: 'calendar-range',
  type: 'script',
  locations: ['record'],
  visible: P`has(record.planned_by) && record.planned_by == 'need'`,
  requiredPermissions: ['erp_see_plan'],
  description: 'Shows by date what is there, what is needed, what comes and what is suggested.',
  resultDialog: {
    title: 'Plan',
    description:
      'In the base unit of the item, as things are now. A day that has passed counts as today. Drafts count too. A suggestion stands on the day on which it can be there if you accept it now. A balance below zero is what is missing on that day.',
    acknowledge: 'Close',
    fields: [
      {
        path: 'rows',
        label: 'By Date',
        format: 'table',
        columns: [
          { path: 'day', label: 'Date' },
          { path: 'document', label: 'Document' },
          { path: 'comes', label: 'Comes' },
          { path: 'needed', label: 'Needed' },
          { path: 'balance', label: 'Balance' },
          { path: 'warehouse', label: 'Planned For' },
        ],
      },
      { path: 'more', label: 'More Rows, Not Shown', format: 'text' },
    ],
  },
  texts: {
    in_stock: { message: 'In stock' },
    minimum: { message: 'Minimum' },
    suggested: { message: 'Suggested' },
    draft: { message: '{{document}}, draft', params: ['document'] },
    for_suggested: { message: 'Suggested {{item}}', params: ['item'] },
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ITEM_PLANNED_BY_LEVEL'),
  handler: planOfItem,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});
