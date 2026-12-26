import { defineAction } from '@objectstack/spec/ui';
import { SIDES, type Side } from '../../src/objects/money';
import { POSTING_REFUSALS } from '../../src/posting/posting';
import { refusals } from '../../src/posting/refusals';
import { logicText, POSTS } from '../kit/logic-texts';

/**
 * The writes of rules that are not written yet, by the shared functions of src/logic/money, to race them and to measure what they cost. They check only what a trial is about:
 * ⛔ no rule is built from them. The tests of payments post and reverse suppliers' bills with them until card 6 of stage 3 has landed, and the stories of payments bills to customers too, which
 * the stories in bills/ post with the real buttons.
 */

const of = (side: Side) => {
  const { party, order, item, bill } = SIDES[side];
  return `
const [BILL, ORDER, ITEM, PARTY] = ['${bill}', '${order}', 'erp_${item}', '${party}'];
const [OF_BILL, OF_ORDER] = [BILL.slice('erp_'.length), ORDER.slice('erp_'.length)];
`;
};
/** Post of a bill or a credit on either side, with every write in the order of the design. The lines are plain ones, or of orders whose deposits it uses (rule 67). *Billed* is written for plain lines only.
 * `against` says what a credit is matched with (rule 58): the open items by id, as JSON, and the amount of each. */
const POST = `
const id = ctx.recordId;
return settle(ctx.record.bill_number, async () => {
  if (!(await takeDocument(BILL, id, 'draft', 'posted'))) throw { code: 'ALREADY_POSTED', params: { document: ctx.record.bill_number } };
  const linesOf = async () => ctx.api.object(BILL + '_line').find({ where: { [OF_BILL]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 });
  const goods = await byId('erp_stock_movement_line', (await linesOf()).map((line) => line.movement_line).filter(Boolean));
  const orderOf = async (lines) => new Map([...await byId(ORDER + '_line', lines.map((line) => line.order_line))].map(([line, { [OF_ORDER]: order }]) => [line, order]));
  const ofOrders = await orderOf(await linesOf());
  await takeBehind({ movements: [...goods.values()].map((line) => line.stock_movement), orders: [{ object: ORDER, ids: [...ofOrders.values()] }] });
  const all = await linesOf();
  const lines = all.filter((line) => line.movement_line);
  const bill = await ctx.api.object(BILL).findOne({ where: { id } });
  const orders = [...new Set(ofOrders.values())];
  const against = JSON.parse(input.against || '{}');
  const books = await openBooks(ITEM, bill.use_deposits && bill.kind === 'bill' ? await depositsFor(ITEM, orders) : Object.keys(against));
  const item = books.add({
    kind: bill.kind, party: bill[PARTY], currency: bill.currency, date: dayText(bill.bill_date), due_date: bill.due_date ? dayText(bill.due_date) : null, amount: bill.kind === 'credit' ? -bill.total : bill.total,
  });
  const rates = await byId('erp_tax_rate', all.map((line) => line.tax_rate));
  const { ofLines } = taxOf(all, new Map([...rates].map(([rate, { percentage }]) => [rate, Number(percentage)])), bill.currency);
  books.useDeposits(item, all.flatMap((line, i) => {
    const order = ofOrders.get(line.order_line) ?? (line.category && orders.length === 1 ? orders[0] : null);
    return order ? [{ order, amount: sumOf([line.amount, ofLines[i]], bill.currency) }] : [];
  }));
  for (const [other, amount] of Object.entries(against)) books.match(item, books.items.get(other), amount);
  const source = { source_object: BILL, source_record: id, source_document_number: bill.bill_number, reference: bill.supplier_bill_number || bill.reference };
  await books.writeItems(source);
  await writeBilled('erp_stock_movement_line', new Map(lines.map((line) => [line.movement_line, line.quantity])));
  await books.writeEntries(source);
  await ctx.api.object(BILL).update({ id, posted_at: new Date().toISOString() });
  return { lines: lines.length };
});
`;

