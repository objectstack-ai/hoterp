import { defineAction } from '@objectstack/spec/ui';
import { deliveredNotBilledAtClosing, deliveredNotBilledOn } from '../logic/accounts/delivered-on-a-day.js';
import { billedNotHereOn, receivedNotBilledOn } from '../logic/costs/on-a-day.js';
import { refusals } from '../posting/refusals.js';

/** What no report can say about a day, because it is on no list: *Screens* and rule 89 of docs/stages/03/design.md. The menu opens them. */
const onADay = {
  objectName: 'erp_value_ledger',
  icon: 'calendar-search',
  type: 'script' as const,
  locations: ['list' as const],
  requiredPermissions: ['erp_enter_money', 'erp_see_costs'],
  submitText: 'Show',
  params: [
    { name: 'day', label: 'Day', type: 'date' as const, required: true },
    { name: 'supplier', label: 'Supplier', type: 'lookup' as const, reference: 'erp_supplier', helpText: 'Shows every line of this supplier. Empty shows all suppliers, and the 200 oldest lines.' },
  ],
  refusals: refusals('NOT_ALLOWED', 'DATE_IN_FUTURE'),
};
const COLUMNS = { date: 'Date', document: 'Document', item: 'Item', amount: 'Amount', quantity: 'Quantity', supplier: 'Supplier', line: 'Line' };
const fields = (columns: Record<string, string>) => [
  { path: 'day', label: 'Day', format: 'text' as const },
  { path: 'total', label: 'Total', format: 'text' as const },
  { path: 'suppliers', label: 'By Supplier', format: 'table' as const, columns: [{ path: 'supplier', label: 'Supplier' }, { path: 'amount', label: 'Amount' }, { path: 'lines', label: 'Lines' }] },
  { path: 'goods', label: 'Goods', format: 'table' as const, columns: Object.entries(columns).map(([path, label]) => ({ path, label })) },
  { path: 'not_shown', label: 'Newer Lines That Are Not Listed', format: 'text' as const },
];

export const ReceivedNotBilledOnADay = defineAction({
  ...onADay,
  name: 'erp_received_not_billed_on',
  label: 'Received, Not Billed on a Day',
  description: 'Shows which goods were here at the end of a day and not billed by their suppliers, and what they cost.',
  resultDialog: {
    title: 'Received, Not Billed',
    description:
      "In the company's own currency, worked out from what is dated through that day. At the average means that nobody knows a cost of these goods yet: the amount is what they came in at. Every supplier is listed, and the 200 oldest lines. Choose a supplier to see all of its lines.",
    acknowledge: 'Close',
    fields: fields({ ...COLUMNS, no_cost: 'At the Average' }),
  },
  handler: receivedNotBilledOn,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});

export const BilledNotHereOnADay = defineAction({
  ...onADay,
  name: 'erp_billed_not_here_on',
  label: 'Billed, Not Here on a Day',
  description: "Shows what suppliers had billed at the end of a day without its goods: they were still to come, or had gone back.",
  resultDialog: {
    title: 'Billed, Not Here',
    description:
      "In the company's own currency, worked out from what is dated through that day. The document is the purchase order, or the stock movement of goods without an order. Every supplier is listed, and the 200 oldest lines. Choose a supplier to see all of its lines.",
    acknowledge: 'Close',
    fields: fields(COLUMNS),
  },
  handler: billedNotHereOn,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});

const customer = { name: 'customer', label: 'Customer', type: 'lookup' as const, reference: 'erp_customer', helpText: 'Shows every line of this customer. Empty shows all customers, and the 200 oldest lines.' };
const OF_CUSTOMER = Object.entries({ date: 'Date', document: 'Document', item: 'Item', amount: 'Amount', quantity: 'Quantity', customer: 'Customer', line: 'Line' }).map(([path, label]) => ({ path, label }));
const delivered = {
  icon: 'calendar-search',
  type: 'script' as const,
  requiredPermissions: ['erp_enter_money', 'erp_see_costs'],
  submitText: 'Show',
  resultDialog: {
    title: 'Delivered, Not Billed',
    description:
      "At cost, in the company's own currency, worked out from what is dated through that day. The document is the sales order, or the stock movement of goods without an order. Came back, still billed: goods that customers sent back and that were neither credited nor replaced. Every customer is listed, and the 200 oldest lines of each list. Choose a customer to see all of its lines.",
    acknowledge: 'Close',
    fields: [
      { path: 'day', label: 'Day', format: 'text' as const },
      { path: 'total', label: 'Total', format: 'text' as const },
      { path: 'came_back', label: 'Came Back, Still Billed', format: 'text' as const },
      {
        path: 'customers', label: 'By Customer', format: 'table' as const,
        columns: [{ path: 'customer', label: 'Customer' }, { path: 'amount', label: 'Amount' }, { path: 'came_back', label: 'Came Back, Still Billed' }, { path: 'lines', label: 'Lines' }],
      },
      { path: 'goods', label: 'Goods', format: 'table' as const, columns: OF_CUSTOMER },
      { path: 'goods_back', label: 'Goods That Came Back and Are Still Billed', format: 'table' as const, columns: OF_CUSTOMER },
      { path: 'not_shown', label: 'Newer Lines That Are Not Listed', format: 'text' as const },
    ],
  },
  capabilities: ['api.read' as const],
  timeoutMs: 30_000,
};

export const DeliveredNotBilledOnADay = defineAction({
  ...delivered,
  objectName: 'erp_value_ledger',
  locations: ['list'],
  name: 'erp_delivered_not_billed_on',
  label: 'Delivered, Not Billed on a Day',
  description: 'Shows which goods customers had at the end of a day without a bill, and what those cost.',
  params: [{ name: 'day', label: 'Day', type: 'date', required: true }, customer],
  refusals: refusals('NOT_ALLOWED', 'DATE_IN_FUTURE', 'COMPANY_CURRENCY_MISSING'),
  handler: deliveredNotBilledOn,
});

/** From the page of a closing to the lines behind one of its figures: a dialog has no links. */
export const DeliveredNotBilledAtClosing = defineAction({
  ...delivered,
  objectName: 'erp_accounts_closing',
  locations: ['record'],
  name: 'erp_delivered_not_billed_at_closing',
  label: 'Delivered, Not Billed',
  description: 'Shows which goods customers had without a bill at the end of the day through which accounts were closed, and what those cost, as it is worked out now.',
  params: [customer],
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DATE_IN_FUTURE', 'COMPANY_CURRENCY_MISSING'),
  handler: deliveredNotBilledAtClosing,
});
