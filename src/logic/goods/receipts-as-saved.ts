import type { HookContext } from '@objectstack/spec/data';
import type { Saves } from '../context.js';
import { baseQuantityGone, draftOnly, itemOfOrderLine, lineOfDraft, PURCHASE_RECEIPT } from '../drafts.js';
import { outsideOnReceiptLine } from '../outside/receiving.js';
import { heldDocumentStays, heldLineStays } from '../quality/held-line.js';
import { shelfSavedOnLine, warehouseOfLinesSaved } from '../shelves/shelf-on-line.js';
import { orderLineOfBarcode } from './scanned.js';

/** Rule 8 for the receipt itself: a change saved while someone posts it is either posted or refused, and so is its deletion. */
export const receiptSaved = async (ctx: HookContext<'erp_purchase_receipt', 'beforeUpdate' | 'beforeDelete'>) => {
  const { before } = await draftOnly(ctx, PURCHASE_RECEIPT);
  await heldDocumentStays(ctx, { object: 'erp_purchase_receipt_line', field: 'purchase_receipt', stays: ['warehouse'] });
  await warehouseOfLinesSaved(ctx, before, 'erp_purchase_receipt_line', 'purchase_receipt');
};

/** Rule 8 for the lines of a receipt, their numbers, the order line from a barcode, and the item from the order line. Post computes the base quantity (rule 33). */
export const receiptLineSaved = async (ctx: HookContext<'erp_purchase_receipt_line', Saves>) => {
  const taken = await lineOfDraft(ctx, PURCHASE_RECEIPT);
  if (!taken) return;
  const { line, id, byPerson, before } = taken;
  await orderLineOfBarcode(ctx, taken, PURCHASE_RECEIPT);
  const named = await itemOfOrderLine(ctx, line, 'erp_purchase_order');
  await outsideOnReceiptLine(ctx, taken, named);
  if (byPerson && ctx.event === 'beforeUpdate' && before.hold) await heldLineStays(ctx, before, line, (await ctx.api.object('erp_item').findOne({ where: { id: line.item } }))!);
  baseQuantityGone(ctx, taken);
  if (ctx.event === 'beforeDelete' || (ctx.previous && !('shelf' in ctx.input))) return;
  const receipt = await ctx.api.object('erp_purchase_receipt').findOne({ where: { id }, fields: ['id', 'warehouse', 'kind'] });
  if (receipt) await shelfSavedOnLine(ctx, line, { warehouse: receipt.warehouse, comesIn: receipt.kind !== 'return' }, { noGoods: Boolean(named?.work_order_operation) });
};
