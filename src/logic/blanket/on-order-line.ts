import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { asEntered, asSavedAgain, isByPerson, rowsOf, type LineHook, type Row, type Saves } from '../context.js';
import { dayText } from '../days.js';
import { baseUnitsOf } from '../orders/line-quantity.js';
import { inDecimals, whole } from '../quantities.js';
import { byId } from '../records.js';
import { unitsOf } from '../requests/requests.js';
import { agreedPrice, asksOf, blanketOf, findBlanketLines, partyOf, type OrderObject } from './finding.js';

/**
 * Which blanket order line an order line is taken from, and the agreed price: rules 324, 325 and 327 of docs/stages/07/design.md. A hook of its own, which runs before that of the line: with it that script would be too large.
 *
 * - One is looked for when the line gets its item: when it is made, by whomever, and when a person gives it another item. One that a person enters is checked. It is not held, and neither is the order:
 *   Confirm checks both.
 * - Where the agreed price goes on the line, it is set here with its discount. Where rule 28 has to look, the price is emptied, and `priceOnLine` looks for one.
 * - What an action writes to a line that is there changes none of it. An order that is no draft is left to the hook of the line, which refuses.
 */
type Item = AppRecord<'erp_item'>;
const isEmpty = (value: unknown) => value == null || value === '';

const blanketOnLine = async (ctx: LineHook, object: OrderObject) => {
  const byPerson = isByPerson(ctx);
  if (ctx.previous && !byPerson) return;
  const before = ctx.previous as Row | null | undefined;
  const line = { ...before, ...ctx.input } as Row;
  const LINES = `erp_${blanketOf(object)}_line`;
  const numbers = async (from: string) => (await rowsOf(ctx, `erp_${blanketOf(object)}`).findOne({ where: { id: (await rowsOf(ctx, LINES).findOne({ where: { id: from } }))![blanketOf(object)] } }))!.order_number as string;
  const had: string | null = before?.blanket_order_line || null;
  const order = (await rowsOf(ctx, object).findOne({ where: { id: line[object.slice('erp_'.length)] ?? '' } })) as Row | null;
  if (order?.status !== 'draft') return;
  const document = order.order_number as string;
  const line_number = String(line.line_number ?? (order.last_line_number || 0) + 1);
  if (ctx.event === 'beforeDelete') {
    if (before && whole(before.takes_quantity ?? 0) > 0) {
      const { code, decimals } = (await ctx.api.object('erp_item').findOne({ where: { id: before.item } }))!;
      throw { code: 'LINE_TAKES', params: { document, line: line_number, item: code, takes: inDecimals(whole(before.takes_quantity), Number(decimals)), blanket: await numbers(had!) } };
    }
    return;
  }
  // Rule 272 of docs/stages/05/design.md: a line for outside work gets the service of its operation as its item, in the base unit. The hook of the line writes that after this one (`outsideOnOrderLine`).
  const step = object === 'erp_purchase_order' && byPerson && line.work_order_operation && !before?.confirmed
    ? await ctx.api.object('erp_work_order_operation').findOne({ where: { id: line.work_order_operation } }) : null;
  if (step?.service) line.item = step.service;
  const item = line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : null;
  if (!item) return; // the platform refuses the line
  if (step?.service) line.unit = item.base_unit;
  const newItem = !before || line.item !== before.item;
  const entered: string | null = line.blanket_order_line || null;
  const chosen = entered && entered !== had;
  const otherUnit = before && line.unit !== before.unit;
  // The field is as it was, and there is nothing to price.
  if (!newItem && !had && !entered) return;

  // Rule 325: what was confirmed stays. One that was entered since can still be changed.
  if (had && entered !== had && before!.confirmed_blanket_order_line)
    throw { code: 'KEEPS_BLANKET_LINE', params: { document, line: line_number, blanket: await numbers(had) } };
  const unit = !line.unit || line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
  let from: Row | null = null;
  let has = entered;
  if (newItem && !chosen) {
    from = await findOne(ctx, order, line, item, object);
    has = from?.id ?? null;
  } else if (has) {
    from = (await rowsOf(ctx, LINES).findOne({ where: { id: has } })) as Row | null;
    if (!from) return; // The platform refuses the line, but not one that comes back from the recycle bin (objectstack-ai/objectstack#47070): that one Confirm refuses.
  }
  const blanket = from && ((await rowsOf(ctx, `erp_${blanketOf(object)}`).findOne({ where: { id: from[blanketOf(object)] } })) as Row);
  const party = partyOf(object);
  const wrong = from && blanket ? (blanket[party] !== order[party] ? party : blanket.currency !== order.currency ? 'currency' : from.item !== item.id ? 'item' : undefined) : undefined;
  if (chosen && blanket && (wrong || !blanket.first_confirmed_at)) {
    const params = { line: line_number, blanket: blanket.order_number, item: item.code, other_item: wrong === 'item' ? (await byId(ctx, 'erp_item', [from!.item])).get(from!.item)!.code : item.code };
    throw { code: 'NOT_FROM_THIS_BLANKET', reason: blanket.first_confirmed_at ? wrong : 'never_confirmed', params };
  }
  if (has !== entered || has !== had) Object.assign(ctx.input, { blanket_order_line: has, blanket_order: blanket?.id ?? null });

  // Rule 327. A price that comes along unchanged is not a new one: a form may send every field.
  const priceEntered = !isEmpty(line.price) && (!before || isEmpty(before.price) || Number(line.price) !== Number(before.price));
  const discountEntered = before && Number(line.discount ?? 0) !== Number(before.discount ?? 0);
  // It names none any more: the agreed discount goes, and below the price too. What a person enters of the two stays, and the one does not depend on the other.
  if (had && !has && !discountEntered) Object.assign(ctx.input, { discount: 0 });
  if (priceEntered) return;
  const day = dayText(order.order_date);
  const runs = from && blanket && !wrong && blanket.status === 'confirmed' && dayText(blanket.valid_from) <= day && day <= dayText(blanket.valid_through);
  const comes = has !== had;
  // The hook of the line notes that a confirmed one got another unit only after this one.
  const holds = runs ? baseUnitsOf({ ...line, unit_changed: line.unit_changed || otherUnit } as Row as never, item, unit) : undefined;
  const agreed = holds === undefined ? null : agreedPrice(from as Parameters<typeof agreedPrice>[0], holds);
  if (agreed != null) {
    if (comes || otherUnit || isEmpty(line.price)) Object.assign(ctx.input, { price: agreed, discount: Number(from!.discount ?? 0) });
    return;
  }
  // The price of rule 28.
  if (had && !has) Object.assign(ctx.input, { price: null });
  // One that does not run on that day has no price for it: that of rule 28 again, also for another item.
  else if (has && ((before && newItem) || otherUnit || isEmpty(line.price))) Object.assign(ctx.input, { price: null, ...(before && !discountEntered ? { discount: 0 } : {}) });
};

