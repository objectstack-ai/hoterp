import type { Side } from '../objects/money.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';
import { ORDERS } from '../posting/orders.js';
import { DECIMALS_OF, PRICING } from '../posting/pricing.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import type { RefusalCode } from '../posting/refusals.js';
import { AMOUNTS, TYPED_AMOUNTS } from './amounts.js';
import { BEHIND } from './behind.js';
import { CREDITS } from './crediting.js';
import { DIFFERENCES } from './differences.js';
import { goodsDays } from './goods-days.js';
import { MATCHING } from './matching.js';
import { TAX_ROWS } from './tax-rows.js';
import { LAST_CONFIRMED } from './to-bill.js';

/**
 * Post, Reverse and *Change Due Date* of what is billed and credited: rules 52 to 60 of docs/stages/03/design.md, in the order of *How it is posted*. One text for both sides. What a credit needs
 * is in crediting.ts.
 *
 * The source text goes behind the posting routine (`postingBody`) and in front of the action's own source. ⛔ Never copy it by hand.
 */
export interface PostingBills {
  /** Posts a draft in a transaction of its own. The caller may post, and whether they may post this kind is checked here. */
  postBill(id: string): Promise<{ id: string; bill_number: string }>;
  /** Rule 59, for a caller who may reverse. `wanted` is the date asked for, or nothing for today. */
  reverseBill(id: string, wanted?: string): Promise<{ id: string; bill_number: string }>;
  /** Rule 71, for a caller who may accept differences. Any later change of the bill takes it back. */
  acceptDifference(id: string): Promise<void>;
  /** Rule 54: the due date of a posted bill and of its open item. */
  changeDueDate(id: string, due_date: string): Promise<void>;
}

const SIDES = {
  sales: { object: 'erp_sales_bill', field: 'sales_bill', party: 'customer', item: 'erp_receivable', order: SALES_ORDER.object, order_field: SALES_ORDER.field, reason: 'sale', kept: ['billing_address', 'reference'], number: 'reference', number_missing: 'reference_missing' },
  purchase: { object: 'erp_purchase_bill', field: 'purchase_bill', party: 'supplier', item: 'erp_payable', order: PURCHASE_ORDER.object, order_field: PURCHASE_ORDER.field, reason: 'purchase', kept: ['supplier_bill_number'], number: 'supplier_bill_number', number_missing: 'number_missing' },
} satisfies Record<Side, unknown>;

const BILL_REFUSALS = [
  ...POSTING_REFUSALS, 'DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'MONEY_BUSY', 'DOCUMENT_BUSY', 'EXCHANGE_RATE_MISSING', 'ACCOUNTS_CLOSED',
] satisfies RefusalCode[];
export const POST_BILL_REFUSALS = [...BILL_REFUSALS, 'ALREADY_POSTED', 'MONEY_FOR_MANAGER', 'NO_LINES', 'TOO_MANY_LINES', 'AMOUNT_DECIMALS', 'BILL_NOT_POSTED'] satisfies RefusalCode[];
/** On the purchase side as well. */
export const POST_PURCHASE_BILL_REFUSALS = [...POST_BILL_REFUSALS, 'DIFFERENCE_NOT_ACCEPTED'] satisfies RefusalCode[];
export const ACCEPT_REFUSALS = [...BILL_REFUSALS, 'ALREADY_POSTED', 'NO_DIFFERENCE'] satisfies RefusalCode[];
export const REVERSE_BILL_REFUSALS = [...BILL_REFUSALS, 'NOT_POSTED', 'ALREADY_REVERSED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY', 'BILL_NOT_REVERSED'] satisfies RefusalCode[];

export const DUE_DATE_REFUSALS = [...BILL_REFUSALS, 'NOT_POSTED', 'ALREADY_REVERSED', 'NO_DUE_DATE', 'DUE_BEFORE_BILL'] satisfies RefusalCode[];

