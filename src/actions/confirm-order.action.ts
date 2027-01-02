import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { confirmPurchaseOrder, confirmPurchaseOrders, confirmSalesOrder, confirmSalesOrders } from '../logic/orders/confirm-order.js';
import { APPROVED_BY_PRESSING, ASKING_REFUSALS, asked, ASKS_FIRST, shownOnPage } from '../posting/approvals.js';
import { ORDER_BUTTON_REFUSALS } from '../posting/order-buttons.js';
import { LATE, withLate } from '../posting/late.js';
import { refusals } from '../posting/refusals.js';

const refusing = [
  ...ORDER_BUTTON_REFUSALS, 'ZERO_ON_NEW_LINE', 'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE',
  'ROUNDS_TO_ZERO', 'BASE_UNIT_CHANGED', 'PARTY_INACTIVE', 'ORDER_WITHOUT_LINES', 'ORDER_TOO_LONG', 'ORDERED_ITEM_INACTIVE',
  'LINE_KEEPS_TAX_RATE', 'LINE_WAREHOUSE_INACTIVE', 'LINE_WAREHOUSE_MISSING', 'SERVICE_HAS_WAREHOUSE', 'FOR_ANOTHER_ITEM', 'BEFORE_ORDER_DATE', 'LESS_THAN_DELIVERED',
  'EXCHANGE_RATE_MISSING', 'BLANKET_NOT_ENOUGH', ...ASKING_REFUSALS,
] as const;
const mayRefuseSales = refusals(...refusing, 'PRICE_MISSING', 'CREDIT_NOT_ENOUGH', 'COMPANY_CURRENCY_MISSING');
const mayRefusePurchase = refusals(...refusing, 'ORDER_LINE_GONE', 'ANOTHER_ITEM_REQUESTED', 'REQUEST_NOT_OPEN', 'ORDERED_TWICE');

const OF_TICKED = {
  type: 'script' as const,
  execution: 'aggregate' as const,
  icon: 'check',
  visible: P`record.status == 'draft'`,
  refreshAfter: true,
  texts: {
    refused: { message: 'Not confirmed. Open the order and press Confirm there: it says what to correct.' },
    not_a_draft: { message: 'Nothing to confirm: only a draft can be confirmed, and this order is not one, or not any more.' },
    unexpected: { message: 'Not confirmed, because of an unexpected error. Open the order and press Confirm there.' },
    waits: { message: 'Not confirmed yet: it waits for the approval of {{people}}.', params: ['people'] },
    waiting: { message: 'Not confirmed: it waits for an approval already. Open the order to see who is asked.' },
    to_approve: { message: 'Not confirmed: it needs your approval. Open the order, read it and press Confirm there.' },
    not_reached: { message: 'Not confirmed yet, because there were too many at once. Tick it again.' },
  },
};

/** What Confirm of a sales order says, and the same where the customer is late in paying: rule 85a of docs/stages/03/design.md. */
const SAID_OF_SALE = withLate({
  ...asked('order_number', 'Confirm'),
  later: '{{ record.order_number }} is confirmed. Nothing more is reserved yet for these lines, because their day is more than {{ result.days }} days away: {{ result.lines }}.',
  ...APPROVED_BY_PRESSING,
  approved_later: 'You have approved {{ record.order_number }} for {{ result.total }} with tax, and it is confirmed. Nothing more is reserved yet for these lines, because their day is more than {{ result.days }} days away: {{ result.lines }}.',
}, '{{ record.order_number }} is confirmed. ', 'This customer is late in paying:\n{{ result.late }}');

export const ConfirmSalesOrder = defineAction({
  name: 'erp_confirm_sales_order',
  label: 'Confirm',
  objectName: 'erp_sales_order',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record', 'record_row'], // with one row ticked, a list offers what is in the row's own menu
  requiredPermissions: ['erp_keep_sales_orders'],
  visible: P`record.status == 'draft'`,
  description: 'Confirm {{ record.order_number }}? To change it afterwards, reopen it.',
  submitText: 'Confirm',
  params: shownOnPage('total_with_tax'),
  successMessage: '{{ record.order_number }} is confirmed.',
  outcomeMessages: SAID_OF_SALE,
  outcomeSeverity: Object.fromEntries(Object.keys(SAID_OF_SALE).filter((outcome) => /(^|_)late$/.test(outcome)).map((outcome) => [outcome, 'warning' as const])),
  texts: LATE,
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Confirms a draft sales order: from then on it can be delivered, and stock is reserved for it as far as it is free. Lines that are due far ahead can wait for their day before they reserve: the answer names them. When the customer has overdue amounts, the answer says how much: tell the user. To change a confirmed order, reopen it and confirm it again.' + ASKS_FIRST,
  },
  refusals: mayRefuseSales,
  handler: confirmSalesOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ConfirmPurchaseOrder = defineAction({
  name: 'erp_confirm_purchase_order',
  label: 'Confirm',
  objectName: 'erp_purchase_order',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record', 'record_row'], // with one row ticked, a list offers what is in the row's own menu
  requiredPermissions: ['erp_keep_purchase_orders'],
  visible: P`record.status == 'draft'`,
  description: 'Confirm {{ record.order_number }}? To change it afterwards, reopen it.',
  submitText: 'Confirm',
  params: [
    ...shownOnPage('total_with_tax'),
    {
      name: 'confirm_anyway',
      label: 'Confirm Anyway',
      type: 'boolean',
      defaultValue: false,
      helpText: 'Also when other orders have ordered for the same purchase request, and this one asks for more than they left.',
    },
  ],
  successMessage: '{{ record.order_number }} is confirmed.',
  outcomeMessages: {
    ...asked('order_number', 'Confirm'), ...APPROVED_BY_PRESSING,
    approved_without_price: 'You have approved {{ record.order_number }}, and it is confirmed. These lines have no price: {{ result.lines }}. Without them it comes to {{ result.total }} with tax.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Confirms a draft purchase order: from then on goods can be received for it. To change a confirmed order, reopen it and confirm it again. It is refused when other orders have ordered for the same line of a purchase request and this one asks for more than they left of it, unless confirm_anyway is set. Set that only when the user says that all of it is wanted.' + ASKS_FIRST,
  },
  refusals: mayRefusePurchase,
  handler: confirmPurchaseOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ConfirmSalesOrders = defineAction({
  name: 'erp_confirm_sales_orders',
  label: 'Confirm',
  objectName: 'erp_sales_order',
  ...OF_TICKED,
  texts: { ...OF_TICKED.texts, ...LATE },
  outcomeMessages: { late: 'Confirmed, and these customers are late in paying:\n{{ result.late }}', late_and_waiting: 'These customers are late in paying:\n{{ result.late }}' },
  outcomeSeverity: { late: 'warning', late_and_waiting: 'warning' },
  requiredPermissions: ['erp_keep_sales_orders'],
  description: 'Confirms the ticked drafts, the one promised earliest first.',
  refusals: mayRefuseSales,
  handler: confirmSalesOrders,
  capabilities: ['api.read', 'api.write', 'api.transaction', 'log'],
  timeoutMs: 30_000,
});

export const ConfirmPurchaseOrders = defineAction({
  name: 'erp_confirm_purchase_orders',
  label: 'Confirm',
  objectName: 'erp_purchase_order',
  ...OF_TICKED,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Confirms the ticked drafts.',
  refusals: mayRefusePurchase,
  handler: confirmPurchaseOrders,
  capabilities: ['api.read', 'api.write', 'api.transaction', 'log'],
  timeoutMs: 30_000,
});
