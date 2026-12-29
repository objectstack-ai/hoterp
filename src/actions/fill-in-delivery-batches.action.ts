import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { fillInDelivery, fillInReturn } from '../logic/stock/fill-in-batches.js';
import { BATCHES, FILLING_TRADE_REFUSALS, SHELVES } from './fill-in.js';

/** Rule 37 of docs/stages/02/design.md: rule 17 on a draft delivery. */
export const FillInDeliveryBatches = defineAction({
  ...BATCHES,
  name: 'erp_fill_in_delivery_batches',
  objectName: 'erp_delivery',
  order: 3,
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.status == 'draft' && record.kind == 'delivery' && record.on_shelves != true`,
  refusals: FILLING_TRADE_REFUSALS,
  handler: fillInDelivery,
});

export const FillInDelivery = defineAction({
  ...SHELVES,
  name: 'erp_fill_in_delivery',
  objectName: 'erp_delivery',
  order: 3,
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.status == 'draft' && record.kind == 'delivery' && record.on_shelves == true`,
  refusals: FILLING_TRADE_REFUSALS,
  handler: fillInDelivery,
});

/** Its lines have their batch from the receipt. What is left to fill in is the shelf. */
export const FillInReturnToSupplier = defineAction({
  ...SHELVES,
  name: 'erp_fill_in_return_to_supplier',
  objectName: 'erp_purchase_receipt',
  order: 3,
  requiredPermissions: ['erp_enter_receipts'],
  visible: P`record.status == 'draft' && record.kind == 'return' && record.on_shelves == true`,
  refusals: FILLING_TRADE_REFUSALS,
  handler: fillInReturn,
});
