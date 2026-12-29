import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import type { Side } from '../../objects/money.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { dayOf } from '../days.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import { needCompanyCurrency } from '../exchange-rates.js';
import { baseQuantity, fromWhole, whole } from '../quantities.js';
import { byId, compare, inChunks, rowsById } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { unitsOf } from '../requests/requests.js';
import { amountOnBill, priceInUnit } from './amounts.js';
import { rowsNaming } from './goods-days.js';
import { pricesOfPlain } from './plain-prices.js';
import { taxesOn, writeTaxRows } from './tax-rows.js';
import { lastConfirmed, plainToBill, toBillOn } from './to-bill.js';

/**
 * **Bill**: rule 51 of docs/stages/03/design.md, for bills to customers, and *Settled Outside* of rule 60. One function for both sides: what `BILLS` says is nearly all that
 * differs.
 *
 * Nothing is held meanwhile. Two people who press at the same moment get two drafts of the same goods, and Post stops the second (rule 52).
 */
// ⛔ Written out: with a field of another object in it, the build cannot leave it out of a script that does not use it.
export const BILLS = {
  sales: { object: 'erp_sales_bill', field: 'sales_bill', party: 'customer', order: 'erp_sales_order', order_field: 'sales_order', reason: 'sale', by_terms: true },
  purchase: { object: 'erp_purchase_bill', field: 'purchase_bill', party: 'supplier', order: 'erp_purchase_order', order_field: 'purchase_order', reason: 'purchase', by_terms: false },
} as const satisfies Record<Side, unknown>;
export const MOST_LINES = 500; // of one document: rule 10

type Why = 'not_confirmed' | 'not_traded' | 'no_party' | 'nothing_open' | 'drafts' | 'before_tax';
/** A goods line, for the answer of a button. */
export interface Left {
  line: Row;
  /** The number of the order or movement. */
  document: string;
  /** Why it is on no new draft. */
  why?: Why;
  /** The drafts that have it. */
  drafts: string[];
}
interface GoodsLine extends Left {
  line: Row & { holds?: number | null };
  field: 'order_line' | 'movement_line';
  /** The order or movement. */
  from: Row;
  /** What is to bill and on no draft, as a whole number. */
  quantity: number;
}
export interface NewDraft {
  id: string;
  number: string;
  party: string;
  currency: string;
  total: string;
  lines: number;
}
export interface Proposed<Line extends Left = GoodsLine> {
  drafts: NewDraft[];
  /** Every goods line. */
  lines: Line[];
}
/** A goods line with what its line on the bill gets. */
type Going = GoodsLine & { values: BillLine };
interface BillLine {
  item: string;
  unit: string;
  base_unit: string;
  quantity: number;
  base_units_per_unit: number;
  base_quantity: number;
  price: number | null;
  discount: number;
  tax_rate: string | null;
  amount: number | null;
  description?: string | null;
}

const named = (names: string[]) => [...new Set(names)].sort(compare);
/** As a sentence has them, and not more than a person reads. */
export const listed = (names: string[]) => named(names).slice(0, 20).join(', ') + (named(names).length > 20 ? ', …' : '');

/** What of these lines is on drafts of these kinds, in base units by the line that `field` names, and the numbers of the drafts. What is *price only* takes nothing. */
export const onDrafts = async (ctx: Ctx, side: Side, field: GoodsLine['field'] | 'credited_line', ids: string[], kinds = ['bill', 'settled_outside']) => {
  const { object, field: bill } = BILLS[side];
  const lines = (await rowsNaming(ctx, `${object}_line`, field, ids, [field, bill, 'base_quantity', 'price_only'])).filter((line) => !line.price_only);
  const bills = await rowsById(ctx, object, lines.map((line) => line[bill]));
  const held = new Map<string, { quantity: number; drafts: string[] }>();
  for (const line of lines) {
    const { status, kind, bill_number } = bills.get(line[bill])!;
    if (status !== 'draft' || !kinds.includes(kind)) continue;
    const { quantity, drafts } = held.get(line[field]) ?? { quantity: 0, drafts: [] };
    held.set(line[field], { quantity: quantity + whole(line.base_quantity ?? 0), drafts: [...drafts, bill_number] });
  }
  return held;
};

