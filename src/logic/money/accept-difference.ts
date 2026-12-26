import type { ActionContext } from '@objectstack/spec/ui';
import { takeDocument } from '../goods/orders.js';
import { pressedBy } from '../pressed.js';
import { byId } from '../records.js';
import { acceptedOf, differencesOn, typedOver } from './differences.js';
import { billLinesLeft, creditAmounts } from './left-to-credit.js';
import { amountsOf, inOwnTransaction, linesOfBill, POSTED, takeGoods } from './posting-bills.js';
import { creditTaxesOf } from './tax-rows.js';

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
    const lines = await linesOfBill(ctx, POSTED.purchase, id);
    const goods = await takeGoods(ctx, POSTED.purchase, lines);
    // Post says what else is wrong. What has no price yet is no difference, and an entered one takes the acceptance back.
    const known = lines.filter((line) =>
      (line.price != null || line.amount_typed) && (!line.order_line || goods.order_line.has(line.order_line)) && (!line.movement_line || goods.movement_line.has(line.movement_line)));
    const items = await byId(ctx, 'erp_item', known.map((line) => line.item), ['code', 'decimals', 'may_exceed_percent']);
    const differences = async () => {
      if (bill.kind === 'bill') return differencesOn(ctx, bill, known, await amountsOf(ctx, POSTED.purchase, bill, known), goods, items);
      if (bill.kind !== 'credit') return [];
      const worked = creditAmounts(known, await billLinesLeft(ctx, 'purchase', known.map((line) => line.credited_line), id), bill.currency!);
      return typedOver(bill, known, { amounts: worked.map(({ amount }) => amount), taxes: await creditTaxesOf(ctx, POSTED.purchase, bill, known.map((line, i) => ({ ...line, ...worked[i] }))) }, items);
    };
    const found = await differences();
    if (!found.length) throw { code: 'NO_DIFFERENCE', params: { document } };
    await Bill.update({ id, accepted_differences: acceptedOf(found), difference_accepted_by: ctx.user!.id, difference_accepted_at: new Date().toISOString() });
  });
};
