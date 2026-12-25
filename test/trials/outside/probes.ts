import type { OrderOutsideWork } from '../../../src/actions/order-outside-work.action';
import { TICKED } from '../../../src/actions/ticked';
import { ON_ORDER } from '../../../src/outside/ordering';
import { RECEIVED, RECEIVED_PIECES } from '../../../src/outside/receiving';
import { SENT } from '../../../src/outside/sending';
import { ORDERS } from '../../../src/posting/orders';
import { POSTING_REFUSALS, postingBody } from '../../../src/posting/posting';
import { refusals, type RefusalCode } from '../../../src/posting/refusals';
import { ORDER_NUMBERS } from '../../../src/production/order-numbers';
import { REPORT_TAKES } from '../../../src/production/report-takes';
import { WORK_ORDERS } from '../../../src/production/work-orders';

/**
 * The writes of rules 272 to 278 that are not written yet, in the design's *Order of writes*, to race them and to measure what they cost. They check only what a
 * trial is about: ⛔ no rule is built from them, and no example is tested with them. Each goes where a text of src/outside stands that does nothing yet. Once
 * cards 7, 8 and 9 have landed, the trials press the real buttons and this file goes.
 */
type Body = NonNullable<typeof OrderOutsideWork.body> & { source: string };

const TITLE = `const nameOf = ({ operation_number, name }) => operation_number + ' ' + name;`;

/** Rules 272 and 278. The work orders are held in whatever state they are, by id, after the purchase orders. */
const ORDERED = `${WORK_ORDERS}${ORDER_NUMBERS}${TITLE}
const holdWorkOrder = async (id) => {
  for (let tries = 1; ; tries++) {
    const { status, order_number } = await ctx.api.object('erp_work_order').findOne({ where: { id } });
    if (await takeDocument('erp_work_order', id, status, status)) return ctx.api.object('erp_work_order').findOne({ where: { id } });
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: order_number } };
  }
};
const takeOutside = async (purchase_orders) => {
  const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { purchase_order: { $in: purchase_orders }, work_order_operation: { $ne: null } }, limit: 5000 });
  const ids = lines.map(({ work_order_operation }) => work_order_operation);
  const seen = await byId('erp_work_order_operation', ids, ['work_order']);
  const orders = new Map();
  for (const id of [...new Set([...seen.values()].map(({ work_order }) => work_order))].sort()) orders.set(id, await holdWorkOrder(id));
  return { orders, operations: await byId('erp_work_order_operation', ids) };
};
const forOutside = (line) => Boolean(line.work_order_operation);
const refuseOutsideLine = async ({ order, line, item, open }, { orders, operations }) => {
  const operation = operations.get(line.work_order_operation);
  if (!operation || !open) return;
  const work = orders.get(operation.work_order);
  const params = { line: String(line.line_number), item: item.code, operation: nameOf(operation), order: work.order_number, document: order.order_number, supplier: '-', other_item: '-' };
  if (['finished', 'cancelled'].includes(work.status)) throw { code: 'LINE_NOT_FOR_OPERATION', reason: work.status, params };
  if (operation.supplier !== order.supplier) throw { code: 'LINE_NOT_FOR_OPERATION', reason: 'other_supplier', params };
};
const refuseReceived = async (purchase_order) => {};
const writeOnOrder = async ({ orders, operations }) => {
  const lines = operations.size ? await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: { $in: [...operations.keys()] } }, limit: 5000 }) : [];
  for (const work of orders.values()) {
    const [steps, materials] = [await operationsOf(work.id), await materialsOf(work.id)];
    const items = await byId('erp_item', [work.product, ...materials.map(({ item }) => item)], ['decimals']);
    const changes = steps.filter(({ id }) => operations.has(id)).map((step) => {
      const open = lines.filter((line) => line.work_order_operation === step.id).reduce((sum, { open_quantity }) => sum + whole(open_quantity || 0), 0);
      step.on_order_quantity = fromWhole(open);
      return { id: step.id, on_order_quantity: fromWhole(open) };
    });
    const follows = numbersOf({ order: work, operations: steps, materials, decimals: new Map([...items].map(([item, { decimals }]) => [item, Number(decimals)])) });
    await writeNumbers(work.id, { operations: changes }, follows);
  }
};
`;

