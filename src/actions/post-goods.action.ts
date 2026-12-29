import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { postDelivery, postReceipt } from '../logic/goods/post-goods.js';
import { ON_ORDER_REFUSALS } from '../outside/ordering.js';
import { RECEIVED_OUTCOMES, RECEIVED_REFUSALS, RETURNED_PIECES_REFUSALS } from '../outside/receiving.js';
import { DELIVERY, PURCHASE_ORDER, PURCHASE_RECEIPT, SALES_ORDER } from '../posting/drafts.js';
import { LINE_REFUSALS } from '../posting/lines.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { toInspectMessages } from '../quality/what-is-inspected.js';

/**
 * What a receipt and a delivery differ in, for Post and Reverse. The two orders behind them have the same fields, and so have the
 * two documents, but for the names of these.
 */
export const GOODS = {
  receipt: { ...PURCHASE_RECEIPT, date: 'receipt_date', party: 'supplier', order: PURCHASE_ORDER.object, order_field: PURCHASE_ORDER.field, reason: 'purchase', returned: 'returned_to_supplier', sign: 1 },
  delivery: { ...DELIVERY, date: 'delivery_date', party: 'customer', order: SALES_ORDER.object, order_field: SALES_ORDER.field, reason: 'sale', returned: 'returned_by_customer', sign: -1 },
} as const;
export type GoodsKind = keyof typeof GOODS;

/** What the functions for goods and the posting routine may refuse with, in Post and in Reverse. */
export const GOODS_REFUSALS = [
  'DOCUMENT_NOT_FOUND',
  'NOT_ALLOWED',
  'DOCUMENT_BUSY',
  'ORDER_LINE_GONE',
  'ORDER_NOT_READY',
  'MORE_THAN_ORDERED',
  ...POSTING_REFUSALS,
] satisfies RefusalCode[];

const POST_REFUSALS = [
  ...GOODS_REFUSALS,
  'ALREADY_POSTED',
  'WAREHOUSE_MISSING',
  'ORDER_LINE_MISSING',
  'ORDER_OF_ANOTHER_PARTY',
  'NOT_THE_ORDERED_ITEM',
  'BASE_UNIT_CHANGED',
  'GOODS_ON_DELIVERY',
  'NOTHING_TO_RETURN',
  'RETURN_NAMES_NO_LINE',
  'MORE_THAN_MOVED',
  'RETURNED_TOO_EARLY',
  'SERVICE_NOT_RETURNED',
  'NO_REPLACEMENT',
  'CUSTOMER_ON_HOLD',
  'DEPOSIT_NOT_IN',
  ...LINE_REFUSALS,
] satisfies RefusalCode[];

/** Sales posts a delivery that has only services. */
export const PostDelivery = defineAction({
  name: 'erp_post_delivery',
  label: 'Post',
  objectName: 'erp_delivery',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.delivery_number }}? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.delivery_number }} is posted.',
  outcomeMessages: {
    count_again:
      '{{ record.delivery_number }} is posted. What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
    ...toInspectMessages('delivery_number'),
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft delivery or a return: changes what is on hand, writes the stock ledger, and changes what is open on the order. It cannot be edited afterwards, only reversed. When it answers `count_again`, the goods it names have to be counted again. `to_inspect` is the number of lines whose goods nobody can use before they are inspected.',
  },
  refusals: refusals(...POST_REFUSALS),
  handler: postDelivery,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const PostReceipt = defineAction({
  name: 'erp_post_receipt',
  label: 'Post',
  objectName: 'erp_purchase_receipt',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_post_movement'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.receipt_number }}? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.receipt_number }} is posted.',
  outcomeMessages: {
    count_again:
      '{{ record.receipt_number }} is posted. What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
    ...toInspectMessages('receipt_number'),
    ...RECEIVED_OUTCOMES,
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft receipt or a return: changes what is on hand, writes the stock ledger, and changes what is open on the order. It cannot be edited afterwards, only reversed. When it answers `count_again`, the goods it names have to be counted again. `to_inspect` is the number of lines whose goods nobody can use before they are inspected.',
  },
  refusals: refusals(...POST_REFUSALS, 'HELD_LINE_STAYS', 'HELD_GOODS_GONE', 'GOES_BACK_FROM_HOLD', 'RECEIPT_LINE_HAS_LESS', ...ON_ORDER_REFUSALS, ...RECEIVED_REFUSALS, ...RETURNED_PIECES_REFUSALS),
  handler: postReceipt,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
