import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { returnDelivery, returnReceipt } from '../logic/goods/return-goods.js';
import { RETURNED_PIECES_REFUSALS } from '../outside/receiving.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
const REPLACEMENT = [{
  name: 'replacement_wanted', label: 'Replacement Wanted', type: 'boolean' as const, defaultValue: false,
  helpText: 'The goods are open on the order again. This is for all lines. To change a single line, open it.',
}];
/**
 * Return itself refuses with DOCUMENT_NOT_FOUND, NOT_ALLOWED and NOTHING_TO_RETURN only. The platform asks for each code that is in the body, and the
 * functions it shares with Post have more.
 */
const mayRefuse = [...POSTING_REFUSALS, 'DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NOTHING_TO_RETURN'] satisfies RefusalCode[];

export const ReturnDelivery = defineAction({
  name: 'erp_return_delivery',
  label: 'Return',
  objectName: 'erp_delivery',
  icon: 'corner-up-left',
  type: 'script',
  order: 4,
  locations: ['record'],
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.status == 'posted' && record.kind == 'delivery'`,
  description: 'Makes a draft return with everything that has not come back yet.',
  submitText: 'Return',
  params: REPLACEMENT,
  successMessage: '{{ result.delivery_number }} is a draft return.',
  outcomeMessages: {
    without_replacement: '{{ result.delivery_number }} is a draft return. These lines have no replacement, because their order is closed: {{ result.without }}.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_delivery/record/${result.id}' },
  refusals: refusals(...mayRefuse),
  handler: returnDelivery,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ReturnReceipt = defineAction({
  name: 'erp_return_receipt',
  label: 'Return',
  objectName: 'erp_purchase_receipt',
  icon: 'corner-up-left',
  type: 'script',
  order: 4,
  locations: ['record'],
  requiredPermissions: ['erp_enter_receipts'],
  visible: P`record.status == 'posted' && record.kind == 'receipt'`,
  description: 'Makes a draft return with everything that has not gone back yet, but for what waits for inspection or is held.',
  submitText: 'Return',
  params: REPLACEMENT,
  successMessage: '{{ result.receipt_number }} is a draft return.',
  outcomeMessages: {
    without_replacement: '{{ result.receipt_number }} is a draft return. These lines have no replacement, because their order is closed: {{ result.without }}.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_receipt/record/${result.id}' },
  refusals: refusals(...mayRefuse, ...RETURNED_PIECES_REFUSALS),
  handler: returnReceipt,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
