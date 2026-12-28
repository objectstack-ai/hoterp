import { defineHook } from '@objectstack/spec/data';
import { salesOrderSaved } from '../logic/orders/orders-as-saved.js';
import { orderWrittenByHand } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the order itself: a change saved while someone confirms, closes or cancels it is either part of that or refused.
 */
export const KeepSalesOrderWithDraft = defineHook({
  name: 'erp_sales_order_of_draft',
  label: 'A sales order changes only while it is a draft',
  object: 'erp_sales_order',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: orderWrittenByHand,
  refusals: refusals('ORDER_JUST_CHANGED', 'WAITS_FOR_APPROVAL', 'ORDER_WAS_CONFIRMED', 'ORDER_KEEPS_PARTY', 'CURRENCY_MISSING', 'ADDRESS_OF_ANOTHER'),
  runAs: 'system', // the status is read-only for a person
  handler: salesOrderSaved,
  capabilities: ['api.read', 'api.write'],
  // Another customer gives every line of a draft a tax rate anew.
  timeoutMs: 30_000,
});