/** `pricing` is `PRICING` where prices are looked for as well. */
const shared = (side: Side, pricing = DECIMALS_OF) => `${ORDERS}${BEHIND}${pricing}${AMOUNTS}${TAX_ROWS}${goodsDays(side)}
const BILL = ${JSON.stringify(SIDES[side])};
const Bill = ctx.api.object(BILL.object);
const BillLine = ctx.api.object(BILL.object + '_line');
const dayOnly = (date) => (date ? String(date).slice(0, 10) : null);
const inMoney = (amount, currency) => Number(amount).toFixed(decimalsOf(currency));
const minus = (amount) => (amount == null ? null : 0 - Number(amount));
const linesOfBill = (id) => BillLine.find({ where: { [BILL.field]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
const inOwnTransaction = (work) => ctx.api.transaction(work, { require: true });
/** The platform refuses an amount that it cannot convert. */
const converted = async (write, { currency, rate_date, bill_date }) => {
  try {
    return await write();
  } catch (error) {
    if (!/EXCHANGE_RATE_MISSING/.test(String(error?.code ?? '') + String(error?.message ?? ''))) throw error;
    throw { code: 'EXCHANGE_RATE_MISSING', params: { currency, date: dayOnly(rate_date ?? bill_date) } };
  }
};

/** Step 2: holds the bills that these lines credit and the movements and orders whose goods they name, and then the \`supplier\` if one is given. Reads the goods lines after that. */
const takeGoods = async (lines, supplier) => {
  const read = async () => ({
    order_line: await orderLines(BILL.order + '_line', lines.map((line) => line.order_line)),
    movement_line: await byId('erp_stock_movement_line', lines.map((line) => line.movement_line)),
  });
  const first = await read();
  const credited = await byId(BILL.object + '_line', lines.map((line) => line.credited_line), [BILL.field]);
  const { bills, movements, orders } = await takeBehind({
    bills: { object: BILL.object, ids: [...credited.values()].map((line) => line[BILL.field]) },
    movements: [...first.movement_line.values()].map((line) => line.stock_movement),
    orders: [{ object: BILL.order, ids: [...first.order_line.values()].map((line) => line[BILL.order_field]), states: ['confirmed', 'closed'] }],
    supplier,
  });
  return { ...(await read()), bills, movements, orders };
};
const orderOfLine = (goods, line) => {
  const ordered = goods.order_line.get(line.order_line);
  return ordered && goods.orders.get(ordered[BILL.order_field]);
};
/** Why nothing is billed or reversed for an order, or undefined when it is confirmed or closed. */
const orderState = ({ ready, status, first_confirmed_at }) => (ready ? undefined : status === 'cancelled' ? 'order_cancelled' : first_confirmed_at ? 'order_reopened' : 'order_draft');
/** How much of each goods line these lines bill, as whole numbers. */
const billedBy = (lines, sign = 1) => {
  const sums = { order_line: new Map(), movement_line: new Map() };
  for (const line of lines)
    for (const field of ['order_line', 'movement_line'])
      if (line[field] && !line.price_only) sums[field].set(line[field], (sums[field].get(line[field]) ?? 0) + sign * whole(line.base_quantity));
  return sums;
};
/** Step 4. */
const writeAllBilled = async (sums) => {
  for (const [object, changes] of [['erp_stock_movement_line', sums.movement_line], [BILL.order + '_line', sums.order_line]])
    if (changes.size) await writeBilled(object, new Map([...changes].map(([id, quantity]) => [id, fromWhole(quantity)])));
};
`;

/**
 * `amountsOf(bill, lines)`: the amount of each line and the tax, with what was typed over to match a supplier's paper (rule 69). `creditTaxesOf(bill, lines)`: the same tax on a credit, whose lines
 * have their amounts and their tax already.
 */