/**
 * In the unit of the order or the movement when that comes out exactly and the unit still holds the same, else in the base unit: rule 36. *holds* is what the unit holds on the line. The
 * quantity of the line is taken as it says where it comes to the one that is to bill: rounded to the decimals of the item, that may be no whole number of units any more.
 */
export const inUnitOf = (line: Row, quantity: number, item: AppRecord<'erp_item'>, units: Awaited<ReturnType<typeof unitsOf>>, holds?: number | null) => {
  const base_unit = item.base_unit!;
  const inBaseUnit = { unit: base_unit, quantity: fromWhole(quantity), base_units_per_unit: 1 };
  const each = whole(holds ?? 0);
  const unit = units.get(line.item + '|' + line.unit);
  if (!line.unit || line.unit === base_unit || !each || !unit || whole(unit.base_units_per_unit) !== each) return inBaseUnit;
  const base_units_per_unit = fromWhole(each);
  const asOnLine = baseQuantity(line as Row & { line_number: number; quantity: number }, { code: item.code!, base_unit, decimals: item.decimals }, { base_units_per_unit });
  if (quantity === whole(asOnLine.base_quantity ?? 0)) return { unit: line.unit as string, quantity: Number(line.quantity), base_units_per_unit };
  const count = BigInt(quantity) * 100000n;
  return count % BigInt(each) === 0n ? { unit: line.unit as string, quantity: fromWhole(Number(count / BigInt(each))), base_units_per_unit } : inBaseUnit;
};

/** The platform refuses a bill in a currency that has no exchange rate for the day (rule 55). */
export const insertBill = async (ctx: Ctx, object: string, values: Record<string, unknown> & { currency: string }) => {
  try {
    return (await rowsOf(ctx, object).insert(values)) as Row;
  } catch (thrown) {
    const error = thrown as { code?: string; message?: string } | undefined;
    if (!/EXCHANGE_RATE_MISSING/.test(String(error?.code ?? '') + String(error?.message ?? ''))) throw thrown;
    throw { code: 'EXCHANGE_RATE_MISSING', params: { currency: values.currency, date: dayOf(ctx, new Date()) } };
  }
};

/**
 * Makes drafts of what is to bill on these goods lines, less what drafts hold already: one for each customer or supplier and currency, of 500 lines at most. The payment terms are those of the
 * order, and those of the customer or supplier where the order has none or there is no order (rule 54). A customer gets a draft for each set of terms. One paper of a supplier may be for orders
 * with different terms: then the draft has the supplier's (rule 69). Nobody owes what was *settled outside*, so terms do not split those drafts either (rule 60). `atMost` has how much of an order line
 * is wanted, in its base unit as a whole number, where that is not everything: from a receipt only what it brought and still keeps.
 */
