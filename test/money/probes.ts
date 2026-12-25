import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS } from '../../src/posting/posting';
import { refusals } from '../../src/posting/refusals';
import { logicText, POSTS } from '../kit/logic-texts';

/**
 * The writes of rules that are not written yet, by the shared functions of src/logic/money, to race them and to measure what they cost. They check only what a trial is about:
 * ⛔ no rule is built from them, and no example is tested with them. Once cards 3 and 5 of stage 3 have landed, the tests press the real buttons and this file goes.
 */

/** Match at its shortest: takes 3.00 off one open item, as a payment does that another is matched with. */
const MATCH = `
return ctx.api.transaction(async () => {
  const item = (await takeOpenItems('erp_receivable', [ctx.recordId])).get(ctx.recordId);
  if (Number(item.open_amount) < 3) throw { code: 'NOT_MATCHED', params: {}, reasons: [{ reason: 'nothing_open', params: { item: item.source_document_number } }] };
  await writeOpen('erp_receivable', item, fromWhole(whole(item.open_amount) - whole(3)));
  await ctx.api.object('erp_receivable_entry').insert({
    receivable: item.id, entry_date: '2026-01-02', kind: 'matched', amount: -3, currency: item.currency, source_object: item.source_object, source_record: item.source_record,
    source_document_number: item.source_document_number, posted_by: ctx.user.id, posted_at: new Date().toISOString(),
  });
  return { open: item.open_amount };
}, { require: true });
`;

/** Post of a bill of plain lines, with every write in the order of the design. */
const POST = `
const id = ctx.recordId;
return ctx.api.transaction(async () => {
  if (!(await takeDocument('erp_sales_bill', id, 'draft', 'posted'))) throw { code: 'ALREADY_POSTED', params: { document: ctx.record.bill_number } };
  const linesOf = async () => ctx.api.object('erp_sales_bill_line').find({ where: { sales_bill: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 });
  const goods = await byId('erp_stock_movement_line', (await linesOf()).map((line) => line.movement_line).filter(Boolean));
  await takeBehind({ movements: [...goods.values()].map((line) => line.stock_movement) });
  const lines = (await linesOf()).filter((line) => line.movement_line);
  const bill = await ctx.api.object('erp_sales_bill').findOne({ where: { id } });
  const source = { source_object: 'erp_sales_bill', source_record: id, source_document_number: bill.bill_number, currency: bill.currency };
  const date = String(bill.bill_date).slice(0, 10);
  const item = await ctx.api.object('erp_receivable').insert({ ...source, customer: bill.customer, kind: 'bill', item_date: date, due_date: bill.due_date, amount: bill.total, open_amount: bill.total });
  await writeBilled('erp_stock_movement_line', new Map(lines.map((line) => [line.movement_line, line.quantity])));
  await ctx.api.object('erp_receivable_entry').insert({
    ...source, receivable: item.id, entry_date: date, kind: 'posted', amount: bill.total, posted_by: ctx.user.id, posted_at: new Date().toISOString(),
  });
  await ctx.api.object('erp_sales_bill').update({ id, posted_at: new Date().toISOString() });
  return { lines: lines.length };
}, { require: true });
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
  withCtx: { 'goods/orders': ['takeDocument'], records: ['byId'], 'money/behind': ['takeBehind', 'takeOpenItems', 'writeOpen', 'writeBilled'] }, plain: { quantities: ['whole', 'fromWhole'] },
});
const probe = (name: string, objectName: string, source: string, ...codes: Parameters<typeof refusals>) =>
  defineAction({
    name, label: name, objectName, type: 'script', locations: ['record'], refusals: refusals(...codes, ...POSTING_REFUSALS, 'MONEY_BUSY', 'DOCUMENT_BUSY', 'DOCUMENT_NOT_FOUND'), body: { source: SHARED + source, ...POSTS },
  });

export const MONEY_PROBES = [
  probe('probe_match', 'erp_receivable', MATCH, 'NOT_MATCHED'),
  probe('probe_post_bill', 'erp_sales_bill', POST, 'ALREADY_POSTED'),
  { ...probe('probe_fill_bill', 'erp_sales_bill', FILL), params: ['movement', 'tax_rate'].map((name) => ({ name, label: name, type: 'text' as const })) },
  probe('probe_mark_reversed', 'erp_sales_bill', `await ctx.api.object('erp_sales_bill').update({ id: ctx.recordId, status: 'reversed' }); return {};`),
  probe('probe_write_total_again', 'erp_sales_bill', `await ctx.api.object('erp_sales_bill').update({ id: ctx.recordId, total: ctx.record.total }); return {};`),
];
