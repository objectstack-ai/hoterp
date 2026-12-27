import type { ActionContext } from '@objectstack/spec/ui';
import type { Side } from '../../objects/money.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { dayText } from '../days.js';
import { openTheOnly } from '../only-draft.js';
import { fromWhole, whole } from '../quantities.js';
import { byId, compare, inChunks, rowsById } from '../records.js';
import { unitsOf } from '../requests/requests.js';
import { priceInUnit } from './amounts.js';
import { answerBills, BILLS, inUnitOf, insertBill, listed, MOST_LINES, onDrafts, type Left, type NewDraft, type Proposed } from './billing.js';
import { billLinesLeft, creditAmounts, type LeftOfLine } from './left-to-credit.js';
import { rowsNaming } from './goods-days.js';
import { creditTaxesOn, writeTaxRows } from './tax-rows.js';
import { plainToBill, toBillOn } from './to-bill.js';

/**
 * **Credit**, for both sides: rules 57, 58 and 72 of docs/stages/03/design.md. Nothing is held meanwhile, as with Bill: two people who press at the same moment get two drafts of the same goods, and
 * Post stops the second.
 */

/** What goes on a draft: the line of a bill with what is left of it, and what the new line has besides. */
interface Going {
  row?: Left;
  of: LeftOfLine;
  values: Record<string, unknown>;
}
interface CreditDrafts extends Proposed<Left> {
  /** The numbers of the bills with a line below zero of which goods are credited. */
  deductions: string[];
}