export const proposeBills = async (
  ctx: Ctx, side: Side, { orderLines = [], movementLines = [], atMost = new Map() }: { orderLines?: string[]; movementLines?: string[]; atMost?: Map<string, number> }, { kind = 'bill', note = null }: { kind?: 'bill' | 'settled_outside'; note?: string | null } = {},
): Promise<Proposed> => {
  const { object, field: bill_field, party: whose, order: order_object, order_field, reason, by_terms } = BILLS[side];
  const ofCompany = await needCompanyCurrency(ctx);
  const ofOrders = [...(await rowsById(ctx, `${order_object}_line`, orderLines)).values()].map((line) => lastConfirmed(line));
  const orders = await rowsById(ctx, order_object, ofOrders.map((line) => line[order_field]));
  const ofMovements: Row[] = [...(await byId(ctx, 'erp_stock_movement_line', movementLines)).values()];
  const movements = await rowsById(ctx, 'erp_stock_movement', ofMovements.map((line) => line.stock_movement));
  const parties = await rowsById(ctx, `erp_${whose}`, [...orders.values(), ...movements.values()].map((one) => one[whose]));
  const items = await byId(ctx, 'erp_item', [...ofOrders, ...ofMovements].map((line) => line.item));
  const units = await unitsOf(ctx, [...items.keys()]);
  const held = new Map([...(await onDrafts(ctx, side, 'order_line', orderLines)), ...(await onDrafts(ctx, side, 'movement_line', movementLines))]);

  const lines: GoodsLine[] = [];
  const add = (line: GoodsLine['line'], from: Row, field: GoodsLine['field'], toBill: number, wrong: (hasGoods: boolean) => Why | undefined) => {
    const { quantity = 0, drafts = [] } = held.get(line.id) ?? {};
    const open = whole(toBill) - quantity;
    const wanted = atMost.get(line.id) ?? open;
    const why = wrong(false) || (whole(toBill) <= 0 ? 'nothing_open' : open <= 0 ? 'drafts' : wanted <= 0 ? 'nothing_open' : wrong(true));
    lines.push({ line, field, document: from.order_number ?? from.movement_number, from, quantity: Math.min(open, wanted), why, drafts });
  };
  for (const line of ofOrders) {
    const order = orders.get(line[order_field])!;
    add(line, order, 'order_line', toBillOn(line).to_bill_quantity, (hasGoods) =>
      hasGoods ? (kind === 'bill' && order.total_with_tax == null ? 'before_tax' : undefined) : ['confirmed', 'closed'].includes(order.status) ? undefined : 'not_confirmed');
  }
  for (const line of ofMovements) {
    const movement = movements.get(line.stock_movement)!;
    const traded = movement.status === 'posted' && movement.reason === reason;
    add(line, movement, 'movement_line', plainToBill(line, movement).to_bill_quantity, (hasGoods) => (hasGoods || (traded && movement[whose]) ? undefined : traded ? 'no_party' : 'not_traded'));
  }
  lines.sort((a, b) => compare(a.document, b.document) || a.line.line_number - b.line.line_number);

  const groups = new Map<string, { party: Row; currency: string; payment_terms: string | null; goes: GoodsLine[] }>();
  for (const goes of lines.filter(({ why }) => !why)) {
    const party = parties.get(goes.from[whose])!;
    const ofOrder = goes.field === 'order_line';
    const currency: string = ofOrder ? goes.from.currency : party.currency || ofCompany;
    const payment_terms: string | null = (ofOrder && goes.from.payment_terms) || party.payment_terms || null;
    const key = JSON.stringify([party.id, currency, ...(by_terms && kind === 'bill' ? [payment_terms] : [])]);
    if (!groups.has(key)) groups.set(key, { party, currency, payment_terms, goes: [] });
    const group = groups.get(key)!;
    if (group.payment_terms !== payment_terms) group.payment_terms = party.payment_terms || null;
    group.goes.push(goes);
  }
  const going = new Map<string, Going[]>();
  for (const [key, { party, currency, goes }] of groups) {
    const all = goes.map((one): Going => {
      const { line, field } = one;
      const item = items.get(line.item)!;
      const ofOrder = field === 'order_line';
      const holds = ofOrder ? line.holds : line.base_units_per_unit;
      const said = inUnitOf(line, one.quantity, item, units, holds);
      // Where it is on the drafts is noted on the line itself, which the answer has.
      return Object.assign(one, {
        values: {
          [field]: line.id, ...(ofOrder ? { [order_field]: line[order_field] } : {}), item: line.item, base_unit: item.base_unit!, ...said, base_quantity: fromWhole(one.quantity), amount: null,
          ...(ofOrder
            ? {
                description: line.description ?? null, discount: Number(line.discount ?? 0),
                // Only what is settled outside can be of an order from before orders had tax: then the rate of a new line (*Upgrading*).
                tax_rate: line.tax_rate ?? (one.from.total_with_tax == null ? party.tax_rate || item.tax_rate : null) ?? null,
                price: line.price == null || holds == null ? null : priceInUnit(Number(line.price), holds, said.base_units_per_unit),
              }
            : { discount: 0, tax_rate: party.tax_rate || item.tax_rate || null, price: null }),
        },
      });
    });
    const plain = all.filter(({ field }) => field === 'movement_line');
    const prices = await pricesOfPlain(ctx, side, { party: party.id, currency }, plain.map(({ line, from, values }) => ({ moved: line, movement_date: from.movement_date, values })));
    plain.forEach(({ values }, i) => { values.price = prices[i]; });
    for (const { values } of all) values.amount = amountOnBill(values, currency);
    going.set(key, all);
  }

  const drafts: Proposed['drafts'] = [];
  const sorted = [...groups].sort(([, a], [, b]) => compare(a.party.code, b.party.code) || compare(a.currency, b.currency) || compare(a.payment_terms ?? '', b.payment_terms ?? ''));
  if (sorted.length)
    await ctx.api.transaction(async () => {
      for (const [key, { party, currency, payment_terms }] of sorted)
        for (const some of inChunks(going.get(key)!, MOST_LINES)) {
          const { rows, totals } = await taxesOn(ctx, some.map(({ values }) => values), currency);
          const bill = await insertBill(ctx, object, { [whose]: party.id, currency, payment_terms, kind, note, last_line_number: some.length, ...totals });
          // `amount_typed` of a supplier's says to the hook of the approval that no person entered them.
          // With their numbers, so that the hook of the lines, which does the same for a person, passes them by.
          for (const page of inChunks(some.map(({ values }, i) => ({ [bill_field]: bill.id, line_number: i + 1, rate_date: bill.rate_date, ...(side === 'purchase' ? { amount_typed: null } : {}), ...values })), 100))
            await rowsOf(ctx, `${object}_line`).insert(page);
          await writeTaxRows(ctx, { object, field: bill_field }, bill.id, rows);
          drafts.push({ id: bill.id, number: bill.bill_number, party: party.name, currency, total: totals.total.toFixed(decimalsOf(currency)), lines: some.length });
          for (const one of some) one.drafts = [bill.bill_number];
        }
    }, { require: true });
  return { drafts, lines };
};