/** Rule 274: *sent*, by going through the issues, returns and reports in force in the order they were posted. What is being posted has no time yet: it is the last. */
const COUNTED = `
const sentChanges = async ({ order, operations }) => {
  const outside = operations.filter(({ service }) => service);
  if (!outside.length) return [];
  const of = { work_order: order.id, status: 'posted' };
  const issues = await ctx.api.object('erp_material_issue').find({ where: { ...of, work_order_operation: { $ne: null } }, limit: 5000 });
  const reports = await ctx.api.object('erp_production_report').find({ where: { ...of, operation: { $in: outside.map(({ id }) => id) } }, limit: 5000 });
  const when = ({ posted_at }) => (posted_at ? new Date(posted_at).getTime() : Infinity);
  return outside.flatMap((operation) => {
    const steps = [
      ...issues.filter(({ work_order_operation }) => work_order_operation === operation.id).map((issue) => ({ at: when(issue), sent: whole(issue.pieces_quantity || 0) * (issue.kind === 'return' ? -1 : 1), done: 0 })),
      ...reports.filter((report) => report.operation === operation.id).map((report) => ({ at: when(report), sent: 0, done: processedAt(report) })),
    ].sort((a, b) => a.at - b.at);
    let [sent, done, without] = [0, 0, 0];
    for (const step of steps) {
      sent += step.sent;
      done += step.done;
      without = Math.max(without, done - sent);
    }
    without = Math.max(without, processedAt(operation) - sent);
    if (sent + without === whole(operation.sent_quantity || 0)) return [];
    operation.sent_quantity = fromWhole(sent + without);
    return [{ id: operation.id, sent_quantity: operation.sent_quantity }];
  });
};
`;
const SENDS = `${COUNTED}
const pieceNames = ({ operation_number, name }) => operation_number + ' ' + name;
const before = (operation, operations) => { const reported = reportedOf(operations); return reported[reported.indexOf(operation) - 1]; };
const piecesToMove = async ({ kind, issue_number, work_order_operation, pieces_quantity }, { operations }) => {
  const pieces = whole(pieces_quantity || 0);
  const operation = operations.find(({ id }) => id === work_order_operation);
  if (!pieces || !operation) return 0;
  const [sent, given] = [whole(operation.sent_quantity || 0), whole(before(operation, operations).good_quantity)];
  if (kind === 'issue' && sent + pieces > given)
    throw { code: 'MORE_SENT_THAN_GIVEN', params: { document: issue_number, operation: pieceNames(operation), before: pieceNames(before(operation, operations)), pieces: String(fromWhole(pieces)), given: String(fromWhole(given)), sent: String(fromWhole(sent)) } };
  return pieces;
};
const refusePiecesBack = async (issue, now) => {};
const refuseSentBefore = async ({ report_number, operation }, { operations }) => {
  const reported = reportedOf(operations);
  const at = reported.findIndex(({ id }) => id === operation);
  const next = reported[at + 1];
  if (!next || !next.service || whole(next.sent_quantity || 0) <= whole(reported[at].good_quantity)) return;
  throw { code: 'MORE_SENT_THAN_GIVEN', reason: 'report', params: {
    document: report_number, operation: pieceNames(next), before: pieceNames(reported[at]), pieces: '-', given: String(reported[at].good_quantity), sent: String(next.sent_quantity),
  } };
};
`;

const PIECES = `
const onlyTakesOwed = (line, order_line) => false;
const mayBeZero = (line, order_line) => Boolean(order_line && order_line.work_order_operation) && whole(line.scrapped_quantity || 0) > 0;
const countsAsDelivered = (line, order_line, quantity) => quantity + (order_line.work_order_operation && order_line.scrapped_is_paid ? whole(line.scrapped_quantity || 0) : 0);
const ordersOfReports = async (named) => {
  const steps = await byId('erp_work_order_operation', [...named.values()].map(({ work_order_operation }) => work_order_operation), ['work_order']);
  return [{ object: 'erp_work_order', ids: [...steps.values()].map(({ work_order }) => work_order), states: ['released'] }];
};
`;