const AMOUNTS_OF = `
const amountsOf = async ({ id, currency }, lines) => {
  const amounts = lines.map((line) => (line.amount_typed ? Number(line.amount) : amountOnBill(line, currency)));
  const taxed = lines.map(({ tax_rate }, i) => ({ tax_rate, amount: amounts[i] }));
  const taxes = await taxesOn(taxed, currency);
  const typed = await typedTaxes(BILL, id, taxes.rows);
  return { amounts, taxes: typed.size ? await taxesOn(taxed, currency, typed) : taxes };
};
const creditTaxesOf = async ({ id, currency }, lines) => {
  const taxes = await creditTaxesOn(lines, currency);
  const typed = await typedTaxes(BILL, id, taxes.rows);
  return typed.size ? creditTaxesOn(lines, currency, typed) : taxes;
};
`;

/** `postBill(id)`. `postCredit` takes the place of what a bill does with its goods, after the lines of a credit are read: that of crediting.ts. */
export const postingBill = (side: Side, postCredit: string) => `${side === 'sales' ? shared(side) : shared(side, PRICING)}${LAST_CONFIRMED}${TYPED_AMOUNTS}${MATCHING}${AMOUNTS_OF}${side === 'sales' ? '' : DIFFERENCES}
const asNumber = (text) => String(text ?? '').trim().toUpperCase();
/**
 * The number that an opening item had before, and that of a supplier's bill or credit: it is there, and on no other document in force of this customer or supplier (rules 60 and 69). A bill and a credit
 * may have the same, two opening items may not. They are held, so nobody posts another one meanwhile.
 */
const numberWrong = async (bill) => {
  const number = asNumber(bill[BILL.number]);
  if (!number) return [{ reason: BILL.number_missing, params: {} }];
  const party = bill[BILL.party];
  const isCredit = ({ kind, opening_amount }) => kind === 'credit' || (kind === 'opening' && Number(opening_amount) < 0);
  const inForce = await Bill.find({
    where: { [BILL.party]: party, status: 'posted', id: { $ne: bill.id }, ${side === 'sales' ? "kind: 'opening'" : "[BILL.number]: number, kind: { $ne: 'settled_outside' }"} },
    fields: ['id', 'bill_number', 'kind', 'opening_amount', BILL.number], limit: 5000,
  });
  const other = inForce.find((one) => asNumber(one[BILL.number]) === number && (isCredit(one) === isCredit(bill) || (one.kind === 'opening' && bill.kind === 'opening')));
  if (!other) return [];
  return [{ reason: 'number_taken', params: { party: (await byId('erp_' + BILL.party, [party], ['name'])).get(party)?.name ?? '', number, other: other.bill_number } }];
};${side === 'sales' ? '' : `
/** Rule 69: what is on the paper of a supplier. \`total\` is what the lines and the tax come to. */
const paperWrong = async (bill, total) => {
  const found = await numberWrong(bill);
  if (bill.total_on_paper == null) found.push({ reason: 'paper_missing', params: {} });
  else if (Number(bill.total_on_paper) !== total) found.push({ reason: 'paper_differs', params: { on_paper: inMoney(bill.total_on_paper, bill.currency), total: inMoney(total, bill.currency) } });
  return found;
};`}
/** What is wrong with one line of a bill by itself, or with what it names. */
const wrongOnLine = (line, bill, goods, { items, categories, parties }) => {
  const found = [];
  const outside = bill.kind === 'settled_outside';
  const say = (reason, params = {}) => found.push({ reason, params: { line: String(line.line_number), ...params } });
  const named = line.order_line || line.movement_line;
  if (!named) {
    if (outside) say('settled_goods');
    else if (line.item) say('goods_gone');
    else if (!line.category) say('names_nothing');
  } else if (line.category) say('names_two');
  if (line.credited_line || line.price_only) say('not_a_credit');
  if (line.price == null) say('price_missing');
  if (line.category && categories.get(line.category)?.active === false) say('category_inactive');
  const nameOf = (party) => parties.get(party)?.name ?? '';
  if (line.order_line) {
    if (!goods.order_line.has(line.order_line)) return [...found, { reason: 'goods_gone', params: { line: String(line.line_number) } }];
    const ordered = lastConfirmed(goods.order_line.get(line.order_line));
    const order = orderOfLine(goods, line);
    const params = { order: order.order_number };
    const state = orderState(order);
    if (order[BILL.party] !== bill[BILL.party]) say('other_party', { ...params, party: nameOf(bill[BILL.party]), other_party: nameOf(order[BILL.party]) });
    else if (order.currency !== bill.currency) say('other_currency', { ...params, currency: bill.currency, other_currency: order.currency });
    else if (state) say(state, params);
    else if (!outside && order.total_with_tax == null) say('before_tax', params);
    else {
      // Of an order from before orders had tax, no rate was agreed.
      const otherRate = order.total_with_tax != null && (line.tax_rate || null) !== (ordered.tax_rate || null);${side === 'sales' ? `
      const price = ordered.price == null || ordered.holds == null ? null : priceInUnit(Number(ordered.price), ordered.holds, Number(line.base_units_per_unit));
      const same = (a, b) => (a == null || b == null ? a == b : Number(a) === Number(b));
      if (otherRate || (!outside && (!same(line.price, price) || Number(line.discount ?? 0) !== Number(ordered.discount ?? 0))))` : `
      // The paper of a supplier may say something else than the order (rule 69). What was settled outside keeps its tax rate.
      if (outside && otherRate)`}
        say('order_changed', { ...params, goods: items.get(line.item)?.code ?? '' });
    }
  } else if (line.movement_line) {
    const moved = goods.movement_line.get(line.movement_line);
    if (!moved) return [...found, { reason: 'goods_gone', params: { line: String(line.line_number) } }];
    const movement = goods.movements.get(moved.stock_movement);
    const params = { movement: movement.movement_number };
    if (movement.status !== 'posted' || movement.reason !== BILL.reason || !movement[BILL.party]) say('not_traded', params);
    else if (movement[BILL.party] !== bill[BILL.party]) say('other_movement', { ...params, party: nameOf(bill[BILL.party]), other_party: nameOf(movement[BILL.party]) });
  }
  return found;
};
${side === 'sales' ? `/** Rule 52: on no day from the bill date on is more billed than was delivered. */
const notDelivered = async (lines, date, items) => {
  const sums = new Map();
  for (const line of lines) {
    const key = goodsKey(line);
    if (!key) continue;
    if (!sums.has(key)) sums.set(key, { item: items.get(line.item), numbers: [], quantity: 0 });
    sums.get(key).numbers.push(line.line_number);
    sums.get(key).quantity += whole(line.base_quantity);
  }
  if (!sums.size) return [];
  const days = await goodsByDay({ orderLines: lines.map((line) => line.order_line).filter(Boolean), movementLines: lines.map((line) => line.movement_line).filter(Boolean) });
  const found = [];
  for (const [key, { item, numbers, quantity }] of sums) {
    const states = daysFrom(days.get(key), date); // this bill among them, for it is posted by now
    const now = states[states.length - 1];
    const params = { line: numbers.join(', '), goods: item.code };
    const inWords = (count) => inDecimals(count, Number(item.decimals));
    if (now.billed > now.moved) found.push({ reason: 'not_delivered', params: { ...params, quantity: inWords(quantity), delivered: inWords(now.moved), billed: inWords(now.billed - quantity) } });
    else {
      const short = states.find(({ billed, moved }) => billed > moved);
      if (short) found.push({ reason: 'not_delivered_then', params: { ...params, date: short.date } });
    }
  }
  return found;
};
` : ''}/** Rule 67: what each order on the bill comes to with its tax, in the order of their first lines. Lines without goods count for the order when there is only one. */
const partsOfOrders = (lines, amounts, ofLines, goods, currency) => {
  const orderOf = lines.map((line) => orderOfLine(goods, line)?.id);
  const orders = [...new Set(orderOf.filter(Boolean))];
  return orders.map((order) => ({
    order,
    amount: sumOf(lines.flatMap((line, i) => (orderOf[i] === order || (orders.length === 1 && !goodsKey(line)) ? [amounts[i], ofLines[i]] : [])), currency),
  }));
};
/** The open items of the bills that a credit names, which are held. What was settled outside has none. */
const itemsOfBills = async (ids) => (await rowsNaming(BILL.item, 'source_record', ids, ['source_object'])).filter(({ source_object }) => source_object === BILL.object).map(({ id }) => id);

const postBill = (id) => inOwnTransaction(async () => {
  // 1. The document's own status.
  if (!(await takeDocument(BILL.object, id, 'draft', 'posted'))) {
    const now = await Bill.findOne({ where: { id } });
    throw now ? { code: 'ALREADY_POSTED', params: { document: now.bill_number } } : { code: 'DOCUMENT_NOT_FOUND' };
  }
  const bill = await Bill.findOne({ where: { id } });
  const { kind, currency, bill_number: document } = bill;
  if (['opening', 'settled_outside'].includes(kind) && !callerMay('erp_manage_money')) throw { code: 'MONEY_FOR_MANAGER' };
  const [today, date] = [dayOnly(bill.today), dayOnly(bill.bill_date)];
  refuseFuture(date, today);
  await refuseClosedAccounts(date);
  const refuse = (found) => { if (found.length) refuseAll('BILL_NOT_POSTED', found, { document }); };
  const lines = await linesOfBill(id);
  if (lines.length > 500) throw { code: 'TOO_MANY_LINES', params: { document, lines: String(await BillLine.count({ where: { [BILL.field]: id } })) } };
  if (kind !== 'opening' && !lines.length) throw { code: 'NO_LINES', params: { document } };

  let taxes = { rows: [], ofLines: [], totals: { net: 0, tax: 0, total: Number(bill.opening_amount ?? 0) } };
  let amounts = [];
  let goods;
  const credited = new Map(); // what a credit gives back of each bill, with tax
  if (kind === 'opening') {
    refuseDecimals(bill.opening_amount, currency);
    await takeBehind({ [BILL.party]: bill[BILL.party] });
    refuse([...(lines.length ? [{ reason: 'opening_lines' }] : []), ...(taxes.totals.total ? [] : [{ reason: 'opening_amount' }]), ...(await numberWrong(bill))]);
    // Rule 60: what is owed without a day is due at once.
    if (taxes.totals.total > 0) bill.due_date ??= date;
  } else if (kind === 'credit') {${postCredit}
  } else {
    // 2. The documents behind it, then everything is checked.
    goods = await takeGoods(lines${side === 'sales' ? '' : ', bill.supplier'});
    const items = await byId('erp_item', lines.map((line) => line.item), ['code', 'decimals'${side === 'sales' ? '' : ", 'may_exceed_percent'"}]);
    const categories = await byId('erp_bill_category', lines.map((line) => line.category), ['active']);
    const parties = await byId('erp_' + BILL.party, [bill[BILL.party], ...[...goods.orders.values(), ...goods.movements.values()].map((one) => one[BILL.party])], ['name']);
    const found = lines.flatMap((line) => wrongOnLine(line, bill, goods, { items, categories, parties }));
    if (kind === 'settled_outside' && !String(bill.note ?? '').trim()) found.push({ reason: 'settled_note', params: {} });
    refuse(found);${side === 'sales' ? `
    refuse(await notDelivered(lines, date, items));` : ''}
    ({ amounts, taxes } = await amountsOf(bill, lines));
    if (taxes.totals.total < 0) refuse([{ reason: 'total_below_zero', params: { total: inMoney(taxes.totals.total, currency) } }]);${side === 'sales' ? '' : `
    if (kind === 'bill') {
      refuse(await paperWrong(bill, taxes.totals.total));
      const differences = notAccepted(bill, await differencesOn(bill, lines, { amounts, taxes }, goods, items));
      if (differences.length) refuseAll('DIFFERENCE_NOT_ACCEPTED', differences, { document }, null);
    }`}
  }

  // 3. The open items. What was settled outside, and what comes to nothing, is owed by nobody.
  const source = { source_object: BILL.object, source_record: id, source_document_number: document };
  let books;
  if (kind !== 'settled_outside' && taxes.totals.total) {
    const parts = kind === 'bill' && bill.use_deposits ? partsOfOrders(lines, amounts, taxes.ofLines, goods, currency) : [];
    const others = parts.length ? await depositsFor(BILL.item, parts.map(({ order }) => order)) : await itemsOfBills([...credited.keys()]);
    books = await openBooks(BILL.item, others);
    const item = books.add({ kind, party: bill[BILL.party], currency, date, due_date: dayOnly(bill.due_date), amount: kind === 'credit' ? -taxes.totals.total : taxes.totals.total });
    if (parts.length) books.useDeposits(item, parts);
    for (const [credits, amount] of credited)
      for (const theirs of [...books.items.values()].filter(({ source_record }) => source_record === credits)) books.match(item, theirs, amount);
    await books.writeItems(source);
  }
  // 4. Billed, the document itself, the entries.
  if (goods) await writeAllBilled(billedBy(lines, kind === 'credit' ? -1 : 1));
  if (kind !== 'opening') await writeTaxRows(BILL, id, taxes.rows);
  // The total is written also when it is as it was: with that the platform converts it at the rate that is in force now (rule 55).
  await converted(() => Bill.update({ id, ...taxes.totals, ...(kind === 'opening' ? { due_date: dayOnly(bill.due_date) } : {}), posted_at: new Date().toISOString() }), bill);
  const { exchange_rate } = await Bill.findOne({ where: { id }, fields: ['id', 'exchange_rate'] });
  for (const [i, line] of lines.entries()) {
    const written = { amount: amounts[i], ...(kind === 'credit' ? { tax: taxes.ofLines[i] } : {}) };
    if (Object.entries(written).some(([field, value]) => Number(line[field] ?? NaN) !== value) || Number(line.exchange_rate ?? 0) !== Number(exchange_rate ?? 0))
      await BillLine.update({ id: line.id, ...written });
  }
  if (books) await books.writeEntries(source);
  return { id, bill_number: document };
});
`;

