import type { HookContext } from '@objectstack/spec/data';
import type { Saves } from '../context.js';
import { baseQuantityGone, draftOnly, itemOfOrderLine, lineOfDraft, PURCHASE_RECEIPT } from '../drafts.js';
import { outsideOnReceiptLine } from '../outside/receiving.js';
import { heldDocumentStays, heldLineStays } from '../quality/held-line.js';
import { orderLineOfBarcode } from './scanned.js';

/** Rule 8 for the receipt itself: a change saved while someone posts it is either posted or refused, and so is its deletion. */
export const receiptSaved = async (ctx: HookContext<'erp_purchase_receipt', 'beforeUpdate' | 'beforeDelete'>) => {
  await draftOnly(ctx, PURCHASE_RECEIPT);
  await heldDocumentStays(ctx, { object: 'erp_purchase_receipt_line', field: 'purchase_receipt', stays: ['warehouse'] });
};

/** Rule 8 for the lines of a receipt, their numbers, the order line from a barcode, and the item from the order line. Post computes the base quantity (rule 33). */
export const receiptLineSaved = async (ctx: HookContext<'erp_purchase_receipt_line', Saves>) => {
  const taken = await lineOfDraft(ctx, PURCHASE_RECEIPT);
  if (!taken) return;
  const { line, byPerson, before } = taken;
  await orderLineOfBarcode(ctx, taken, PURCHASE_RECEIPT);
  await outsideOnReceiptLine(ctx, taken, await itemOfOrderLine(ctx, line, 'erp_purchase_order'));
  if (byPerson && ctx.event === 'beforeUpdate' && before.hold) await heldLineStays(ctx, before, line, (await ctx.api.object('erp_item').findOne({ where: { id: line.item } }))!);
  baseQuantityGone(ctx, taken);
};
