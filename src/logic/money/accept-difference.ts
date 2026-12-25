import type { ActionContext } from '@objectstack/spec/ui';
import { takeDocument } from '../goods/orders.js';
import { pressedBy } from '../pressed.js';
import { byId } from '../records.js';
import { acceptedOf, differencesOn } from './differences.js';
import { amountsOf, inOwnTransaction, linesOfBill, takeGoods } from './posting-bills.js';

/** **Accept Difference** on the bill or credit of a supplier: rule 71 of docs/stages/03/design.md. Any later change of the bill takes it back. */
export const acceptDifference = async (_input: unknown, ctx: ActionContext<'erp_purchase_bill', unknown>) => {
  pressedBy(ctx, 'erp_accept_differences');
  const id = ctx.recordId!;
  await inOwnTransaction(ctx, async () => {
    const Bill = ctx.api.object('erp_purchase_bill');
    // Nobody changes it meanwhile.
    const isDraft = await takeDocument(ctx, 'erp_purchase_bill', id, 'draft', 'draft');
    const bill = await Bill.findOne({ where: { id } });
    if (!bill) throw { code: 'DOCUMENT_NOT_FOUND' };
    const document = bill.bill_number!;
    if (!isDraft) throw { code: 'ALREADY_POSTED', params: { document } };
    const lines = await linesOfBill(ctx, 'purchase', id);
    const goods = await takeGoods(ctx, 'purchase', lines);
    // Post says what else is wrong. What has no price yet is no difference, and an entered one takes the acceptance back.
    const known = lines.filter((line) =>
      (line.price != null || line.amount_typed) && (!line.order_line || goods.order_line.has(line.order_line)) && (!line.movement_line || goods.movement_line.has(line.movement_line)));
    const items = await byId(ctx, 'erp_item', known.map((line) => line.item), ['code', 'decimals', 'may_exceed_percent']);
    const found = bill.kind === 'bill' ? await differencesOn(ctx, bill, known, await amountsOf(ctx, 'purchase', bill, known), goods, items) : [];
    if (!found.length) throw { code: 'NO_DIFFERENCE', params: { document } };
    await Bill.update({ id, accepted_differences: acceptedOf(found), difference_accepted_by: ctx.user!.id, difference_accepted_at: new Date().toISOString() });
  });
};
