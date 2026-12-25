import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS } from '../../../src/posting/posting';
import { refusals } from '../../../src/posting/refusals';
import { WORK_ORDER_REFUSALS } from '../../../src/production/work-orders';
import { logicText, POSTS } from '../../kit/logic-texts';

/**
 * The writes of rules that are not written yet, to measure what they cost and to race them. They check only what a trial is about:
 * ⛔ no rule is built from them, and no example is tested with them. Once cards 5 to 8 of stage 4 have landed, the trials press the real buttons
 * and this file goes.
 */

/** Release at its shortest: what is required is what a line has for one piece, times the pieces. */
const RELEASE = `
const id = ctx.recordId;
return ctx.api.transaction(async () => {
  if (!(await takeDocument('erp_work_order', id, 'draft', 'released'))) throw { code: 'DOCUMENT_BUSY' };
  const order = await ctx.api.object('erp_work_order').findOne({ where: { id } });
  for (const material of await materialsOf(id)) {
    const required_quantity = fromWhole(whole(material.base_quantity) * order.quantity);
    await ctx.api.object('erp_work_order_material').update({ id: material.id, required_quantity, planned_quantity: required_quantity, still_needed_quantity: required_quantity, released: true });
  }
  const operations = await operationsOf(id);
  for (const [i, operation] of operations.entries())
    await ctx.api.object('erp_work_order_operation').update({ id: operation.id, reported: true, released: true, left_to_do_quantity: order.quantity, ready_quantity: i ? 0 : order.quantity });
  await ctx.api.object('erp_work_order').update({ id, revision: 1, first_released_at: new Date().toISOString(), to_make_quantity: order.quantity, open_quantity: order.quantity });
  return {};
}, { require: true });
`;

/** Report on an operation, with every write that rules 115 to 118 and 129 have. Pressed on an operation, as the button of *To Do* is. */
const REPORT = `
const operation_id = ctx.recordId;
const { work_order } = ctx.record;
const good = whole(input.good_quantity || 0);
const pieces = good + whole(input.scrapped_quantity || 0);
const Work = ctx.api.object('erp_work_order');
const product = await ctx.api.object('erp_item').findOne({ where: { id: (await Work.findOne({ where: { id: work_order } })).product } });
const rowsOf = ({ order, materials, operations }, report, batch) => {
  const at = operations.findIndex(({ id }) => id === operation_id);
  const operation = operations[at];
  const date = String(order.today).slice(0, 10);
  const processed = whole(operation.good_quantity) + whole(operation.scrapped_quantity) + pieces;
  const source = (line, line_number) => ({ object: 'erp_production_report', record: report.id, line, line_number, document_number: report.report_number || '-' });
  const takes = materials.filter((material) => material.how_taken === 'when_reported' && (material.operation ? material.operation === operation_id : at === 0))
    .map((material) => ({ material, due: Math.ceil((whole(material.required_quantity) * processed) / whole(order.to_make_quantity) - 1e-6) }))
    .map(({ material, due }) => ({ material, due, more: due - whole(material.taken_quantity) }))
    .filter(({ more }) => more > 0);
  const rows = takes.map(({ material, more }) => ({
    item: material.item, warehouse: material.warehouse, batch: null, quantity: -fromWhole(more), up_to: true, unit: material.base_unit, date, reason: 'used_in_making', source: source(material.id, material.line_number),
  }));
  const last = at === operations.length - 1;
  if (last && good) rows.push({ item: order.product, warehouse: order.product_warehouse, batch, quantity: fromWhole(good), unit: order.base_unit, date, reason: 'made', source: source(report.id, 0) });
  return { rows, takes, operation, next: operations[at + 1], last, date };
};
const seen = { order: await Work.findOne({ where: { id: work_order } }), materials: await materialsOf(work_order), operations: await operationsOf(work_order) };
let batch = null;
if (product.batch_tracked && good) {
  const Batch = ctx.api.object('erp_batch');
  const batch_number = input.batch_number || seen.order.order_number;
  const find = () => Batch.findOne({ where: { item: product.id, batch_number } });
  batch = await find();
  if (!batch) {
    try { batch = await Batch.insert({ item: product.id, batch_number }); } catch (error) { batch = await find(); if (!batch) throw error; }
  }
  batch = batch.id;
}
await createMissingBalances(rowsOf(seen, { id: '-' }, batch).rows);
return ctx.api.transaction(async () => {
  const report = await ctx.api.object('erp_production_report').insert({
    work_order, operation: operation_id, good_quantity: fromWhole(good), scrapped_quantity: fromWhole(pieces - good), batch, status: 'posted', posted_at: new Date().toISOString(),
    report_anyway: !!input.report_anyway, person: ctx.user.id,
  });
  const now = await takeWorkOrder(work_order);
  const { rows, takes, operation, next, last, date } = rowsOf(now, report, batch);
  if (pieces > whole(operation.ready_quantity)) throw { code: 'MORE_THAN_GIVEN', params: { operation: operation.name, processed: String(fromWhole(pieces)), given: String(operation.ready_quantity), before: '-', document: '-' } };
  await postRows({ today: date, date, rows, check: async (balances, taken) => {
    if (!input.report_anyway && taken.some((some) => some.taken < some.asked))
      throw { code: 'MATERIALS_MISSING', params: { pieces: '0' }, reasons: [{ reason: 'item', params: { item: '-', warehouse: '-', asked: '-', there: '-' } }] };
    for (const [i, { material, due }] of takes.entries()) {
      const total = whole(material.taken_quantity) + whole(taken[i].taken);
      await ctx.api.object('erp_work_order_material').update({
        id: material.id, taken_quantity: fromWhole(total), used_quantity: fromWhole(total), owed_quantity: fromWhole(Math.max(0, due - total)),
        still_needed_quantity: fromWhole(Math.max(0, whole(material.required_quantity) - total)),
      });
    }
    const Operation = ctx.api.object('erp_work_order_operation');
    const passed = whole(operation.good_quantity) + good;
    await Operation.update({
      id: operation_id, good_quantity: fromWhole(passed), scrapped_quantity: fromWhole(whole(operation.scrapped_quantity) + pieces - good),
      ready_quantity: fromWhole(whole(operation.ready_quantity) - pieces), left_to_do_quantity: fromWhole(whole(now.order.to_make_quantity) - passed),
    });
    if (next) await Operation.update({ id: next.id, ready_quantity: fromWhole(whole(next.ready_quantity) + good) });
    if (last) await Work.update({ id: work_order, made_quantity: fromWhole(passed), open_quantity: fromWhole(whole(now.order.to_make_quantity) - passed) });
    await ctx.api.object('erp_production_report_cost').insert({ report: report.id, hourly_rate: 36 });
  } });
  return { report_number: report.report_number, id: report.id, taken: takes.length };
}, { require: true });
`;

