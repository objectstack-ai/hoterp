import type { AppRecord } from '@objectstack/spec/data';
import type { Side } from '../../objects/money.js';
import { refuseClosedAccounts } from '../accounts/closed.js';
import { callerMay, rowsOf, type Ctx, type Row } from '../context.js';
import type { AfterReverse, Reversed } from '../correct/correcting.js';
import { decimalsOf } from '../currencies.js';
import { dayText } from '../days.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import { needCompanyCurrency } from '../exchange-rates.js';
import { orderLines, takeDocument, type TakenOrder } from '../goods/orders.js';
import { baseQuantity, fromWhole, inDecimals, whole } from '../quantities.js';
import { byId, inChunks, rowsById } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { unitsOf } from '../requests/requests.js';
import { refuseFuture } from '../stock/posting.js';
import { amountOnBill, asNumber, priceInUnit, refuseDecimals, sumOf } from './amounts.js';
import { approvalAtPost, sayNeeded } from './approval-at-post.js';
import { askedOfBill } from './approval-of-bills.js';
import { takeBehind, takeOpenItems, writeBilled } from './behind.js';
import { daysFrom, goodsByDay, goodsKey, rowsNaming } from './goods-days.js';
import { differencesOn, notAccepted, withoutOrderPrice } from './differences.js';
import { booksOfDocument, depositsFor, openBooks, settle, type Books, type Item, type Undone } from './matching.js';
import { taxesOn, typedTaxes, writeTaxRows, type Taxes } from './tax-rows.js';
import { lastConfirmed } from './to-bill.js';

/**
 * Post, Reverse and *Change Due Date* of what is billed and credited: rules 52 to 60 of docs/stages/03/design.md, in the order of *How it is posted*. One function for both sides. What a credit needs
 * is in crediting.ts.
 */
export const POSTED = {
  sales: {
    object: 'erp_sales_bill', field: 'sales_bill', party: 'customer', item: 'erp_receivable', order: SALES_ORDER.object, order_field: SALES_ORDER.field, reason: 'sale',
    kept: ['billing_address', 'reference'] as string[], number: 'reference', number_missing: 'reference_missing',
    amounts: ['opening_amount', 'net', 'tax', 'total'], kept_on_line: [] as string[], kept_on_tax: [] as string[],
  },
  purchase: {
    object: 'erp_purchase_bill', field: 'purchase_bill', party: 'supplier', item: 'erp_payable', order: PURCHASE_ORDER.object, order_field: PURCHASE_ORDER.field, reason: 'purchase',
    kept: ['supplier_bill_number'] as string[], number: 'supplier_bill_number', number_missing: 'number_missing',
    amounts: ['opening_amount', 'net', 'tax', 'total', 'total_on_paper'], kept_on_line: ['for_goods_sent_back', 'amount_typed'] as string[], kept_on_tax: ['tax_typed'] as string[],
  },
} as const satisfies Record<Side, unknown>;
export type Of = (typeof POSTED)[Side];

/** What the platform answers for the document that was posted or made. */
interface Answer {
  id: string;
  bill_number: string;
}
/** A draft that Post has taken and is about to check, with its lines. `refuse` throws what is found wrong with it, when something is. */
export interface TakenBill {
  bill: Row;
  lines: Row[];
  date: string;
  today: string;
  refuse(found: Finding[]): void;
}
/** What a credit does in the place of what a bill does with its goods: `creditSteps` in crediting.ts. */
export interface CreditSteps {
  /** Checks everything. `credited` is what is given back of each bill, with tax. */
  post(ctx: Ctx, taken: TakenBill): Promise<{ goods: Goods; amounts: (number | null)[]; taxes: Taxes; credited: Map<string, number> }>;
  /** Before anything is written: what is wrong with billing the goods once more. */
  reverse(ctx: Ctx, reversed: { lines: Row[]; goods: Goods; date: string; today: string }): Promise<Finding[]>;
}

