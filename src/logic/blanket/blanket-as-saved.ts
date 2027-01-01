import type { HookContext } from '@objectstack/spec/data';
import { asSavedAgain, hasOtherBaseUnit, isByPerson, isFirstBack, rowsOf, type LineHook, type Saves } from '../context.js';
import { BLANKET_PURCHASE_ORDER, BLANKET_SALES_ORDER, draftOnly, itemAndUnitOfLine, lineOfDraft } from '../drafts.js';
import { currencyOf, currencyStaysWithLines, documentAndParty, isEmpty, takesFromParty } from '../orders/parties.js';
import { totalWithLine } from '../orders/price-on-line.js';
import { amountOf } from '../orders/pricing.js';

/** For the hooks of blanket orders and their lines: rule 8 of docs/stages/01/design.md, and rules 321 and 322 of docs/stages/07/design.md. */
export type BlanketSide = typeof BLANKET_SALES_ORDER | typeof BLANKET_PURCHASE_ORDER;
export const partyOf = ({ object }: Pick<BlanketSide, 'object'>) => (object === 'erp_blanket_sales_order' ? 'customer' : 'supplier');

const blanketSaved = async (ctx: LineHook, side: BlanketSide) => {
  const { before } = await draftOnly(ctx, side);
  const kind = partyOf(side);
  if (takesFromParty(ctx)) {
    const { next, party } = await documentAndParty(ctx, before, kind);
    await currencyStaysWithLines(ctx, before, next, party, side.object);
    if (party && isEmpty(next.currency)) ctx.input.currency = await currencyOf(ctx, party);
  }
  if (!isByPerson(ctx) || !before?.first_confirmed_at) return;
  const params = { document: before[side.number] };
  if (ctx.event === 'beforeDelete') throw { code: 'BLANKET_WAS_CONFIRMED', params };
  if ([kind, 'currency'].some((field) => field in ctx.input && (ctx.input[field] || null) !== (before[field] || null)))
    throw { code: 'BLANKET_KEEPS_PARTY', ...(kind === 'supplier' ? { reason: 'supplier' } : {}), params };
};
export const blanketSalesOrderSaved = (ctx: HookContext<'erp_blanket_sales_order', Saves>) => blanketSaved(ctx, BLANKET_SALES_ORDER);
export const blanketPurchaseOrderSaved = (ctx: HookContext<'erp_blanket_purchase_order', Saves>) => blanketSaved(ctx, BLANKET_PURCHASE_ORDER);

/** An order line names the blanket order line, or did when its order was last confirmed. Then that is not deleted. */
const refuseNamed = async (ctx: LineHook, { object }: BlanketSide, id: string, params: Record<string, string>) => {
  const order = object === 'erp_blanket_sales_order' ? 'sales_order' : 'purchase_order';
  const naming = await rowsOf(ctx, `erp_${order}_line`).findOne({ where: { $or: [{ blanket_order_line: id }, { confirmed_blanket_order_line: id }] }, fields: ['id', order] });
  if (!naming) return;
  const { order_number: other } = (await rowsOf(ctx, `erp_${order}`).findOne({ where: { id: naming[order] }, fields: ['id', 'order_number'] }))!;
  throw { code: 'BLANKET_LINE_IS_NAMED', params: { ...params, other } };
};

/** The number of a line, its base unit, its amount and the total. The base quantity is written by Confirm. No price is looked for: this one is agreed. */
const lineSaved = async (ctx: LineHook, side: BlanketSide) => {
  const taken = await lineOfDraft(ctx, side);
  if (!taken) return;
  const { line, before, byPerson, id } = taken;
  const item = await itemAndUnitOfLine(ctx, line);
  if (ctx.previous && !byPerson) return;
  const document = await rowsOf(ctx, side.object).findOne({ where: { id } });
  if (!document) return; // the platform refuses a line of a document that does not exist
  const params = { document: document[side.number], line: String(line.line_number) };
  if (ctx.event === 'beforeUpdate' && before.confirmed && (line.item !== before.item || line.unit !== before.unit)) throw { code: 'BLANKET_LINE_KEEPS_ITEM', params };
  if (ctx.event === 'beforeDelete') await refuseNamed(ctx, side, before.id, params);
  const amount = item ? amountOf(line, document.currency) : null;
  if (item) ctx.input.amount = amount;
  const { total } = await totalWithLine(ctx, side, document, before, amount);
  if (Number(document.total) !== total || document.total == null) await rowsOf(ctx, side.object).update({ total }, { multi: true, where: { id } });
};
export const blanketSalesOrderLineSaved = (ctx: HookContext<'erp_blanket_sales_order_line', Saves>) => lineSaved(ctx, BLANKET_SALES_ORDER);
export const blanketPurchaseOrderLineSaved = (ctx: HookContext<'erp_blanket_purchase_order_line', Saves>) => lineSaved(ctx, BLANKET_PURCHASE_ORDER);

/**
 * Rule 25a of docs/stages/01/design.md, as for the line of an order: a line that comes back from the recycle bin is as one that was never confirmed, and the blanket order gets its total with it. Nothing
 * was taken of it: no order line named it when it was deleted.
 */
const NEVER_CONFIRMED = { confirmed: false, base_units_per_unit: null, base_quantity: null, agreed_quantity: 0, left_quantity: 0, currency: null, valid_from: null, valid_through: null, search_text: null };
const lineRestored = async (ctx: LineHook & { object: string; result: any }, side: BlanketSide, saved: (ctx: any) => unknown) => {
  if (ctx.result.confirmed) await rowsOf(ctx, ctx.object).update({ id: ctx.result.id, ...NEVER_CONFIRMED, [partyOf(side)]: null });
  if (isFirstBack(ctx as { dispatch?: { mode: string; index: number } }) || (await hasOtherBaseUnit(ctx))) await asSavedAgain(ctx, saved);
};
export const blanketSalesOrderLineRestored = (ctx: HookContext<'erp_blanket_sales_order_line', 'afterRestore'>) => lineRestored(ctx as never, BLANKET_SALES_ORDER, blanketSalesOrderLineSaved);
export const blanketPurchaseOrderLineRestored = (ctx: HookContext<'erp_blanket_purchase_order_line', 'afterRestore'>) => lineRestored(ctx as never, BLANKET_PURCHASE_ORDER, blanketPurchaseOrderLineSaved);