/** One draft for each customer or supplier and currency, of 500 lines at most. */
const insertCredits = async (ctx: Ctx, side: Side, goes: Going[], left: Map<string, LeftOfLine>) => {
  const { object, field, party: whose, order_field } = BILLS[side];
  const groups = new Map<string, Going[]>();
  for (const one of goes) {
    const key = JSON.stringify([one.of.bill[whose], one.of.bill.currency]);
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  const parties = await rowsById(ctx, `erp_${whose}`, goes.map(({ of }) => of.bill[whose]));
  const drafts: NewDraft[] = [];
  const sorted = [...groups.values()].map((group) => ({ group, party: parties.get(group[0].of.bill[whose])!, currency: group[0].of.bill.currency as string }))
    .sort((a, b) => compare(a.party.code, b.party.code) || compare(a.currency, b.currency));
  if (sorted.length)
    await ctx.api.transaction(async () => {
      for (const { group, party, currency } of sorted)
        for (const some of inChunks(group, MOST_LINES)) {
          const lines = some.map(({ of: { line }, values }): Omit<Row, 'id'> => ({
            ...Object.fromEntries(['order_line', order_field, 'movement_line', 'item', 'category', 'description', 'tax_rate'].map((name) => [name, line[name] ?? null])), credited_line: line.id, ...values,
          }));
          const worked = creditAmounts(lines, left, currency).map((amounts, i) => ({ ...lines[i], ...amounts }));
          const { rows, totals } = await creditTaxesOn(ctx, worked, currency);
          const credit = await insertBill(ctx, object, { [whose]: party.id, currency, kind: 'credit', last_line_number: worked.length, ...totals });
          // With their numbers, so that the hook of the lines, which does the same for a person, passes them by.
          for (const page of inChunks(worked.map((line, i) => ({ [field]: credit.id, line_number: i + 1, rate_date: credit.rate_date, ...line })), 100))
            await rowsOf(ctx, `${object}_line`).insert(page);
          await writeTaxRows(ctx, { object, field }, credit.id, rows);
          drafts.push({ id: credit.id, number: credit.bill_number, party: party.name, currency, total: totals.total.toFixed(decimalsOf(currency)), lines: worked.length });
          for (const { row } of some) if (row) row.drafts = [credit.bill_number];
        }
    }, { require: true });
  return drafts;
};

/**
 * Makes drafts of what is *to credit* on these order lines, less what other drafts of credits hold, on the newest bill lines first. With `bill`, only on that bill. `movementLines` are goods that a
 * supplier billed without an order and whose receipt was reversed.
 */
export const proposeCredits = async (ctx: Ctx, side: Side, ids: string[], bill?: string, movementLines: string[] = []): Promise<CreditDrafts> => {
  const { object, field, order: order_object, order_field } = BILLS[side];
  const ofOrders = [...(await rowsById(ctx, `${order_object}_line`, ids)).values()];
  const orders = await rowsById(ctx, order_object, ofOrders.map((line) => line[order_field]));
  const plain = [...(await rowsById(ctx, 'erp_stock_movement_line', movementLines)).values()];
  const movements = await rowsById(ctx, 'erp_stock_movement', plain.map((line) => line.stock_movement));
  const naming = [...(await rowsNaming(ctx, `${object}_line`, 'order_line', ids, [field])), ...(await rowsNaming(ctx, `${object}_line`, 'movement_line', movementLines, [field]))];
  const bills = await rowsById(ctx, object, naming.map((line) => line[field]));
  const inForce = naming.filter((line) => {
    const { id, status, kind } = bills.get(line[field])!;
    return status === 'posted' && ['bill', 'settled_outside'].includes(kind) && (!bill || id === bill);
  });
  const left = await billLinesLeft(ctx, side, inForce.map(({ id }) => id));
  // The newest first.
  const ofBills = [...left.values()].sort((a, b) =>
    compare(dayText(b.bill.bill_date), dayText(a.bill.bill_date)) || compare(b.bill.bill_number, a.bill.bill_number) || b.line.line_number - a.line.line_number);
  const items = await byId(ctx, 'erp_item', [...ofOrders, ...plain].map((line) => line.item));
  const units = await unitsOf(ctx, [...items.keys()]);
  const held = new Map([...(await onDrafts(ctx, side, 'order_line', ids, ['credit'])), ...(await onDrafts(ctx, side, 'movement_line', movementLines, ['credit']))]);
  const heldOfBills = await onDrafts(ctx, side, 'credited_line', [...left.keys()], ['credit']);

  const rowFor = (line: Row, field: 'order_line' | 'movement_line', document: string, toCredit: number, isReady = true) => {
    const { quantity = 0, drafts = [] } = held.get(line.id) ?? {};
    const why: Left['why'] = !isReady ? 'not_confirmed' : toCredit <= 0 ? 'nothing_open' : toCredit <= quantity ? 'drafts' : undefined;
    return { line, field, document, quantity: toCredit - quantity, why, drafts };
  };
  const lines = [
    ...ofOrders.map((line) => {
      const { status, order_number } = orders.get(line[order_field])!;
      return rowFor(line, 'order_line', order_number, whole(toBillOn(line).to_credit_quantity), ['confirmed', 'closed'].includes(status));
    }),
    ...plain.map((line) => {
      const movement = movements.get(line.stock_movement)!;
      return rowFor(line, 'movement_line', movement.movement_number, whole(plainToBill(line, movement).not_here_quantity));
    }),
  ].sort((a, b) => compare(a.document, b.document) || a.line.line_number - b.line.line_number);
  const goes: Going[] = [];
  for (const row of lines.filter(({ why }) => !why)) {
    const ofRow = ofBills.filter(({ line }) => line[row.field] === row.line.id);
    let rest = row.quantity;
    for (const of of ofRow) {
      const quantity = Math.min(rest, Number(of.quantity) - (heldOfBills.get(of.line.id)?.quantity ?? 0));
      if (quantity <= 0) continue;
      rest -= quantity;
      const item = items.get(of.line.item)!;
      const holds = Number(of.line.base_units_per_unit);
      // In the unit of the bill, as Bill takes that of the order: the paper then has the same unit and the same price as the bill.
      const said = inUnitOf(of.line, quantity, item, units, holds);
      goes.push({ row, of, values: {
        ...said, base_unit: item.base_unit, base_quantity: fromWhole(quantity),
        price: priceInUnit(Number(of.line.price), holds, said.base_units_per_unit), discount: Number(of.line.discount ?? 0),
      } });
    }
    if (rest === row.quantity) {
      // Goods are to credit, but not on these bills: other drafts hold all that is left there, or nothing is.
      row.drafts = [...new Set(ofRow.flatMap(({ line }) => heldOfBills.get(line.id)?.drafts ?? []))];
      row.why = row.drafts.length ? 'drafts' : 'nothing_open';
    }
  }
  const below = await rowsNaming(ctx, `${object}_line`, field, goes.map(({ of }) => of.bill.id), ['amount', field]);
  const deductions = below.filter(({ amount }) => Number(amount) < 0).map((line) => bills.get(line[field])!.bill_number as string);
  return { drafts: await insertCredits(ctx, side, goes, left), lines, deductions };
};

/** Makes one draft, *price only*, with a line for each line of the bill of which something is left. What is given back on each is entered afterwards. */
export const proposePriceOnly = async (ctx: Ctx, side: Side, bill: string): Promise<CreditDrafts> => {
  const { object, field } = BILLS[side];
  const left = await billLinesLeft(ctx, side, (await rowsNaming(ctx, `${object}_line`, field, [bill], [])).map(({ id }) => id));
  const goes = [...left.values()].filter(({ amount }) => amount > 0n).sort((a, b) => a.line.line_number - b.line.line_number)
    .map((of): Going => ({ of, values: { price_only: true, quantity: 1, price: null, discount: 0 } }));
  return { drafts: await insertCredits(ctx, side, goes, left), lines: [], deductions: [] };
};

/** As `answerBills`. `bill` is the one on which Credit was pressed. */
export const answerCredits = async (ctx: Pick<ActionContext, 'text'>, side: Side, { deductions, ...proposed }: CreditDrafts, ticked: string[], rowOf: (line: Row) => string, bill?: Row) => {
  // Said of the bill, because that is what was pressed.
  if (bill && !proposed.drafts.length && !proposed.lines.some(({ why }) => why !== 'nothing_open')) throw { code: 'NOTHING_TO_CREDIT', reason: side === 'sales' ? 'nothing_back' : 'nothing_missing', params: { documents: bill.bill_number } };
  const answer = await answerBills(ctx, proposed, ticked, rowOf, { code: 'NOTHING_TO_CREDIT', reasons: ['not_confirmed'] });
  return openTheOnly(BILLS[side].object, proposed.drafts, { ...answer, deductions: listed(deductions) || undefined }, 'drafts');
};

/** From a posted bill: for goods that came back or are not here, and, *price only*, for a price that was too high. */
export const creditBill = async (ctx: ActionContext<'erp_sales_bill' | 'erp_purchase_bill', unknown>, side: Side, id: string, price_only?: boolean) => {
  const { object, field } = BILLS[side];
  const bill = (await rowsById(ctx, object, [id])).get(id);
  if (!bill) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { status, kind, bill_number: document } = bill;
  if (!['bill', 'settled_outside'].includes(kind)) throw { code: 'NOTHING_TO_CREDIT', reason: 'no_bill', params: { documents: document } };
  if (status === 'draft') throw { code: 'NOT_POSTED', params: { document } };
  if (status !== 'posted') throw { code: 'ALREADY_REVERSED', params: { document } };
  const lines = await rowsNaming(ctx, `${object}_line`, field, [id], ['order_line', 'movement_line']);
  // Goods that were sold without an order come back in a way that no bill sees.
  const [ofOrders, plain] = [lines.map((line) => line.order_line).filter(Boolean), side === 'purchase' ? lines.map((line) => line.movement_line).filter(Boolean) : []];
  const proposed = price_only ? await proposePriceOnly(ctx, side, id) : await proposeCredits(ctx, side, ofOrders, id, plain);
  return answerCredits(ctx, side, proposed, [id], () => id, bill);
};