const dayOnly = (date: unknown) => (date ? dayText(date) : null);
const minus = (amount: unknown) => (amount == null ? null : 0 - Number(amount));
export const linesOfBill = (ctx: Ctx, { object, field }: Of, id: string) =>
  rowsOf(ctx, `${object}_line`).find({ where: { [field]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 }) as Promise<Row[]>;
export const inOwnTransaction = <T>(ctx: Ctx, work: () => Promise<T>) => ctx.api.transaction(work, { require: true });
/** The platform refuses an amount that it cannot convert. */
const converted = async <T>(write: () => Promise<T>, { currency, rate_date, bill_date }: { currency: string; rate_date?: unknown; bill_date?: unknown }) => {
  try {
    return await write();
  } catch (thrown) {
    const error = thrown as { code?: string; message?: string } | undefined;
    if (!/EXCHANGE_RATE_MISSING/.test(String(error?.code ?? '') + String(error?.message ?? ''))) throw thrown;
    throw { code: 'EXCHANGE_RATE_MISSING', params: { currency, date: dayOnly(rate_date ?? bill_date)! } };
  }
};

/** Step 2: holds the bills that these lines credit and the movements and orders whose goods they name, and then the `supplier` if one is given. Reads the goods lines after that. */
export const takeGoods = async (ctx: Ctx, { object, field, order, order_field }: Of, lines: Row[], supplier?: string) => {
  const read = async () => ({
    order_line: (await orderLines(ctx, `${order}_line`, lines.map((line) => line.order_line))) as Map<string, Row>,
    movement_line: await rowsById(ctx, 'erp_stock_movement_line', lines.map((line) => line.movement_line)),
  });
  const first = await read();
  const credited = await rowsById(ctx, `${object}_line`, lines.map((line) => line.credited_line), [field]);
  const { bills, movements, orders } = await takeBehind(ctx, {
    bills: { object, ids: [...credited.values()].map((line) => line[field]) },
    movements: [...first.movement_line.values()].map((line) => line.stock_movement),
    orders: [{ object: order, ids: [...first.order_line.values()].map((line) => line[order_field]), states: ['confirmed', 'closed'] }],
    supplier,
  });
  const now = await read();
  return {
    ...now, bills, movements, orders,
    orderOfLine: (line: Row): TakenOrder | undefined => {
      const ordered = now.order_line.get(line.order_line);
      return ordered && orders.get(ordered[order_field]);
    },
  };
};
export type Goods = Awaited<ReturnType<typeof takeGoods>>;
/** Why nothing is billed or reversed for an order, or undefined when it is confirmed or closed. */
export const orderState = ({ ready, status, first_confirmed_at }: TakenOrder) => (ready ? undefined : status === 'cancelled' ? 'order_cancelled' : first_confirmed_at ? 'order_reopened' : 'order_draft');
/** Step 4: how much of each goods line these lines bill, or less than before with a `sign` of -1. */
const writeAllBilled = async (ctx: Ctx, { order }: Of, lines: Row[], sign = 1) => {
  for (const [object, field] of [['erp_stock_movement_line', 'movement_line'], [`${order}_line`, 'order_line']] as const) {
    const sums = new Map<string, number>();
    for (const line of lines) if (line[field] && !line.price_only) sums.set(line[field], (sums.get(line[field]) ?? 0) + sign * whole(line.base_quantity));
    if (sums.size) await writeBilled(ctx, object, new Map([...sums].map(([id, quantity]) => [id, fromWhole(quantity)])));
  }
};

/** Whether a line has the unit of the line it names and is another number of base units: it was saved before that one was confirmed or posted with what the unit holds now. */
export const otherUnit = (line: Row, unit: unknown, holds: unknown) => line.unit === unit && holds != null && Number(line.base_units_per_unit) !== Number(holds);
/** What `other_unit` says then. `order` is the number of any document. */
export const otherUnitOf = (line: Row, holds: unknown, order: string, items: Map<string, Pick<AppRecord<'erp_item'>, 'code'>>) => ({
  order, goods: items.get(line.item)?.code ?? '', held: String(Number(line.base_units_per_unit)), holds: String(Number(holds)),
});

/**
 * Rule 51: the lines in a unit that is neither the base unit nor that of the line they name, when that unit holds something else by now than when they were saved. `unitNamed` answers the unit of what a line names.
 * The paper would say so many of a unit and mean another quantity.
 *
 * Rule 408 of docs/stages/07/design.md: the draft of a correction (`corrects`) is refused as well where the item has lost the unit, whatever the line names, since nobody can enter it any more.
 */
export const unitsChanged = async (ctx: Ctx, { corrects }: Row, lines: Row[], unitNamed: (line: Row) => unknown, items: Map<string, Pick<AppRecord<'erp_item'>, 'code'>>): Promise<Finding[]> => {
  const third = (line: Row) => line.unit !== unitNamed(line);
  const asked = lines.filter((line) => goodsKey(line) && !line.price_only && line.unit && line.unit !== line.base_unit && (corrects || third(line)));
  if (!asked.length) return [];
  const units = await unitsOf(ctx, asked.map((line) => line.item));
  return asked.flatMap((line): Finding[] => {
    const holds = units.get(line.item + '|' + line.unit)?.base_units_per_unit;
    if (corrects && holds == null) return [{ reason: 'unit_gone', params: { line: String(line.line_number), goods: items.get(line.item)?.code ?? '', unit: String(line.unit) } }];
    if (!third(line) || holds == null || Number(holds) === Number(line.base_units_per_unit)) return [];
    const { goods, held, holds: now } = otherUnitOf(line, holds, '', items);
    return [{ reason: 'unit_changed', params: { line: String(line.line_number), goods, held, holds: now } }];
  });
};

/** What is wrong with one line of a bill by itself, or with what it names. */
const wrongOnLine = (side: Side, line: Row, bill: Row, goods: Goods, { items, categories, parties }: {
  items: Map<string, Pick<AppRecord<'erp_item'>, 'code'>>; categories: Map<string, { active: boolean | null }>; parties: Map<string, Row>;
}) => {
  const { party: whose, reason: traded } = POSTED[side];
  const found: Finding[] = [];
  const outside = bill.kind === 'settled_outside';
  const say = (reason: string, params: Record<string, string> = {}) => found.push({ reason, params: { line: String(line.line_number), ...params } });
  const named = line.order_line || line.movement_line;
  if (!named) {
    if (outside) say('settled_goods');
    else if (line.item) say('goods_gone');
    else if (!line.category) say('names_nothing');
  } else if (line.category) say('names_two');
  // The hook of the line refuses both on a bill. They are there when the document was a credit as the line was saved, and its base quantity may be another one than its quantity says.
  if (line.credited_line || line.price_only) say('of_a_credit');
  // What was settled outside carries the amount that it was billed for there (rule 60).
  if (line.price == null && !(outside && line.amount_typed)) say('price_missing');
  if (line.category && categories.get(line.category)?.active === false) say('category_inactive');
  const nameOf = (party: string) => parties.get(party)?.name ?? '';
  if (line.order_line) {
    const ofOrder = goods.order_line.get(line.order_line);
    if (!ofOrder) return [...found, { reason: 'goods_gone', params: { line: String(line.line_number) } }];
    const ordered = lastConfirmed(ofOrder);
    const order = goods.orderOfLine(line)!;
    const params = { order: order.order_number };
    const state = orderState(order);
    if (order[whose] !== bill[whose]) say('other_party', { ...params, party: nameOf(bill[whose]), other_party: nameOf(order[whose]) });
    else if (order.currency !== bill.currency) say('other_currency', { ...params, currency: bill.currency, other_currency: order.currency });
    else if (state) say(state, params);
    else if (!outside && order.total_with_tax == null) say('before_tax', params);
    else {
      const price = ordered.price == null || ordered.holds == null ? null : priceInUnit(Number(ordered.price), ordered.holds, Number(line.base_units_per_unit));
      const same = (a: unknown, b: unknown) => (a == null || b == null ? a == b : Number(a) === Number(b));
      const otherPrice = !same(line.price, price) || Number(line.discount ?? 0) !== Number(ordered.discount ?? 0);
      // Of an order from before orders had tax, no rate was agreed.
      const otherRate = order.total_with_tax != null && (line.tax_rate || null) !== (ordered.tax_rate || null);
      // Rule 51: in the unit of the order line it is as many base units as there. It is not when the draft was saved before a Confirm that took another number. The price does not say so: half as much at
      // half the price is the same price of a base unit.
      if (otherUnit(line, ordered.unit, ordered.holds)) say('other_unit', otherUnitOf(line, ordered.holds, order.order_number, items));
      // The paper of a supplier may say something else than the order (rule 69). What was settled outside keeps its tax rate.
      else if (outside ? otherRate : side === 'sales' && (otherPrice || otherRate))
        say('order_changed', { ...params, goods: items.get(line.item)?.code ?? '' });
    }
  } else if (line.movement_line) {
    const moved = goods.movement_line.get(line.movement_line);
    if (!moved) return [...found, { reason: 'goods_gone', params: { line: String(line.line_number) } }];
    const movement = goods.movements.get(moved.stock_movement)!;
    const params = { movement: movement.movement_number };
    if (movement.status !== 'posted' || movement.reason !== traded || !movement[whose]) say('not_traded', params);
    else if (movement[whose] !== bill[whose]) say('other_movement', { ...params, party: nameOf(bill[whose]), other_party: nameOf(movement[whose]) });
    // The same as for an order: Post of the movement counts anew, after the line of this bill was saved.
    else if (otherUnit(line, moved.unit, moved.base_units_per_unit)) say('other_unit', otherUnitOf(line, moved.base_units_per_unit, movement.movement_number, items));
  }
  return found;
};

/** Rule 52: on no day from the bill date on is more billed than was delivered. */
const notDelivered = async (ctx: Ctx, lines: Row[], date: string, items: Map<string, Pick<AppRecord<'erp_item'>, 'code' | 'decimals'>>) => {
  const sums = new Map<string, { item: string; numbers: number[]; quantity: number }>();
  for (const line of lines) {
    const key = goodsKey(line);
    if (!key) continue;
    if (!sums.has(key)) sums.set(key, { item: line.item, numbers: [], quantity: 0 });
    sums.get(key)!.numbers.push(line.line_number);
    sums.get(key)!.quantity += whole(line.base_quantity);
  }
  if (!sums.size) return [];
  const days = await goodsByDay(ctx, 'sales', { orderLines: lines.map((line) => line.order_line).filter(Boolean), movementLines: lines.map((line) => line.movement_line).filter(Boolean) });
  const found: Finding[] = [];
  for (const [key, { item, numbers, quantity }] of sums) {
    const { code, decimals } = items.get(item)!;
    const states = daysFrom(days.get(key), date); // this bill among them, for it is posted by now
    const now = states[states.length - 1];
    const params = { line: numbers.join(', '), goods: code! };
    const inWords = (count: number) => inDecimals(count, Number(decimals));
    if (now.billed > now.moved) found.push({ reason: 'not_delivered', params: { ...params, quantity: inWords(quantity), delivered: inWords(now.moved), billed: inWords(now.billed - quantity) } });
    else {
      const short = states.find(({ billed, moved }) => billed > moved);
      if (short) found.push({ reason: 'not_delivered_then', params: { ...params, date: short.date } });
    }
  }
  return found;
};

/** Rule 67: what each order on the bill comes to with its tax, in the order of their first lines. Lines without goods count for the order when there is only one. */
const partsOfOrders = (lines: Row[], amounts: (number | null)[], ofLines: number[], goods: Goods, currency: string) => {
  const orderOf = lines.map((line) => goods.orderOfLine(line)?.id);
  const orders = [...new Set(orderOf.filter((id): id is string => Boolean(id)))];
  return orders.map((order) => ({
    order,
    amount: sumOf(lines.flatMap((line, i) => (orderOf[i] === order || (orders.length === 1 && !goodsKey(line)) ? [amounts[i], ofLines[i]] : [])), currency),
  }));
};

/** Rule 51: what rule 2 refuses was refused as the line was saved, and is once more, for the item can be kept in fewer decimals until its goods move. */
export const refuseUneven = (lines: Row[], items: Map<string, Pick<AppRecord<'erp_item'>, 'code' | 'decimals'>>) => {
  for (const line of lines.filter((one) => goodsKey(one) && !one.price_only)) {
    const item = items.get(line.item);
    const { refusal } = item ? baseQuantity(line as Row & { line_number: number; quantity: number }, { code: item.code!, base_unit: line.base_unit, decimals: item.decimals }, line as Row & { base_units_per_unit: number }) : {};
    if (refusal) throw refusal;
  }
};

/** A number without what people write in different ways: only its letters and digits, of any script (rule 69). */
const lettersAndDigits = (number: string) => number.replace(/[^\p{L}\p{Nd}]/gu, '');

/**
 * The number that an opening item had before, and that of a supplier's bill or credit: it is there, and on no other document in force of this customer or supplier (rules 60 and 69). A bill and a credit
 * may have the same, two opening items may not. They are held, so nobody posts another one meanwhile.
 *
 * On a supplier's document a number that is alike is refused too, until somebody ticks *Another Paper*.
 */
const numberWrong = async (ctx: Ctx, side: Side, bill: Row): Promise<Finding[]> => {
  const { object, party: whose, number: field, number_missing } = POSTED[side];
  const number = asNumber(bill[field]);
  if (!number) return [{ reason: number_missing, params: {} }];
  const party = bill[whose];
  const isCredit = ({ kind, opening_amount }: Row) => kind === 'credit' || (kind === 'opening' && Number(opening_amount) < 0);
  const all = await rowsNaming(ctx, object, whose, [party], ['bill_number', 'status', 'kind', 'opening_amount', 'bill_date', 'total', 'currency', 'posted_at', field]);
  const inForce = all.filter(({ id, status, kind }) => id !== bill.id && status === 'posted' && (side === 'sales' ? kind === 'opening' : kind !== 'settled_outside'));
  const compared = inForce.filter((one) => isCredit(one) === isCredit(bill) || (one.kind === 'opening' && bill.kind === 'opening'));
  const nameOfParty = async () => (await rowsById(ctx, `erp_${whose}`, [party], ['name'])).get(party)?.name ?? '';
  const same = compared.find((one) => asNumber(one[field]) === number);
  if (same) return [{ reason: 'number_taken', params: { party: await nameOfParty(), number, other: same.bill_number } }];
  const plain = lettersAndDigits(number);
  if (side === 'sales' || bill.another_paper || !plain) return [];
  const postedAt = ({ posted_at }: Row) => (posted_at ? new Date(posted_at).getTime() : 0);
  const [alike] = compared.filter((one) => lettersAndDigits(asNumber(one[field])) === plain).sort((a, b) => postedAt(b) - postedAt(a) || (a.bill_number < b.bill_number ? 1 : -1));
  if (!alike) return [];
  const params = { party: await nameOfParty(), number: asNumber(alike[field]), other: alike.bill_number, date: dayText(alike.bill_date), total: Number(alike.total).toFixed(decimalsOf(alike.currency)), currency: alike.currency };
  return [{ reason: 'number_alike', params }];
};

/** Rule 69: what is on the paper of a supplier. `total` is what the lines and the tax come to. */
export const paperWrong = async (ctx: Ctx, bill: Row, total: number): Promise<Finding[]> => {
  const found = await numberWrong(ctx, 'purchase', bill);
  const inMoney = (amount: unknown) => Number(amount).toFixed(decimalsOf(bill.currency));
  if (bill.total_on_paper == null) found.push({ reason: 'paper_missing', params: {} });
  else if (Number(bill.total_on_paper) !== total) found.push({ reason: 'paper_differs', params: { on_paper: inMoney(bill.total_on_paper), total: inMoney(total) } });
  return found;
};

/** The amount of each line and the tax, with what was typed over to match a supplier's paper (rule 69). */
export const amountsOf = async (ctx: Ctx, of: Of, { id, currency }: Row, lines: Row[]): Promise<{ amounts: (number | null)[]; taxes: Taxes }> => {
  const amounts = lines.map((line) => (line.amount_typed ? Number(line.amount) : amountOnBill(line as Row & { quantity: number; price: number | null }, currency)));
  const taxed = lines.map(({ tax_rate }, i) => ({ tax_rate, amount: amounts[i] }));
  const taxes = await taxesOn(ctx, taxed, currency);
  const typed = await typedTaxes(ctx, of, id, taxes.rows);
  return { amounts, taxes: typed.size ? await taxesOn(ctx, taxed, currency, typed) : taxes };
};

/** The open items of the bills that a credit names, which are held. What was settled outside has none. */
const itemsOfBills = async (ctx: Ctx, { object, item }: Of, ids: Iterable<string>) =>
  (await rowsNaming(ctx, item, 'source_record', ids, ['source_object'])).filter(({ source_object }) => source_object === object).map(({ id }) => id);

/** Posts a draft in a transaction of its own. The caller may post, and whether they may post this kind is checked here. */
export const postBill = (ctx: Ctx, side: Side, id: string, credit: CreditSteps): Promise<Answer> => sayNeeded(ctx, POSTED[side].object, id, () => inOwnTransaction(ctx, async () => {
  const of = POSTED[side];
  const [Bill, BillLine] = [rowsOf(ctx, of.object), rowsOf(ctx, `${of.object}_line`)];
  await needCompanyCurrency(ctx);
  // 1. The document's own status.
  if (!(await takeDocument(ctx, of.object, id, 'draft', 'posted'))) {
    const now = await Bill.findOne({ where: { id } });
    throw now ? { code: 'ALREADY_POSTED', params: { document: now.bill_number } } : { code: 'DOCUMENT_NOT_FOUND' };
  }
  const bill = (await Bill.findOne({ where: { id } })) as Row;
  const { kind, currency, bill_number: document } = bill;
  if (['opening', 'settled_outside'].includes(kind) && !callerMay(ctx, 'erp_manage_money')) throw { code: 'MONEY_FOR_MANAGER' };
  const [today, date] = [dayText(bill.today), dayText(bill.bill_date)];
  refuseFuture(date, today);
  await refuseClosedAccounts(ctx, date);
  const refuse = (found: Finding[]) => { if (found.length) refuseAll('BILL_NOT_POSTED', found, { document }); };
  const lines = await linesOfBill(ctx, of, id);
  if (lines.length > 500) throw { code: 'TOO_MANY_LINES', params: { document, lines: String(await BillLine.count({ where: { [of.field]: id } })) } };
  if (kind !== 'opening' && !lines.length) throw { code: 'NO_LINES', params: { document } };

  let taxes: Taxes = { rows: [], ofLines: [], totals: { net: 0, tax: 0, total: Number(bill.opening_amount ?? 0) } };
  let amounts: (number | null)[] = [];
  let goods: Goods | undefined;
  let credited = new Map<string, number>();
  if (kind === 'opening') {
    refuseDecimals(bill.opening_amount, currency);
    await takeBehind(ctx, { [of.party]: bill[of.party] });
    refuse([...(lines.length ? [{ reason: 'opening_lines' }] : []), ...(taxes.totals.total ? [] : [{ reason: 'opening_amount' }]), ...(await numberWrong(ctx, side, bill))]);
    // Rule 60: what is owed without a day is due at once.
    if (taxes.totals.total > 0) bill.due_date ??= date;
  } else if (kind === 'credit') {
    ({ goods, amounts, taxes, credited } = await credit.post(ctx, { bill, lines, date, today, refuse }));
  } else {
    // 2. The documents behind it, then everything is checked.
    goods = await takeGoods(ctx, of, lines, bill.supplier);
    const items = await byId(ctx, 'erp_item', lines.map((line) => line.item), ['code', 'decimals']);
    refuseUneven(lines, items);
    const categories = await byId(ctx, 'erp_bill_category', lines.map((line) => line.category), ['active']);
    const parties = await rowsById(ctx, `erp_${of.party}`, [bill[of.party], ...[...goods.orders.values(), ...goods.movements.values()].map((one) => (one as Row)[of.party])], ['name']);
    const found = lines.flatMap((line) => wrongOnLine(side, line, bill, goods!, { items, categories, parties }));
    found.push(...(await unitsChanged(ctx, bill, lines, (line) => {
      const ordered = goods!.order_line.get(line.order_line);
      return ordered ? lastConfirmed(ordered).unit : goods!.movement_line.get(line.movement_line)?.unit;
    }, items)));
    if (kind === 'settled_outside' && !String(bill.note ?? '').trim()) found.push({ reason: 'settled_note', params: {} });
    refuse(found);
    if (side === 'sales') refuse(await notDelivered(ctx, lines, date, items));
    ({ amounts, taxes } = await amountsOf(ctx, of, bill, lines));
    if (taxes.totals.total < 0) refuse([{ reason: 'total_below_zero', params: { total: taxes.totals.total.toFixed(decimalsOf(currency)) } }]);
    if (side === 'purchase' && kind === 'bill') {
      refuse(await paperWrong(ctx, bill, taxes.totals.total));
      const differences = notAccepted(bill, await differencesOn(ctx, bill, lines, { amounts, taxes }, goods, items));
      if (differences.length) refuseAll('DIFFERENCE_NOT_ACCEPTED', callerMay(ctx, 'erp_see_costs') ? differences : differences.map(withoutOrderPrice), { document }, null);
    }
  }

  // Rule 95, with Settings as they are now.
  const approval = side === 'purchase' ? approvalAtPost(ctx, bill, document, await askedOfBill(ctx, bill, lines, amounts, taxes.ofLines)) : undefined;

  // 3. The open items. What was settled outside, and what comes to nothing, is owed by nobody.
  const source = { source_object: of.object, source_record: id, source_document_number: document, reference: bill[of.number] };
  let books: Books | undefined;
  let owed: Item | undefined;
  if (kind !== 'settled_outside' && taxes.totals.total) {
    const parts = kind === 'bill' && bill.use_deposits ? partsOfOrders(lines, amounts, taxes.ofLines, goods!, currency) : [];
    books = await openBooks(ctx, of.item, parts.length ? await depositsFor(ctx, of.item, parts.map(({ order }) => order)) : await itemsOfBills(ctx, of, credited.keys()));
    const item = books.add({ kind, party: bill[of.party], currency, date, due_date: dayOnly(bill.due_date), amount: kind === 'credit' ? -taxes.totals.total : taxes.totals.total });
    owed = item;
    if (parts.length) books.useDeposits(item, parts);
    for (const [credits, amount] of credited)
      for (const theirs of [...books.items.values()].filter(({ source_record }) => source_record === credits)) books.match(item, theirs, amount);
    await books.writeItems(source);
  }
  // 4. Billed, the document itself, the entries.
  if (goods) await writeAllBilled(ctx, of, lines, kind === 'credit' ? -1 : 1);
  if (kind !== 'opening') await writeTaxRows(ctx, of, id, taxes.rows);
  // The total is written also when it is as it was: with that the platform converts it at the rate that is in force now (rule 55).
  await converted(() => Bill.update({ id, ...taxes.totals, ...(approval === undefined ? {} : { approval }), [of.item.slice('erp_'.length)]: owed?.id ?? null, ...(kind === 'opening' ? { due_date: dayOnly(bill.due_date) } : {}) }), { currency, rate_date: bill.rate_date, bill_date: bill.bill_date });
  const { exchange_rate } = (await Bill.findOne({ where: { id }, fields: ['id', 'exchange_rate'] }))!;
  for (const [i, line] of lines.entries()) {
    const written = { amount: amounts[i], ...(kind === 'credit' ? { tax: taxes.ofLines[i] } : {}) };
    if (Object.entries(written).some(([field, value]) => Number(line[field] ?? NaN) !== value) || Number(line.exchange_rate ?? 0) !== Number(exchange_rate ?? 0))
      await BillLine.update({ id: line.id, ...written });
  }
  await BillLine.update({ document_status: 'posted' }, { multi: true, where: { [of.field]: id } }); // `ofDocument` in src/objects/order-lines.ts
  if (books) await books.writeEntries(source);
  // ⛔ The last write: with it the hooks of src/hooks/costs.hook.ts work out what the goods cost, from the lines as they are now.
  await Bill.update({ id, posted_at: new Date().toISOString() });
  return { id, bill_number: document };
}));

/** The credits that name a line of this bill: those in force, and the last day on which one of the others was reversed. */
const creditsOf = async (ctx: Ctx, { object, field }: Of, lines: Row[]) => {
  const naming = await rowsNaming(ctx, `${object}_line`, 'credited_line', lines.map((line) => line.id), [field]);
  const credits = [...(await rowsById(ctx, object, naming.map((line) => line[field]), ['bill_number', 'status', 'kind'])).values()].filter(({ kind }) => kind === 'credit');
  const undone = await rowsNaming(ctx, object, 'reverses', credits.filter(({ status }) => status === 'reversed').map((credit) => credit.id), ['bill_date']);
  return {
    posted: credits.filter(({ status }) => status === 'posted').map(({ bill_number }) => bill_number as string).sort(),
    reversed_on: undone.map(({ bill_date }) => dayText(bill_date)).sort().pop(),
  };
};
/**
 * The date of the exchange rate for the reversal. The platform converts every amount by itself, with the rate that is in force on that date now, and a rate may have been entered or corrected since the
 * original was posted. Then it is another day on which the rate of the original is in force. Nothing when there is none any more.
 */
const rateDateFor = async (ctx: Ctx, { currency, exchange_rate, rate_date }: Row) => {
  const Rate = ctx.api.object('sys_exchange_rate');
  const [now] = await Rate.find({ where: { currency, effective_date: { $lte: dayText(rate_date) } }, orderBy: [{ field: 'effective_date', order: 'desc' }], limit: 1 });
  // The company's own currency has no rate, and is converted at 1.
  if (now ? Number(now.rate) === Number(exchange_rate) : Number(exchange_rate) === 1) return dayText(rate_date);
  const [same] = await Rate.find({ where: { currency, rate: Number(exchange_rate) }, orderBy: [{ field: 'effective_date', order: 'desc' }], limit: 1 });
  return same && dayText(same.effective_date);
};
export const COPIED = ['kind', 'currency', 'payment_terms', 'use_deposits', 'note', 'last_line_number'];
export const COPIED_ON_LINE = [
  'line_number', 'order_line', 'movement_line', 'credited_line', 'price_only', 'category', 'item', 'description', 'quantity', 'unit', 'base_units_per_unit', 'base_quantity', 'base_unit', 'price', 'discount',
  'tax_rate',
];
const taken = (row: Row, fields: string[]) => Object.fromEntries(fields.map((field) => [field, row[field] ?? null]));

/** With the goods behind it as they were taken, and what was undone. */
export interface ReversedBill extends Reversed {
  goods: Goods;
  undone: Undone;
}

/** Rule 59, for a caller who may reverse. `after` is what *Correct* does then, in the same transaction. `wanted` is the date asked for, or nothing for today. `number` is that of the bill as the caller read it. */
export const reverseBill = (ctx: Ctx, side: Side, { id, number }: { id: string; number: string }, wanted: string | undefined, credit: CreditSteps, after?: AfterReverse<ReversedBill>): Promise<Answer | object> => settle(ctx, number, async (startAgain) => {
  const of = POSTED[side];
  const [Bill, BillLine, Tax] = [rowsOf(ctx, of.object), rowsOf(ctx, `${of.object}_line`), rowsOf(ctx, `${of.object}_tax`)];
  // 1. The document's own status.
  const reversed = await takeDocument(ctx, of.object, id, 'posted', 'reversed');
  const original = (await Bill.findOne({ where: { id } })) as Row | null;
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { kind, currency, bill_number: document } = original;
  if (!reversed) {
    if (original.status === 'reversal') throw { code: 'IS_A_REVERSAL', reason: 'money', params: { document } };
    throw { code: original.status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
  }
  const [today, document_date] = [dayText(original.today), dayText(original.bill_date)];
  const date = wanted || today;
  if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
  refuseFuture(date, today);
  await refuseClosedAccounts(ctx, date);
  // 2. The documents behind it, then everything is checked.
  const lines = await linesOfBill(ctx, of, id);
  const goods = await takeGoods(ctx, of, lines);
  const found: Finding[] = [];
  for (const line of lines) {
    const order = goods.orderOfLine(line);
    // Only a bill that names the order can be there, and so it was confirmed once.
    if (order && !order.ready) found.push({ reason: order.status === 'cancelled' ? 'order_cancelled' : 'order_reopened', params: { line: String(line.line_number), order: order.order_number } });
  }
  if (kind === 'credit') found.push(...(await credit.reverse(ctx, { lines, goods, date, today })));
  const credits = await creditsOf(ctx, of, lines);
  if (credits.posted.length) found.push({ reason: 'has_credit', params: { credits: credits.posted.join(', ') } });
  else if (credits.reversed_on && credits.reversed_on > date) found.push({ reason: 'too_early', params: { date: credits.reversed_on } });
  const rate_date = await rateDateFor(ctx, original);
  const rateIsGone = { reason: 'rate_gone', params: { currency, rate: String(Number(original.exchange_rate)), date: dayText(original.rate_date) } };
  if (!rate_date) found.push(rateIsGone);
  if (found.length) refuseAll('BILL_NOT_REVERSED', found, { document });

  // The same document with the opposite amounts. Quantities stay above zero, as on the reversal of a delivery. With the rate of the original it has its company amounts too (rule 59).
  const books = await booksOfDocument(ctx, of.item, { source_object: of.object, source_record: id }, startAgain);
  const rate = { currency, rate_date };
  const reversal = (await converted(() => Bill.insert({
    ...taken(original, [...COPIED, of.party, ...of.kept]), rate_date, status: 'reversal', reverses: id, bill_date: date, due_date: null, posted_at: new Date().toISOString(),
    ...Object.fromEntries(of.amounts.map((field) => [field, minus(original[field])])),
  }), rate)) as Row;
  await BillLine.update({ document_status: 'reversed' }, { multi: true, where: { [of.field]: id } });
  for (const some of inChunks(lines, 100))
    await converted(() => BillLine.insert(some.map((line) => ({ ...taken(line, [...COPIED_ON_LINE, of.order_field, ...of.kept_on_line]), [of.field]: reversal.id, document_status: 'reversal', rate_date, amount: minus(line.amount), tax: minus(line.tax) }))), rate);
  for (const row of (await Tax.find({ where: { [of.field]: id }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 })) as Row[])
    await Tax.insert({ ...taken(row, ['tax_rate', 'percentage', ...of.kept_on_tax]), [of.field]: reversal.id, taxed_amount: minus(row.taxed_amount), tax: minus(row.tax) });

  // Somebody may have entered a rate at this very moment.
  const written = [[original, (await Bill.findOne({ where: { id: reversal.id } })) as Row], ...(await linesOfBill(ctx, of, reversal.id)).map((line, i) => [lines[i], line])];
  if (written.some(([one, other]) => Number(other.company_amount) !== minus(one.company_amount))) refuseAll('BILL_NOT_REVERSED', [rateIsGone], { document });

  // 3. and 4. What the original was matched with is open again, and the two are matched with each other.
  const source = { source_object: of.object, source_record: reversal.id, source_document_number: reversal.bill_number, reference: original[of.number] };
  books.reverse({ date, today });
  await books.writeItems(source);
  await writeAllBilled(ctx, of, lines, kind === 'credit' ? 1 : -1);
  await books.writeEntries(source);
  if (after) return after({ original, lines, date, today, reversal: reversal.bill_number, goods, undone: books.undone });
  return { id: reversal.id, bill_number: reversal.bill_number };
});

/** Rule 54: the due date of a posted bill and of its open item. */
export const changeDueDate = (ctx: Ctx, side: Side, id: string, due_date: string) => inOwnTransaction(ctx, async () => {
  const { object, item } = POSTED[side];
  const posted = await takeDocument(ctx, object, id, 'posted', 'posted');
  const bill = await rowsOf(ctx, object).findOne({ where: { id } });
  if (!bill) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { kind, status, bill_number: document } = bill;
  if (!posted) throw status === 'draft' ? { code: 'NOT_POSTED', params: { document } } : { code: 'ALREADY_REVERSED', params: { document } };
  if (kind !== 'bill' && !(kind === 'opening' && Number(bill.total) > 0)) throw { code: 'NO_DUE_DATE', params: { document } };
  // An opening item may have been due before the change-over (rule 60).
  if (kind === 'bill' && due_date < dayText(bill.bill_date)) throw { code: 'DUE_BEFORE_BILL', params: { due_date, bill_date: dayText(bill.bill_date) } };
  const own = await rowsOf(ctx, item).find({ where: { source_object: object, source_record: id }, fields: ['id'], limit: 100 });
  for (const held of (await takeOpenItems(ctx, item, own.map((one) => one.id))).keys()) await rowsOf(ctx, item).update({ id: held, due_date });
  await rowsOf(ctx, object).update({ id, due_date });
});