/** `acceptDifference(id)`, for the bill of a supplier. */
export const acceptingDifference = `${shared('purchase', PRICING)}${LAST_CONFIRMED}${AMOUNTS_OF}${CREDITS}${DIFFERENCES}
const acceptDifference = (id) => inOwnTransaction(async () => {
  // Nobody changes it meanwhile.
  const isDraft = await takeDocument(BILL.object, id, 'draft', 'draft');
  const bill = await Bill.findOne({ where: { id } });
  if (!bill) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { bill_number: document } = bill;
  if (!isDraft) throw { code: 'ALREADY_POSTED', params: { document } };
  const lines = await linesOfBill(id);
  const goods = await takeGoods(lines);
  // Post says what else is wrong. What has no price yet is no difference, and an entered one takes the acceptance back.
  const known = lines.filter((line) => (line.price != null || line.amount_typed) && (!line.order_line || goods.order_line.has(line.order_line)) && (!line.movement_line || goods.movement_line.has(line.movement_line)));
  const items = await byId('erp_item', known.map((line) => line.item), ['code', 'decimals', 'may_exceed_percent']);
  const differences = async () => {
    if (bill.kind === 'bill') return differencesOn(bill, known, await amountsOf(bill, known), goods, items);
    if (bill.kind !== 'credit') return [];
    const worked = creditAmounts(known, await billLinesLeft(known.map((line) => line.credited_line), id), bill.currency);
    return typedOver(bill, known, { amounts: worked.map(({ amount }) => amount), taxes: await creditTaxesOf(bill, known.map((line, i) => ({ ...line, ...worked[i] }))) }, items);
  };
  const found = await differences();
  if (!found.length) throw { code: 'NO_DIFFERENCE', params: { document } };
  await Bill.update({ id, accepted_differences: acceptedOf(found), difference_accepted_by: ctx.user.id, difference_accepted_at: new Date().toISOString() });
});
`;