/** Reverse of a bill at its shortest: what it does to open items. `bill_date` is that of the reversal. */
const REVERSE = `
const id = ctx.recordId;
return settle(ctx.record.bill_number, async (startAgain) => {
  if (!(await takeDocument(BILL, id, 'posted', 'reversed'))) throw { code: 'ALREADY_REVERSED', params: { document: ctx.record.bill_number } };
  const { [PARTY]: party, currency, kind, opening_amount, reference, today } = await ctx.api.object(BILL).findOne({ where: { id } });
  const books = await booksOfDocument(ITEM, { source_object: BILL, source_record: id }, startAgain);
  const date = input.bill_date || dayText(today);
  const reversal = await ctx.api.object(BILL).insert({ status: 'reversal', reverses: id, [PARTY]: party, currency, kind, opening_amount, reference, bill_date: date });
  books.reverse({ date, today: dayText(today) });
  const source = { source_object: BILL, source_record: reversal.id, source_document_number: reversal.bill_number };
  await books.writeItems(source);
  await books.writeEntries(source);
  return { bill_number: reversal.bill_number };
});
`;

/** The lines that Bill makes of a movement: numbered, with their amounts, so that the hook of the line has nothing to do. One write for each line, one for the tax, one for the bill. */
const FILL = `
const id = ctx.recordId;
const { movement, tax_rate } = input;
return ctx.api.transaction(async () => {
  const goods = await ctx.api.object('erp_stock_movement_line').find({ where: { stock_movement: movement }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 });
  const bill = await ctx.api.object('erp_sales_bill').findOne({ where: { id } });
  const Line = ctx.api.object('erp_sales_bill_line');
  for (const [i, line] of goods.entries()) await Line.insert({
    sales_bill: id, line_number: i + 1, movement_line: line.id, item: line.item, unit: line.unit, quantity: 1, base_units_per_unit: 1, base_quantity: 1, base_unit: line.unit, price: 10, amount: 10,
    tax_rate, rate_date: bill.rate_date,
  });
  const net = goods.length * 10;
  await ctx.api.object('erp_sales_bill_tax').insert({ sales_bill: id, tax_rate, percentage: 20, taxed_amount: net, tax: net / 5 });
  await ctx.api.object('erp_sales_bill').update({ id, last_line_number: goods.length, net, tax: net / 5, total: net + net / 5 });
  return { lines: goods.length };
}, { require: true });
`;

const SHARED = logicText({
  withCtx: {
    'goods/orders': ['takeDocument'], records: ['byId'], 'money/behind': ['takeBehind', 'writeBilled'], 'money/matching': ['booksOfDocument', 'depositsFor', 'openBooks', 'settle'],
  },
  plain: { days: ['dayText'], 'money/amounts': ['sumOf', 'taxOf'] },
});
const probe = (name: string, objectName: string, source: string, ...codes: Parameters<typeof refusals>) =>
  defineAction({
    name, label: name, objectName, type: 'script', locations: ['record'], refusals: refusals(...codes, ...POSTING_REFUSALS, 'MONEY_BUSY', 'ACCOUNTS_CLOSED', 'DOCUMENT_BUSY', 'DOCUMENT_NOT_FOUND'), body: { source: SHARED + source, ...POSTS },
  });

const DATE = [{ name: 'bill_date', label: 'bill_date', type: 'date' as const }];
const AGAINST = [{ name: 'against', label: 'against', type: 'text' as const }];
export const MONEY_PROBES = [
  { ...probe('probe_post_bill', 'erp_sales_bill', of('sales') + POST, 'ALREADY_POSTED'), params: AGAINST },
  { ...probe('probe_post_purchase_bill', 'erp_purchase_bill', of('purchase') + POST, 'ALREADY_POSTED'), params: AGAINST },
  { ...probe('probe_reverse_bill', 'erp_sales_bill', of('sales') + REVERSE, 'ALREADY_REVERSED'), params: DATE },
  { ...probe('probe_reverse_purchase_bill', 'erp_purchase_bill', of('purchase') + REVERSE, 'ALREADY_REVERSED'), params: DATE },
  { ...probe('probe_fill_bill', 'erp_sales_bill', FILL), params: ['movement', 'tax_rate'].map((name) => ({ name, label: name, type: 'text' as const })) },
  probe('probe_mark_reversed', 'erp_sales_bill', `await ctx.api.object('erp_sales_bill').update({ id: ctx.recordId, status: 'reversed' }); return {};`),
  probe('probe_write_total_again', 'erp_sales_bill', `await ctx.api.object('erp_sales_bill').update({ id: ctx.recordId, total: ctx.record.total }); return {};`),
];