/** Post of an issue. A line that names an item only adds it to the released order, as rule 110 has it when the order does not have the item. */
const POST_ISSUE = `
const id = ctx.recordId;
const issue = ctx.record;
const Material = ctx.api.object('erp_work_order_material');
const linesOf = () => ctx.api.object('erp_material_issue_line').find({ where: { material_issue: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 });
const date = String(issue.issue_date).slice(0, 10);
const rowsOf = (lines) => lines.map((line) => ({
  item: line.item, warehouse: issue.warehouse, batch: line.batch, quantity: -line.quantity, unit: line.base_unit, date, reason: 'used_in_making',
  source: { object: 'erp_material_issue', record: id, line: line.id, line_number: line.line_number, document_number: issue.issue_number },
}));
await createMissingBalances(rowsOf(await linesOf()));
return ctx.api.transaction(async () => {
  if (!(await takeDocument('erp_material_issue', id, 'draft', 'posted'))) throw { code: 'ALREADY_POSTED', params: { document: issue.issue_number } };
  const { materials } = await takeWorkOrder(issue.work_order);
  const lines = await linesOf();
  await postRows({ today: date, date, rows: rowsOf(lines), check: async () => {
    const known = new Map(materials.map((material) => [material.id, material]));
    let number = materials.length;
    for (const line of lines) {
      const material = known.get(line.material) || (await Material.insert({
        work_order: issue.work_order, line_number: ++number, item: line.item, base_quantity: 0, base_unit: line.base_unit, how_taken: 'by_hand', warehouse: issue.warehouse, released: true,
      }));
      const issued = whole(material.issued_quantity || 0) + whole(line.quantity);
      await Material.update({ id: material.id, issued_quantity: fromWhole(issued), used_quantity: fromWhole(issued), still_needed_quantity: fromWhole(Math.max(0, whole(material.required_quantity || 0) - issued)) });
      await ctx.api.object('erp_material_issue_line').update({ id: line.id, material: material.id, base_units_per_unit: 1, base_quantity: line.quantity });
    }
    await ctx.api.object('erp_work_order').update({ id: issue.work_order, last_posted_on: date });
  } });
  return { lines: lines.length };
}, { require: true });
`;

/** Takes the order and changes nothing, as every posting begins. */
const TOUCH = `
return ctx.api.transaction(async () => ({ held: (await takeWorkOrder(ctx.recordId)).order.order_number }), { require: true });
`;