/** Rule 276: each line is a report, which counts what those before it bring and take. `ORDERED` stands before it in the same body. */
const RECEIVES = `${REPORT_TAKES}${COUNTED}
const outsideReports = async ({ checked, named, date }, hold) => {
  const of = ({ line }) => named.get(line.order_line).work_order_operation;
  const wanted = isReturn ? [] : checked.filter(of);
  const seen = await byId('erp_work_order_operation', wanted.map(of), ['work_order', 'operation_number']);
  // By the first line of each work order, and in it by operation number.
  const first = (one) => wanted.findIndex((other) => seen.get(of(other)).work_order === seen.get(of(one)).work_order);
  const inOrder = [...wanted].sort((a, b) => first(a) - first(b) || seen.get(of(a)).operation_number - seen.get(of(b)).operation_number);
  const works = new Map();
  for (const id of [...new Set([...seen.values()].map(({ work_order }) => work_order))].sort()) {
    const work = hold ? await takeWorkOrder(id) : { order: await ctx.api.object('erp_work_order').findOne({ where: { id } }), materials: await materialsOf(id), operations: await operationsOf(id) };
    refuseNotReleased(work.order);
    const items = await byId('erp_item', [work.order.product, ...work.materials.map(({ item }) => item)], ['decimals']);
    works.set(id, { ...work, decimals: new Map([...items].map(([item, { decimals }]) => [item, Number(decimals)])) });
  }
  const list = inOrder.map((one) => {
    const { line, base_quantity } = one;
    const work = works.get(seen.get(of(one)).work_order);
    const { order, operations, materials, decimals } = work;
    const operation = operations.find(({ id }) => id === of(one));
    const reported = reportedOf(operations);
    const at = reported.indexOf(operation);
    const report = { good_quantity: Number(base_quantity), scrapped_quantity: Number(line.scrapped_quantity || 0) };
    const given = at > 0 ? whole(reported[at - 1].good_quantity) - processedAt(operation) : Infinity;
    if (processedAt(report) > given)
      throw { code: 'MORE_THAN_GIVEN', params: { operation: operation.name, before: reported[at - 1].name, processed: String(fromWhole(processedAt(report))), given: String(fromWhole(given)) } };
    const takes = whatReportTakes({ order, operation, operations, materials, report, decimals });
    operation.good_quantity = fromWhole(whole(operation.good_quantity) + whole(report.good_quantity));
    operation.scrapped_quantity = fromWhole(whole(operation.scrapped_quantity) + whole(report.scrapped_quantity));
    for (const { material, quantity } of takes) material.taken_quantity = fromWhole(whole(material.taken_quantity) + whole(quantity));
    const comesIn = at === reported.length - 1 && whole(report.good_quantity) > 0;
    const rows = [...rowsOfTaken(takes, { date }), ...(comesIn ? [{
      item: order.product, warehouse, batch: null, quantity: report.good_quantity, unit: order.base_unit, date, reason: 'made', source: { object: 'erp_production_report', line_number: 0 },
    }] : [])];
    return { line, order, operation, report, takes, rows };
  });
  return { list, works, touched: new Set(list.flatMap(({ operation, takes }) => [operation.id, ...takes.map(({ material }) => material.id)])), rows: list.flatMap(({ rows }) => rows), locks: [] };
};
const warehouse = ctx.record && ctx.record.warehouse;
const writeReports = async ({ list, works, touched }, balances, taken) => {
  if (!list.length) return;
  if (taken.some((some) => some.taken < some.asked)) throw { code: 'MATERIALS_MISSING', params: { pieces: '-' } };
  const document = await Document.findOne({ where: { id } });
  for (const one of list) {
    const { line, order, operation, report, rows } = one;
    const saved = await ctx.api.object('erp_production_report').insert({
      ...report, status: 'posted', report_date: dayOnly(document.receipt_date), work_order: order.id, operation: operation.id, minutes: 0, scrap_reason: line.scrap_reason, person: ctx.user.id,
      product: order.product, base_unit: order.base_unit, product_warehouse: warehouse, receipt_line: line.id,
    });
    one.id = saved.id;
    for (const { source } of rows) Object.assign(source, { record: saved.id, line: source.line || saved.id, document_number: saved.report_number });
    await ctx.api.object('erp_production_report_cost').insert({ report: saved.id, hourly_rate: 0 });
    await Line.update({ id: line.id, production_report: saved.id });
  }
  const named = [...new Set(list.map(({ operation }) => operation.id))];
  const open = await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: { $in: named } }, limit: 5000 });
  for (const work of works.values()) {
    const { order, operations, materials } = work;
    for (const operation of operations.filter(({ id }) => named.includes(id)))
      operation.on_order_quantity = fromWhole(open.filter((line) => line.work_order_operation === operation.id).reduce((sum, line) => sum + whole(line.open_quantity || 0), 0));
    const sent = await sentChanges(work);
    await writeNumbers(
      order.id, {
        operations: operations.filter(({ id }) => touched.has(id)).map(({ id, good_quantity, scrapped_quantity, on_order_quantity }) => ({ id, good_quantity, scrapped_quantity, on_order_quantity })),
        materials: materials.filter(({ id }) => touched.has(id)).map(({ id, taken_quantity }) => ({ id, taken_quantity })),
        order: { last_posted_on: dayOnly(order.today) },
      }, numbersOf(work), { operations: sent },
    );
  }
};
const stampReports = async ({ list }, posted_at) => {
  for (const { id } of list) await ctx.api.object('erp_production_report').update({ id, posted_at });
};
const withReports = (reports, answer) => answer;
`;