/** `reverseBill(id, wanted)`. `reverseCredit` adds to `found` what is wrong with reversing a credit, before anything is written: that of crediting.ts. */
export const reversingBill = (side: Side, reverseCredit: string) => `${shared(side)}${MATCHING}
/** The credits that name a line of this bill: those in force, and the last day on which one of the others was reversed. */
const creditsOf = async (lines) => {
  const naming = await rowsNaming(BILL.object + '_line', 'credited_line', lines.map((line) => line.id), [BILL.field]);
  const credits = [...(await byId(BILL.object, naming.map((line) => line[BILL.field]), ['bill_number', 'status', 'kind'])).values()].filter(({ kind }) => kind === 'credit');
  const undone = await rowsNaming(BILL.object, 'reverses', credits.filter(({ status }) => status === 'reversed').map((credit) => credit.id), ['bill_date']);
  return {
    posted: credits.filter(({ status }) => status === 'posted').map(({ bill_number }) => bill_number).sort(),
    reversed_on: undone.map(({ bill_date }) => dayOnly(bill_date)).sort().pop(),
  };
};
/**
 * The date of the exchange rate for the reversal. The platform converts every amount by itself, with the rate that is in force on that date now, and a rate may have been entered or corrected since the
 * original was posted. Then it is another day on which the rate of the original is in force. Nothing when there is none any more.
 */
const rateDateFor = async ({ currency, exchange_rate, rate_date }) => {
  const Rate = ctx.api.object('sys_exchange_rate');
  const [now] = await Rate.find({ where: { currency, effective_date: { $lte: dayOnly(rate_date) } }, orderBy: [{ field: 'effective_date', order: 'desc' }], limit: 1 });
  // The company's own currency has no rate, and is converted at 1.
  if (now ? Number(now.rate) === Number(exchange_rate) : Number(exchange_rate) === 1) return dayOnly(rate_date);
  const [same] = await Rate.find({ where: { currency, rate: Number(exchange_rate) }, orderBy: [{ field: 'effective_date', order: 'desc' }], limit: 1 });
  return same && dayOnly(same.effective_date);
};
const reverseBill = (id, wanted) => settle(ctx.record.bill_number, async () => {
  // 1. The document's own status.
  const reversed = await takeDocument(BILL.object, id, 'posted', 'reversed');
  const original = await Bill.findOne({ where: { id } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { kind, bill_number: document } = original;
  if (!reversed) {
    if (original.status === 'reversal') throw { code: 'IS_A_REVERSAL', reason: 'money', params: { document } };
    throw { code: original.status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
  }
  const [today, document_date] = [dayOnly(original.today), dayOnly(original.bill_date)];
  const date = wanted || today;
  if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
  refuseFuture(date, today);
  await refuseClosedAccounts(date);
  // 2. The documents behind it, then everything is checked.
  const lines = await linesOfBill(id);
  const goods = await takeGoods(lines);
  const found = [];
  for (const line of lines) {
    const order = orderOfLine(goods, line);
    // Only a bill that names the order can be there, and so it was confirmed once.
    if (order && !order.ready) found.push({ reason: order.status === 'cancelled' ? 'order_cancelled' : 'order_reopened', params: { line: String(line.line_number), order: order.order_number } });
  }
  if (kind === 'credit') {${reverseCredit}}
  const credits = await creditsOf(lines);
  if (credits.posted.length) found.push({ reason: 'has_credit', params: { credits: credits.posted.join(', ') } });
  else if (credits.reversed_on > date) found.push({ reason: 'too_early', params: { date: credits.reversed_on } });
  const rate_date = await rateDateFor(original);
  const { currency } = original;
  const rateIsGone = { reason: 'rate_gone', params: { currency, rate: String(Number(original.exchange_rate)), date: dayOnly(original.rate_date) } };
  if (!rate_date) found.push(rateIsGone);
  if (found.length) refuseAll('BILL_NOT_REVERSED', found, { document });

  // The same document with the opposite amounts. Quantities stay above zero, as on the reversal of a delivery. With the rate of the original it has its company amounts too (rule 59).
  const books = await booksOfDocument(BILL.item, { source_object: BILL.object, source_record: id });
  const kept = Object.fromEntries(['kind', BILL.party, 'currency', 'payment_terms', 'use_deposits', 'note', 'last_line_number', ...BILL.kept].map((field) => [field, original[field] ?? null]));
  const rate = { currency, rate_date };
  const reversal = await converted(() => Bill.insert({
    ...kept, rate_date, status: 'reversal', reverses: id, bill_date: date, due_date: null, posted_at: new Date().toISOString(),
    ...Object.fromEntries(['opening_amount', 'net', 'tax', 'total'${side === 'sales' ? '' : ", 'total_on_paper'"}].map((field) => [field, minus(original[field])])),
  }), rate);
  for (const some of inChunks(lines, 100))
    await converted(() => BillLine.insert(some.map((line) => ({
      ...Object.fromEntries([
        'line_number', 'order_line', 'movement_line', 'credited_line', 'price_only', 'category', 'item', 'description', 'quantity', 'unit', 'base_units_per_unit', 'base_quantity', 'base_unit', 'price', 'discount',
        'tax_rate',${side === 'sales' ? '' : " 'for_goods_sent_back', 'amount_typed',"}
      ].map((field) => [field, line[field] ?? null])),
      [BILL.field]: reversal.id, rate_date, amount: minus(line.amount), tax: minus(line.tax),
    }))), rate);
  for (const { tax_rate, percentage, taxed_amount, tax${side === 'sales' ? '' : ', tax_typed'} } of await ctx.api.object(BILL.object + '_tax').find({ where: { [BILL.field]: id }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 }))
    await ctx.api.object(BILL.object + '_tax').insert({ [BILL.field]: reversal.id, tax_rate, percentage, taxed_amount: minus(taxed_amount), tax: minus(tax)${side === 'sales' ? '' : ', tax_typed'} });

  // Somebody may have entered a rate at this very moment.
  const written = [[original, await Bill.findOne({ where: { id: reversal.id } })], ...(await linesOfBill(reversal.id)).map((line, i) => [lines[i], line])];
  if (written.some(([one, other]) => Number(other.company_amount) !== minus(one.company_amount))) refuseAll('BILL_NOT_REVERSED', [rateIsGone], { document });

  // 3. and 4. What the original was matched with is open again, and the two are matched with each other.
  const source = { source_object: BILL.object, source_record: reversal.id, source_document_number: reversal.bill_number };
  books.reverse({ date, today });
  await books.writeItems(source);
  await writeAllBilled(billedBy(lines, kind === 'credit' ? 1 : -1));
  await books.writeEntries(source);
  return { id: reversal.id, bill_number: reversal.bill_number };
});
`;