/** *Where Did It Go* in the shape of rules 122 and 123: through the lines of issues, less what came back, with what was sold. */
const TRAIL = `
const started = Date.now();
const every = async (object, field, ids, where, fields) => {
  const all = [];
  for (const some of inChunks([...new Set(ids)], 100)) all.push(...(await ctx.api.object(object).find({ where: { [field]: { $in: some }, ...where }, fields, limit: 5000 })));
  return all;
};
const seenBatches = new Set([ctx.recordId]);
const itemOf = new Map([[ctx.recordId, ctx.record.item]]);
const seenOrders = new Set();
const rows = [];
let level = [ctx.recordId];
let depth = 0;
while (level.length) {
  depth++;
  // With the item: the ledger's index begins with it.
  const sold = await every('erp_stock_ledger', 'batch', level, { item: { $in: [...new Set([...level].map((id) => itemOf.get(id)))] }, reason: { $in: ['sale', 'sample'] }, reverses: null }, ['batch', 'item', 'quantity', 'ledger_date', 'source_record']);
  for (const row of sold) rows.push({ level: depth, what: 'sold', batch: row.batch, item: row.item, quantity: String(-row.quantity), record: row.source_record });
  const lines = await every('erp_material_issue_line', 'batch', level, {}, ['material_issue', 'batch', 'item', 'base_quantity']);
  const issues = await byId('erp_material_issue', lines.map((line) => line.material_issue), ['status', 'kind', 'work_order']);
  const used = new Map();
  for (const line of lines) {
    const { status, kind, work_order } = issues.get(line.material_issue);
    if (status !== 'posted') continue;
    const key = work_order + '|' + line.batch;
    used.set(key, { work_order, line, sum: (used.get(key)?.sum || 0) + (kind === 'issue' ? 1 : -1) * whole(line.base_quantity) });
  }
  const orders = new Set();
  for (const { work_order, line, sum } of used.values()) {
    if (sum <= 0 || seenOrders.has(work_order)) continue;
    orders.add(work_order);
    rows.push({ level: depth, what: 'used', batch: line.batch, item: line.item, quantity: String(fromWhole(sum)), record: work_order });
  }
  for (const order of orders) seenOrders.add(order);
  const made = new Map();
  for (const report of await every('erp_production_report', 'work_order', orders, { status: 'posted', good_quantity: { $gt: 0 }, batch: { $ne: null } }, ['work_order', 'batch', 'product', 'good_quantity'])) {
    const key = report.work_order + '|' + report.batch;
    made.set(key, { report, sum: (made.get(key)?.sum || 0) + whole(report.good_quantity) });
  }
  level = [];
  for (const { report, sum } of made.values()) {
    rows.push({ level: depth, what: 'made', batch: report.batch, item: report.product, quantity: String(fromWhole(sum)), record: report.work_order });
    if (!seenBatches.has(report.batch)) { seenBatches.add(report.batch); itemOf.set(report.batch, report.product); level.push(report.batch); }
  }
}
const batches = await byId('erp_batch', rows.map(({ batch }) => batch), ['batch_number']);
const items = await byId('erp_item', rows.map(({ item }) => item), ['code']);
const orders = await byId('erp_work_order', rows.map(({ record }) => record), ['order_number']);
return {
  batches: seenBatches.size, levels: depth, took: Date.now() - started,
  rows: rows.map(({ record, ...row }) => ({ ...row, batch: batches.get(row.batch).batch_number, item: items.get(row.item).code, order: orders.get(record)?.order_number || '' })),
};
`;

/** The functions of the app that these use. */
const FUNCTIONS = logicText({
  withCtx: { 'goods/orders': ['takeDocument'], 'production/work-orders': ['takeWorkOrder', 'materialsOf', 'operationsOf'], 'stock/posting': ['createMissingBalances', 'postRows'], records: ['byId'] },
  plain: { records: ['inChunks'], quantities: ['whole', 'fromWhole'] },
});
const probe = (name: string, objectName: string, source: string, ...codes: Parameters<typeof refusals>) =>
  defineAction({
    name, label: name, objectName, type: 'script', locations: ['record'],
    refusals: refusals(...codes, ...POSTING_REFUSALS, ...WORK_ORDER_REFUSALS, 'DOCUMENT_BUSY'),
    body: { ...POSTS, source: FUNCTIONS + source },
  });

export const REPORTED = probe('probe_report', 'erp_work_order_operation', REPORT, 'MORE_THAN_GIVEN', 'MATERIALS_MISSING');

export const MAKING_PROBES = [
  { ...REPORTED, params: ['good_quantity', 'scrapped_quantity'].map((name) => ({ name, label: name, type: 'number' as const })).concat({ name: 'report_anyway', label: 'Anyway', type: 'boolean' } as never) },
  probe('probe_number_bill', 'erp_bill_of_materials', `await ctx.api.object('erp_bill_of_materials').update({ id: ctx.recordId, version: 1 }); return {};`),
  probe('probe_release', 'erp_work_order', RELEASE),
  probe('probe_take', 'erp_work_order', TOUCH),
  probe('probe_reopen_work', 'erp_work_order', `return ctx.api.transaction(async () => ({ reopened: await takeDocument('erp_work_order', ctx.recordId, 'released', 'draft') }), { require: true });`),
  probe('probe_post_issue', 'erp_material_issue', POST_ISSUE, 'ALREADY_POSTED'),
  {
    ...probe('probe_trail', 'erp_batch', TRAIL), label: 'Trail', visible: P`true`,
    resultDialog: { title: 'Where Did It Go', fields: [{ path: 'rows', format: 'table' as const, columns: ['level', 'what', 'order', 'item', 'batch', 'quantity'].map((path) => ({ path, label: path })) }] },
  },
];
