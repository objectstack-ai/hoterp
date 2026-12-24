import { defineHook } from '@objectstack/spec/data';
import { draftOnly, PURCHASE_ORDER } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the order itself: a change saved while someone confirms, closes or cancels it is either part of that or refused. And an order
 * that was confirmed once is never deleted: other documents may name it, and its number stands for something.
 */
export const KeepPurchaseOrderWithDraft = defineHook({
  name: 'erp_purchase_order_of_draft',
  label: 'A purchase order changes only while it is a draft',
  object: 'erp_purchase_order',
  events: ['beforeUpdate', 'beforeDelete'],
  refusals: refusals('ORDER_JUST_CHANGED', 'ORDER_WAS_CONFIRMED'),
  runAs: 'system', // the status is read-only for a person
  body: {
    language: 'js',
    source: `${draftOnly(PURCHASE_ORDER)}
      if (ctx.event === 'beforeDelete' && ctx.user && !ctx.session?.isSystem && ctx.previous.first_confirmed_at)
        throw { code: 'ORDER_WAS_CONFIRMED', params: { document: ctx.previous.order_number } };
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 5_000,
  },
});