/** Rule 273, for ticked operations. */
const ORDER_OUTSIDE = `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_keep_purchase_orders')) throw { code: 'NOT_ALLOWED' };
return ctx.api.transaction(async () => {
  const seen = await byId('erp_work_order_operation', ticked, ['work_order']);
  const works = new Map();
  for (const id of [...new Set([...seen.values()].map(({ work_order }) => work_order))].sort()) works.set(id, await takeWorkOrder(id));
  const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: { $in: ticked } }, limit: 5000 });
  const orders = await byId('erp_purchase_order', lines.map(({ purchase_order }) => purchase_order));
  const wanted = new Map();
  for (const id of ticked) {
    const { order, operations } = works.get(seen.get(id).work_order);
    const operation = operations.find((step) => step.id === id);
    const drafted = lines.filter((line) => line.work_order_operation === id && !line.confirmed && orders.get(line.purchase_order).status === 'draft').reduce((sum, { quantity }) => sum + whole(quantity), 0);
    const left = whole(operation.left_to_do_quantity) - whole(operation.on_order_quantity || 0) - drafted;
    if (left > 0) wanted.set(operation.supplier, [...(wanted.get(operation.supplier) || []), {
      work_order_operation: id, item: operation.service, unit: order.base_unit, base_unit: order.base_unit, quantity: fromWhole(left), warehouse: order.product_warehouse, price: 6,
    }]);
  }
  if (!wanted.size) throw { code: 'NO_OUTSIDE_WORK_TO_ORDER', reason: 'nothing_left', params: { operations: '-' } };
  for (const supplier of [...wanted.keys()].sort()) {
    const { id: purchase_order } = await ctx.api.object('erp_purchase_order').insert({ supplier, currency: 'USD', last_line_number: wanted.get(supplier).length });
    await ctx.api.object('erp_purchase_order_line').insert(wanted.get(supplier).map((line, i) => ({ ...line, purchase_order, line_number: i + 1 })));
  }
  return { drafts: wanted.size };
}, { require: true });
`;

/** "An order that is made for the other one" of part 4B: such a report holds both work orders, by id. Its operation says which in its instructions: '<by id|own first> <the other>'. */
const HOLDS_BOTH: [string, string] = [
  `const plan = await planOf(entered, await takeWorkOrder(entered.work_order));`,
  `const [how, other] = String((await Operation.findOne({ where: { id: entered.operation } })).instructions || '').split(' ');
    if (other) for (const id of how === 'sorted' ? [entered.work_order, other].sort() : [entered.work_order, other]) await takeDocument('erp_work_order', id, 'released', 'released');
    const plan = await planOf(entered, await takeWorkOrder(entered.work_order));`,
];

const CODES = [
  ...POSTING_REFUSALS, 'DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY', 'NOT_ALLOWED', 'WORK_ORDER_NOT_RELEASED', 'LINE_NOT_FOR_OPERATION', 'MORE_SENT_THAN_GIVEN', 'MORE_THAN_GIVEN',
  'MATERIALS_MISSING', 'NO_OUTSIDE_WORK_TO_ORDER',
] satisfies RefusalCode[];
const MORE_REFUSALS = refusals(...CODES);

/** Replaces the texts that do nothing yet, and refuses to go on when one that has to be there is not: a card has written it meanwhile, and the probe is to go. */
const changed = (body: Body, wanted: string[], ...more: [string, string][]) => {
  const texts: [string, string][] = [[ON_ORDER, ORDERED], [SENT, SENDS], [RECEIVED_PIECES, PIECES], [RECEIVED, RECEIVES]];
  let source = body.source;
  for (const [text, by] of [...texts, ...more]) {
    const there = source.split(text).length - 1;
    if (there !== (wanted.includes(text) || more.some(([other]) => other === text) ? 1 : 0)) throw new Error(`This probe has to be looked at, ${there} times: ${text.slice(0, 200)}`);
    source = source.replace(text, () => by);
  }
  return { ...body, source };
};
const PLACES: Record<string, (body: Body) => Body> = {
  erp_post_receipt: (body) => changed(body, [ON_ORDER, RECEIVED_PIECES, RECEIVED]),
  erp_report_operation: (body) => changed(body, [SENT], HOLDS_BOTH),
  erp_reverse_production_report: (body) => changed(body, [SENT]),
  erp_post_material_issue: (body) => changed(body, [SENT]),
  ...Object.fromEntries(['confirm', 'reopen', 'close', 'cancel'].map((button) => [`erp_${button}_purchase_order`, (body: Body) => changed(body, [ON_ORDER])])),
  erp_order_outside_work: () => postingBody(ORDERS + WORK_ORDERS + ORDER_OUTSIDE) as Body,
};
export const PROBED = Object.keys(PLACES);
/** An action with what a probe puts into it. */
export const probed = <A extends { name: string; body?: unknown; refusals?: object }>(action: A): A =>
  PLACES[action.name] ? { ...action, refusals: { ...action.refusals, ...MORE_REFUSALS }, body: PLACES[action.name](action.body as Body) } : action;
