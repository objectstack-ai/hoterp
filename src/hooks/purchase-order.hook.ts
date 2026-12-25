import { defineHook } from '@objectstack/spec/data';
import { keptOnOrder, orderStays } from '../posting/confirmed-before.js';
import { draftOnly, orderWrittenByHand, PURCHASE_ORDER } from '../posting/drafts.js';
import { partyOnOrder } from '../posting/parties.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the order itself: a change saved while someone confirms, closes or cancels it is either part of that or refused.
 *
 * ⛔ Cards write in the shared texts and not here: `keptOnOrder` is card 5's (#90), `partyOnOrder` (currency) card 4's (#89). A new
 * refusal is the one thing to add to this file.
 */
export const KeepPurchaseOrderWithDraft = defineHook({
  name: 'erp_purchase_order_of_draft',
  label: 'A purchase order changes only while it is a draft',
  object: 'erp_purchase_order',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: orderWrittenByHand(),
  refusals: refusals('ORDER_JUST_CHANGED', 'ORDER_KEEPS_PARTY', 'CURRENCY_MISSING'),
  runAs: 'system', // the status is read-only for a person
  body: {
    language: 'js',
    source: draftOnly(PURCHASE_ORDER) + keptOnOrder(PURCHASE_ORDER) + partyOnOrder(PURCHASE_ORDER),
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 5_000,
  },
});

/** The same when it is deleted. A hook of its own, because the condition cannot tell a delete from a write that changes nothing. */
export const DeletePurchaseOrderAsDraft = defineHook({
  name: 'erp_purchase_order_deleted_as_draft',
  label: 'A purchase order is deleted only while it is a draft',
  object: 'erp_purchase_order',
  events: ['beforeDelete'],
  refusals: refusals('ORDER_JUST_CHANGED', 'ORDER_WAS_CONFIRMED'),
  runAs: 'system', // the status is read-only for a person
  body: {
    language: 'js',
    source: draftOnly(PURCHASE_ORDER) + orderStays(PURCHASE_ORDER),
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 5_000,
  },
});
