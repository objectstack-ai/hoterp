import { asEntered, asSavedAgain, isBackAlone, isFirstBack, rowsOf, type LineHook, type Row } from './context.js';
import { CUSTOMER_PAYMENT, SUPPLIER_PAYMENT } from './drafts.js';
import { approvalOfOrders } from './money/approved.js';
import { purchaseBillLineSaved, salesBillLineSaved } from './money/bills-as-saved.js';
import { purchaseCreditLineSaved, salesCreditLineSaved } from './money/credits-as-saved.js';
import { refuseInactiveRate } from './money/tax-rates.js';
import { refuseUnitEntered } from './units-entered.js';

/**
 * Rule 25a of docs/stages/01/design.md for the lines of drafts, for src/hooks/restored.hook.ts. A line comes back only to a draft: the platform sees to that by the states in which a document is closed. What only one kind of
 * document needs is with the hook of its lines.
 */
type Restored = LineHook & { object: string; result: any; dispatch?: { mode: 'record' | 'per-row'; index: number } };

/**
 * Before a line with goods comes back: a unit that its item does not have any more, and a tax rate that is inactive by now, are refused as if they were entered now. A bill takes the rate of an order line or of the line that it
 * credits as it is.
 */
export const lineComesBack = async (ctx: LineHook) => {
  const line = ctx.input;
  const item = line.item && line.unit ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : null;
  if (item) await refuseUnitEntered(asEntered(ctx), line, item);
  if (!line.order_line && !line.credited_line) await refuseInactiveRate(ctx, line);
};

/** After it: the bill or credit has its tax and its totals with the line. In two hooks, as when a line is saved: together they are over the 32 KB that the platform takes. */
const once = async (ctx: Restored, hook: (ctx: any) => unknown) => { if (isFirstBack(ctx)) await asSavedAgain(ctx, hook); };
export const salesBillLineIsBack = (ctx: Restored) => once(ctx, salesBillLineSaved);
export const salesCreditLineIsBack = (ctx: Restored) => once(ctx, salesCreditLineSaved);
export const purchaseBillLineIsBack = (ctx: Restored) => once(ctx, purchaseBillLineSaved);
export const purchaseCreditLineIsBack = (ctx: Restored) => once(ctx, purchaseCreditLineSaved);

/** After the line of a payment is back in its draft: it is of the customer or supplier that the payment has by now, and what it pays of an order was not approved with the rest (rule 95 of docs/stages/03/design.md). */
export const paymentLineIsBack = async (ctx: Restored) => {
  if (!isBackAlone(ctx)) return;
  const [{ object, field }, party] = ctx.object === 'erp_customer_payment_line' ? [CUSTOMER_PAYMENT, 'customer'] : [SUPPLIER_PAYMENT, 'supplier'];
  const line: Row = ctx.result;
  await approvalOfOrders({ ...ctx, event: 'beforeInsert' }, object, { line, id: line[field], byPerson: true });
  const payment = await rowsOf(ctx, object).findOne({ where: { id: line[field] } });
  if (payment && payment[party] !== line[party]) await rowsOf(ctx, ctx.object).update({ id: line.id, [party]: payment[party] });
};