export const salesOrderLineFromBlanket = (ctx: HookContext<'erp_sales_order_line', Saves>) => blanketOnLine(ctx, 'erp_sales_order');
export const purchaseOrderLineFromBlanket = (ctx: HookContext<'erp_purchase_order_line', Saves>) => blanketOnLine(ctx, 'erp_purchase_order');

/**
 * Rule 25a of docs/stages/01/design.md: a line that comes back from the recycle bin and names a blanket order line is refused where a person could not choose that one now, because the order has another customer or
 * supplier since. One that comes back with its order does not find it yet, and needs no look for that: its order is as it was. Whether the blanket order line is still there, Confirm looks.
 */
export const salesOrderLineNamesBlanketAgain = (ctx: HookContext<'erp_sales_order_line', 'beforeRestore'>) => blanketOnLine(asEntered(ctx as never), 'erp_sales_order');
export const purchaseOrderLineNamesBlanketAgain = (ctx: HookContext<'erp_purchase_order_line', 'beforeRestore'>) => blanketOnLine(asEntered(ctx as never), 'erp_purchase_order');
/**
 * After it, for one without a price, before the hook that looks for the price of rule 28: the agreed price comes first (rule 327). That hook also makes it a line that was never confirmed. ⛔ Here it is one already, or the
 * agreed price would be for what its unit held when it was confirmed.
 */
const neverConfirmed = <C extends { result: object }>(ctx: C) => ({ ...ctx, result: { ...ctx.result, confirmed: false } }) as never;
export const salesOrderLineBackFromBlanket = (ctx: HookContext<'erp_sales_order_line', 'afterRestore'>) => asSavedAgain(neverConfirmed(ctx), salesOrderLineFromBlanket);
export const purchaseOrderLineBackFromBlanket = (ctx: HookContext<'erp_purchase_order_line', 'afterRestore'>) => asSavedAgain(neverConfirmed(ctx), purchaseOrderLineFromBlanket);

/** What the other lines of the order ask of blanket order lines that they were never confirmed with is not left for this one. While a file is imported they cannot be read yet: Confirm counts them together. */
const findOne = async (ctx: LineHook, order: Row, line: Row, item: Item, object: OrderObject) => {
  const others = await rowsOf(ctx, `${object}_line`).find({
    where: { [object.slice('erp_'.length)]: order.id, item: item.id, blanket_order_line: { $ne: null } }, fields: ['id', 'item', 'line_number', 'quantity', 'unit', 'confirmed', 'unit_changed', 'base_units_per_unit', 'confirmed_blanket_order_line', 'blanket_order_line'], limit: 5000,
  });
  const asking = others.filter((other) => !other.confirmed_blanket_order_line && other.id !== line.id);
  const units = asking.some((other) => other.unit !== item.base_unit) ? await unitsOf(ctx, [item.id]) : undefined;
  const asked = new Map<string, bigint>();
  for (const other of asking) asked.set(other.blanket_order_line, (asked.get(other.blanket_order_line) ?? 0n) + asksOf(other as never, item, units as never));
  return (await findBlanketLines(ctx, object, order as never, [{ item: item.id, asks: 0n }], asked))[0];
};
