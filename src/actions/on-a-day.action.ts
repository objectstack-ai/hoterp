import { defineAction } from '@objectstack/spec/ui';
import { receivedNotBilledOn } from '../logic/costs/on-a-day.js';
import { refusals } from '../posting/refusals.js';

/** What a report cannot say about a day, because it is on no list: *Screens* and rule 89 of docs/stages/03/design.md. The menu opens it. */
export const ReceivedNotBilledOnADay = defineAction({
  name: 'erp_received_not_billed_on',
  label: 'Received, Not Billed on a Day',
  objectName: 'erp_value_ledger',
  icon: 'calendar-search',
  type: 'script',
  locations: ['list'],
  requiredPermissions: ['erp_enter_money'],
  description: 'Shows which goods were here at the end of a day and not billed by their suppliers, and what they cost.',
  submitText: 'Show',
  params: [{ name: 'day', label: 'Day', type: 'date', required: true }],
  resultDialog: {
    title: 'Received, Not Billed',
    description:
      "In the company's own currency, worked out from what is dated through that day. At the average means that nobody knows a cost of these goods yet: the amount is what they came in at. Every supplier is listed, and the 200 oldest lines.",
    acknowledge: 'Close',
    fields: [
      { path: 'total', label: 'Total', format: 'text' },
      { path: 'suppliers', label: 'By Supplier', format: 'table', columns: [{ path: 'supplier', label: 'Supplier' }, { path: 'amount', label: 'Amount' }, { path: 'lines', label: 'Lines' }] },
      {
        path: 'goods', label: 'Goods', format: 'table', columns: [
          { path: 'date', label: 'Date' }, { path: 'document', label: 'Document' }, { path: 'item', label: 'Item' }, { path: 'amount', label: 'Amount' }, { path: 'quantity', label: 'Quantity' },
          { path: 'supplier', label: 'Supplier' }, { path: 'line', label: 'Line' }, { path: 'no_cost', label: 'At the Average' },
        ],
      },
      { path: 'not_shown', label: 'Newer Lines That Are Not Listed', format: 'text' },
    ],
  },
  refusals: refusals('NOT_ALLOWED', 'DATE_IN_FUTURE'),
  handler: receivedNotBilledOn,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});