/** `changeDueDate(id, due_date)`. */
export const changingDueDate = (side: Side) => `${shared(side)}
const changeDueDate = (id, due_date) => inOwnTransaction(async () => {
  const posted = await takeDocument(BILL.object, id, 'posted', 'posted');
  const bill = await Bill.findOne({ where: { id } });
  if (!bill) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { kind, status, bill_number: document } = bill;
  if (!posted) throw status === 'draft' ? { code: 'NOT_POSTED', params: { document } } : { code: 'ALREADY_REVERSED', params: { document } };
  if (kind !== 'bill' && !(kind === 'opening' && Number(bill.total) > 0)) throw { code: 'NO_DUE_DATE', params: { document } };
  // An opening item may have been due before the change-over (rule 60).
  if (kind === 'bill' && due_date < dayOnly(bill.bill_date)) throw { code: 'DUE_BEFORE_BILL', params: { due_date, bill_date: dayOnly(bill.bill_date) } };
  const own = await ctx.api.object(BILL.item).find({ where: { source_object: BILL.object, source_record: id }, fields: ['id'], limit: 100 });
  for (const { id: item } of (await takeOpenItems(BILL.item, own.map((one) => one.id))).values()) await ctx.api.object(BILL.item).update({ id: item, due_date });
  await Bill.update({ id, due_date });
});
`;