/**
 * What the dialog of the button shows, and for a list what became of each ticked row. `rowOf` answers the id of the row that a goods line belongs to, or of several. Refuses when there is no draft.
 */
export const answerBills = async (
  ctx: Pick<ActionContext, 'text'>, { drafts, lines }: Proposed<Left>, ticked: string[], rowOf: (line: Row) => string | string[],
  { code = 'NOTHING_TO_BILL', reasons = ['not_confirmed', 'not_traded', 'no_party', 'before_tax'] }: { code?: 'NOTHING_TO_BILL' | 'NOTHING_TO_CREDIT'; reasons?: Why[] } = {},
) => {
  const left = lines.filter(({ why }) => why);
  const documentsFor = (reason: Why) => listed(left.filter(({ why }) => why === reason).map(({ document }) => document));
  const onOthers = listed(left.filter(({ why }) => why === 'drafts').flatMap((line) => line.drafts));
  if (!drafts.length) {
    const found: Finding[] = reasons.filter(documentsFor).map((reason) => ({ reason, params: { documents: documentsFor(reason) } }));
    if (onOthers) found.push({ reason: 'drafts', params: { drafts: onOthers } });
    refuseAll(code, found.length ? found : [{ reason: 'nothing_open', params: { documents: documentsFor('nothing_open') } }]);
  }
  // A row is done when something of it is on a new draft. Else the list says why not, by what is most worth to know.
  const succeeded: string[] = [];
  const failed: { id: string; message: string }[] = [];
  for (const id of ticked) {
    const own = lines.filter(({ line }) => [rowOf(line)].flat().includes(id));
    if (own.some(({ why }) => !why)) {
      succeeded.push(id);
      continue;
    }
    const why = [...reasons, 'drafts' as const].find((reason) => own.some((line) => line.why === reason)) ?? 'nothing_open';
    failed.push({ id, message: await ctx.text(why, why === 'drafts' ? { drafts: listed(own.flatMap((line) => line.drafts)) } : {}) });
  }
  // A reason that left nothing out is not named: the dialog shows a field that is null as well.
  return {
    drafts, on_drafts: onOthers || undefined,
    ...Object.fromEntries(reasons.filter(documentsFor).map((reason) => [reason, documentsFor(reason)])),
    ...(ticked.length > 1 ? { succeeded, failed } : {}),
  };
};
