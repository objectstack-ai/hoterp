import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { reverseDelivery, reverseReceipt } from '../logic/goods/reverse-goods.js';
import { ON_ORDER_REFUSALS } from '../outside/ordering.js';
import { RECEIVED_BACK_REFUSALS } from '../outside/receiving.js';
import { reversedReceipt } from '../posting/reversed.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { GOODS_REFUSALS } from './post-goods.action.js';

const REVERSE_REFUSALS = [...GOODS_REFUSALS, 'ALREADY_REVERSED', 'NOT_POSTED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY', 'HAS_RETURN', 'GOODS_ARE_BILLED', 'HELD_GOODS_TAKEN', 'GOODS_WERE_MOVED'] satisfies RefusalCode[];

export const ReverseDelivery = defineAction({
  name: 'erp_reverse_delivery',
  label: 'Reverse',
  objectName: 'erp_delivery',
  icon: 'undo-2',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted'`,
  description: 'For a delivery or a return that should never have been posted. Goods that really came back are a return.',
  submitText: 'Reverse',
  params: [{ name: 'delivery_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the delivery and not later than today.' }],
  successMessage: '{{ record.delivery_number }} is reversed by {{ result.delivery_number }}.',
  outcomeMessages: {
    count_again:
      '{{ record.delivery_number }} is reversed by {{ result.delivery_number }}. It may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  refusals: refusals(...REVERSE_REFUSALS),
  handler: reverseDelivery,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ReverseReceipt = defineAction({
  name: 'erp_reverse_receipt',
  label: 'Reverse',
  objectName: 'erp_purchase_receipt',
  icon: 'undo-2',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted'`,
  description: 'For a receipt or a return that should never have been posted. Goods that really went back are a return.',
  submitText: 'Reverse',
  params: [{ name: 'receipt_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the receipt and not later than today.' }],
  successMessage: '{{ record.receipt_number }} is reversed by {{ result.receipt_number }}.',
  outcomeMessages: reversedReceipt('{{ record.receipt_number }} is reversed by {{ result.receipt_number }}.', {
    count_again: ' It may already have been part of a count, so count these again: {{ result.count_again }}.',
    date: ' These have left since, and nothing else of them was there on {{ result.right_date }}: {{ result.left_since }}. When you enter the right receipt, give it that date, or what left keeps a wrong cost.',
  }),
  refreshAfter: true,
  refusals: refusals(...REVERSE_REFUSALS, ...ON_ORDER_REFUSALS, ...RECEIVED_BACK_REFUSALS),
  handler: reverseReceipt,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
