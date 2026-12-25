import { defineHook } from '@objectstack/spec/data';
import { taxOnOrder } from '../money/tax-on-orders.js';
import { keptOnOrder } from '../posting/confirmed-before.js';
import { draftOnly, orderWrittenByHand, SALES_ORDER } from '../posting/drafts.js';
import { partyOnOrder } from '../posting/parties.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the order itself: a change saved while someone confirms, closes or cancels it is either part of that or refused.
 *
 * ⛔ Cards write in the shared texts and not here: `keptOnOrder` is card 5's (#90), `partyOnOrder` (currency, delivery address) card 4's (#89). A new
 * refusal is the one thing to add to this file.
 */
export const KeepSalesOrderWithDraft = defineHook({
  name: 'erp_sales_order_of_draft',
  label: 'A sales order changes only while it is a draft',
  object: 'erp_sales_order',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: orderWrittenByHand,
  refusals: refusals('ORDER_JUST_CHANGED', 'ORDER_WAS_CONFIRMED', 'ORDER_KEEPS_PARTY', 'CURRENCY_MISSING', 'ADDRESS_OF_ANOTHER'),
  runAs: 'system', // the status is read-only for a person
  body: {
    language: 'js',
    source: draftOnly(SALES_ORDER) + keptOnOrder(SALES_ORDER) + partyOnOrder(SALES_ORDER) + taxOnOrder(SALES_ORDER),
    capabilities: ['api.read', 'api.write'],
    // Another customer gives every line of a draft a tax rate anew.
    timeoutMs: 30_000,
  },
});
