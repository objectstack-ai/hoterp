import { defineAction } from '@objectstack/spec/ui';
import type { PostMovement } from '../../../src/actions/post-movement.action';
import { ORDERS } from '../../../src/posting/orders';
import { POSTING_REFUSALS, postingBody } from '../../../src/posting/posting';
import { refusals, type RefusalCode } from '../../../src/posting/refusals';
import { WORK_ORDERS } from '../../../src/production/work-orders';
import { QUALITY_LOCKS } from '../../../src/quality/locks';

/**
 * The writes of rules 203 to 216 that are not written yet, in the design's *Order of writes*, to race them and to measure what they cost. They check only what a trial is
 * about: ⛔ no rule is built from them, and no example is tested with them. Once cards 3, 4 and 5 have landed, the trials press the real buttons and this file goes.
 */
type Body = NonNullable<typeof PostMovement.body> & { source: string };

/** Replaces a text that has to be there exactly once: when it is not, a rule has been written meanwhile, and the probe is to go. */
export const changed = (name: string, body: Body, changes: [text: string, by: string][]): Body => ({
  ...body,
  source: changes.reduce((source, [text, by]) => {
    if (source.split(text).length !== 2) throw new Error(`${name} has changed, so this probe has to be looked at: ${text}`);
    return source.replace(text, () => by);
  }, body.source),
});

const CODES = [
  ...POSTING_REFUSALS, 'DOCUMENT_BUSY', 'DOCUMENT_NOT_FOUND', 'INSPECTION_CLOSED', 'HOLD_CLOSED', 'HOLD_HAS_LESS', 'BATCH_BLOCKED',
  'BATCH_ALREADY_BLOCKED', 'QUANTITY_NOT_POSSIBLE', 'WORK_ORDER_NOT_RELEASED',
] satisfies RefusalCode[];
/** What a changed action may refuse with besides its own. */
export const MORE_REFUSALS = refusals(...CODES);

/** Takes inspections or holds of a source, by id, each by a write on condition of what was read, and hands each to `change`. */
const OF_SOURCE = `${QUALITY_LOCKS}
const Inspection = ctx.api.object('erp_inspection');
const Hold = ctx.api.object('erp_hold');
const sorted = (rows) => rows.sort((a, b) => (a.id < b.id ? -1 : 1));
/** Rule 216 and the end of rule 211: cancels what is not done. Answers what no longer waits and is no longer held, by the line of the source. */
const endAllOf = async (source_record) => {
  const [waits, holds] = [new Map(), new Map()];
  const add = (sums, line, quantity) => sums.set(line, (sums.get(line) || 0) + whole(quantity));
  for (const { id } of sorted(await Inspection.find({ where: { source_record, status: { $in: ['open', 'in_progress'] } }, fields: ['id'], limit: 5000 }))) {
    const inspection = await takeInspection(id);
    if (!['open', 'in_progress'].includes(inspection.status)) continue;
    await Inspection.update({ id, status: 'cancelled', source_reversed: true });
    add(waits, inspection.source_line, inspection.quantity);
  }
  for (const { id } of sorted(await Hold.find({ where: { source_record, status: 'open' }, fields: ['id'], limit: 5000 }))) {
    const hold = await takeHold(id);
    if (hold.status !== 'open') continue;
    await Hold.update({ id, status: 'cancelled', left_quantity: 0 });
    add(holds, hold.source_line, hold.left_quantity);
  }
  return { waits, holds };
};
`;

/** Rules 202 and 203 for a receipt, and rule 215 after the balances. */
const RECEIPT: [string, string][] = [
  [`    const order_line = named.get(line.order_line);\n    const quantity = whole(base_quantity);`, `    const order_line = named.get(line.order_line);\n    if (!isReturn && comesIn && item.inspect_when_received) inspected.set(line.id, item.inspect_when_received);\n    const quantity = whole(base_quantity);`],
  [`const read = async (hold) => {`, `const inspected = new Map();\nconst read = async (hold) => {`],
  [`item: line.item, warehouse, batch: line.batch, quantity: comesIn ? base_quantity : -base_quantity,`, `item: line.item, warehouse, batch: line.batch, quantity: comesIn ? base_quantity : -base_quantity, waiting: inspected.has(line.id) ? base_quantity : 0,`],
  // Rule 207 reserves them. What nobody has to look at is reserved at once.
  [`writeReservations(isReturn ? afterRelease(bought, given) : toReserve(bought, sales.orders));`, `writeReservations(isReturn ? afterRelease(bought, given) : inspected.size ? new Map() : toReserve(bought, sales.orders));
    const document = await Document.findOne({ where: { id } });
    const made = checked.filter(({ line }) => inspected.has(line.id)).map(({ line, item, base_quantity }) => ({
      kind: 'received', status: 'open', item: line.item, warehouse, batch: line.batch, unit: item.base_unit, supplier: document[DOC.party], quantity: base_quantity, plan: inspected.get(line.id),
      source_object: DOC.object, source_record: id, source_line: line.id, source_line_number: line.line_number, source_document_number: document[DOC.number],
    }));
    for (const some of inChunks(made, 100)) await ctx.api.object('erp_inspection').insert(some);`],
];

const REVERSE_RECEIPT: [string, string][] = [
  [`const Ledger = ctx.api.object('erp_stock_ledger');`, `const Ledger = ctx.api.object('erp_stock_ledger');\n${OF_SOURCE}`],
  [`  const went = await Ledger`, `  const { waits, holds } = await endAllOf(id);\n  const went = await Ledger`],
  [`batch: row.batch, quantity: -row.quantity, unit: row.unit, date,`, `batch: row.batch, quantity: -row.quantity, waiting: -fromWhole(waits.get(row.source_line) || 0), held: -fromWhole(holds.get(row.source_line) || 0), unit: row.unit, date,`],
];

/** Rules 214 and 215 for an issue. */
const MOVEMENT: [string, string][] = [
  [`const REASONS = {`, `${QUALITY_LOCKS}\nconst REASONS = {`],
  [`rows.push({ ...row, warehouse: from, quantity: -base_quantity });`, `rows.push({ ...row, warehouse: from, quantity: -base_quantity, held: line.hold ? -base_quantity : 0 });`],
  [`const overtaken = await postRows({ today, date, rows });`, `const naming = lines.filter(({ line }) => line.hold).sort((a, b) => (a.line.hold < b.line.hold ? -1 : 1));
  for (const { line, base_quantity } of naming) {
    const hold = await takeHold(line.hold);
    if (hold.status !== 'open') throw { code: 'HOLD_CLOSED', params: { hold: hold.hold_number } };
    const left = whole(hold.left_quantity) - whole(base_quantity);
    if (left < 0) throw { code: 'HOLD_HAS_LESS', params: { hold: hold.hold_number, left: String(hold.left_quantity), item: '-', drafted: '-', drafts: '-' } };
    await ctx.api.object('erp_hold').update({ id: hold.id, left_quantity: fromWhole(left), ...(left ? {} : { status: 'decided' }) });
  }
  const overtaken = await postRows({ today, date, rows, check: async () => {
    for (const { batch_number, blocked_since } of (await byId('erp_batch', rows.map(({ batch }) => batch))).values())
      if (blocked_since && rows.some(({ quantity, reason }) => quantity < 0 && !['scrap', 'returned_to_supplier'].includes(reason)))
        throw { code: 'BATCH_BLOCKED', params: { line: '1', item: '-', batch: batch_number, why: '-', ask: '-' } };
    for (const { line, base_quantity } of naming)
      await ctx.api.object('erp_hold_decision').insert({ hold: line.hold, decided_on: today, decision: 'return_to_supplier', quantity: base_quantity, unit: line.unit, decided_by: ctx.user.id });
  } });`],
];

/** The end of rule 211 for an operation whose name begins with *Inspected*: its pieces wait, and the last one brings nothing into stock. */
const INSPECTED = `const isInspected = ({ name }) => name.startsWith('Inspected');`;
const REPORT: [string, string][] = [
  [`const planOf = async (`, `${INSPECTED}
const passedOn = async (operation) => (isInspected(operation)
  ? (await ctx.api.object('erp_inspection').find({ where: { operation: operation.id, status: 'done' }, limit: 5000 })).reduce((sum, { accepted_quantity }) => sum + whole(accepted_quantity), 0)
  : whole(operation.good_quantity));
const planOf = async (`],
  [`const given = whole(reported[at - 1].good_quantity) - processedAt(operation);`, `const given = (await passedOn(reported[at - 1])) - processedAt(operation);`],
  [`const comesIn = isLast && good > 0;`, `const comesIn = isLast && good > 0 && !isInspected(operation);`],
  [`        // 129: what an hour costs now, for part 4C.`, `        if (isInspected(operation) && whole(report.good_quantity))
          await ctx.api.object('erp_inspection').insert({
            kind: 'made', status: 'open', item: order.product, unit: order.base_unit, quantity: report.good_quantity, work_order: order.id, operation: operation.id,
            plan: (await ctx.api.object('erp_inspection_plan').findOne({ where: { name: 'LOOK' } })).id,
            source_object: 'erp_production_report', source_record: report.id, source_line: report.id, source_line_number: 0, source_document_number: report.report_number,
          });`],
  // The *Order of writes*: a report that dates a batch writes it before its balance rows, in the order Block Batch has.
  [`    const overtaken = await postRows({\n      today, date: report.report_date, rows,\n      check: async (balances, taken) => {`, `    if (batch && !operation.name.endsWith('after')) replaced = await dateBatch(batch, plan);
    const overtaken = await postRows({\n      today, date: report.report_date, rows,\n      check: async (balances, taken) => {`],
  [`if (batch) replaced = await dateBatch(batch, plan);\n`, `if (batch && operation.name.endsWith('after')) replaced = await dateBatch(batch, plan);\n`],
];
const REVERSE_REPORT: [string, string][] = [
  [`const Ledger = ctx.api.object('erp_stock_ledger');\nconst ofReport`, `const Ledger = ctx.api.object('erp_stock_ledger');\n${OF_SOURCE}\nconst ofReport`],
  [`  const today = dayOnly(order.today);\n  const document_date`, `  await endAllOf(id);\n  const today = dayOnly(order.today);\n  const document_date`],
];
/** By the name of the action each of these is put into. */
export const CHANGES: Record<string, [string, string][]> = {
  erp_post_receipt: RECEIPT, erp_reverse_receipt: REVERSE_RECEIPT, erp_post_movement: MOVEMENT, erp_report_operation: REPORT, erp_reverse_production_report: REVERSE_REPORT,
};

/** The companies of the trials are in UTC. */
const today = 'new Date().toISOString().slice(0, 10)';
const row = `const rowOf = ({ item, warehouse, batch, unit }, today, change) => ({ item, warehouse, batch, unit, quantity: 0, date: today, reason: 'other', source: {}, ...change });`;

/** Rule 207 in both halves: goods in stock, and with `made` pieces of an operation. */
const FINISH = `${ORDERS}${WORK_ORDERS}${OF_SOURCE}${row}
const finish = async (id, rejected) => {
  const Line = ctx.api.object('erp_sales_order_line');
  const seen = await Inspection.findOne({ where: { id } });
  // The line of a sales order that the goods were bought for never changes on a posted receipt.
  const receiptLine = seen.source_object === 'erp_purchase_receipt' ? await ctx.api.object('erp_purchase_receipt_line').findOne({ where: { id: seen.source_line } }) : null;
  const bought = receiptLine && (await ctx.api.object('erp_purchase_order_line').findOne({ where: { id: receiptLine.order_line } }));
  const wanted = bought?.sales_order_line && (await Line.findOne({ where: { id: bought.sales_order_line } }));
  const day = ${today};
  const place = wanted && { item: seen.item, warehouse: seen.warehouse, unit: seen.unit };
  const intoStock = seen.kind === 'made' && (await ctx.api.object('erp_work_order').findOne({ where: { id: seen.work_order } }));
  if (intoStock) await createMissingBalances([{ item: seen.item, warehouse: intoStock.product_warehouse, batch: null, unit: seen.unit, quantity: 1 }]);
  return ctx.api.transaction(async () => {
    const source = await takeSource(seen);
    if (source && source.status !== 'posted') throw { code: 'INSPECTION_CLOSED', params: { inspection: seen.inspection_number } };
    const orders = wanted ? await takeOrders([{ object: 'erp_sales_order', ids: [wanted.sales_order] }]) : new Map();
    if (intoStock) await takeWorkOrder(seen.work_order);
    const inspection = await takeInspection(id);
    if (!['open', 'in_progress'].includes(inspection.status)) throw { code: 'INSPECTION_CLOSED', params: { inspection: inspection.inspection_number } };
    const accepted = fromWhole(whole(inspection.quantity) - whole(rejected));
    await Inspection.update({ id, status: 'done', accepted_quantity: accepted, rejected_quantity: rejected, not_ok_quantity: rejected, inspector: ctx.user.id, finished_at: new Date().toISOString() });
    const { item, warehouse, batch, unit, supplier, kind, work_order, operation, source_object, source_record, source_line, source_line_number, source_document_number } = inspection;
    const from = { supplier, work_order, operation, source_object, source_record, source_line, source_line_number, source_document_number };
    const last = intoStock && !(await ctx.api.object('erp_work_order_operation').findOne({ where: { work_order, operation_number: { $gt: (await ctx.api.object('erp_work_order_operation').findOne({ where: { id: operation } })).operation_number } } }));
    const rows = !intoStock ? [rowOf(inspection, day, { waiting: -inspection.quantity, held: rejected })]
      : last && accepted ? [{ ...rowOf(inspection, day, {}), warehouse: intoStock.product_warehouse, batch: null, quantity: accepted, reason: 'made', source: { object: source_object, record: source_record, line: source_record, line_number: 0, document_number: source_document_number } }] : [];
    let hold;
    let reserved = 0;
    await postRows({ today: day, date: day, rows, locks: place ? [place] : [], check: async () => {
      if (wanted) {
        const line = await Line.findOne({ where: { id: wanted.id } });
        reserved = orders.get(line.sales_order).status === 'confirmed' ? Math.max(0, Math.min(whole(accepted), whole(line.open_quantity) - whole(line.reserved_quantity))) : 0;
        if (reserved) await Line.update({ id: line.id, reserved_quantity: fromWhole(whole(line.reserved_quantity) + reserved) });
      }
      const plan = await ctx.api.object('erp_inspection_plan').findOne({ where: { id: inspection.plan } });
      if (rejected) hold = await Hold.insert({
        kind: intoStock ? 'pieces' : 'goods', status: 'open', item, warehouse, batch, unit, quantity: rejected, left_quantity: rejected, not_ok_quantity: rejected, reason: 'material',
        inspection: id, responsible: plan.responsible, ...from,
      });
    } });
    return { hold: hold?.id, reserved: fromWhole(reserved) };
  }, { require: true });
};
`;

const START = `${QUALITY_LOCKS}
const Row = ctx.api.object('erp_inspection_check');
return ctx.api.transaction(async () => {
  const inspection = await takeInspection(ctx.recordId);
  if (inspection.status !== 'open') throw { code: 'INSPECTION_CLOSED', params: { inspection: inspection.inspection_number } };
  const checks = await ctx.api.object('erp_inspection_plan_check').find({ where: { inspection_plan: inspection.plan }, orderBy: [{ field: 'position', order: 'asc' }], limit: 50 });
  const rows = checks.flatMap(({ what, kind, unit, lowest, highest, pieces, device_needed, how_to, picture }) => Array.from({ length: kind === 'measured' ? pieces : 1 }, (_, i) => (
    { inspection: inspection.id, what, kind, unit, lowest, highest, device_needed, how_to, how_to_picture: picture?.id, piece: kind === 'measured' ? i + 1 : null })));
  rows.forEach((row, i) => Object.assign(row, { position: i }));
  for (const some of inChunks(rows, 100)) await Row.insert(some);
  await ctx.api.object('erp_inspection').update({ id: inspection.id, status: 'in_progress', inspector: ctx.user.id, started_at: new Date().toISOString() });
  return { rows: rows.length };
}, { require: true });
`;

/** Rule 207: each in a transaction of its own, and one that somebody else has finished is left alone. */
const ACCEPT = `${FINISH}
const left_alone = [];
let done = 0;
for (const id of [...input._selectedIds].sort()) {
  try { await finish(id, 0); done++; } catch (refusal) {
    if (!refusal || refusal.code !== 'INSPECTION_CLOSED') throw refusal;
    left_alone.push(id);
  }
}
return { done, left_alone: left_alone.length };
`;

const SPLIT = `${QUALITY_LOCKS}
const Inspection = ctx.api.object('erp_inspection');
const seen = await Inspection.findOne({ where: { id: ctx.recordId } });
return ctx.api.transaction(async () => {
  const source = await takeSource(seen);
  if (source && source.status !== 'posted') throw { code: 'INSPECTION_CLOSED', params: { inspection: seen.inspection_number } };
  const inspection = await takeInspection(ctx.recordId);
  if (inspection.status !== 'open') throw { code: 'INSPECTION_CLOSED', params: { inspection: inspection.inspection_number } };
  const rest = whole(inspection.quantity) - whole(input.quantity);
  if (rest <= 0) throw { code: 'QUANTITY_NOT_POSSIBLE', params: { quantity: String(input.quantity), most: String(inspection.quantity), item: '-', decimals: '0', document: inspection.inspection_number } };
  await Inspection.update({ id: inspection.id, quantity: fromWhole(rest) });
  const same = Object.fromEntries(['kind', 'status', 'item', 'warehouse', 'batch', 'unit', 'supplier', 'plan', 'source_object', 'source_record', 'source_line', 'source_line_number', 'source_document_number'].map((field) => [field, inspection[field]]));
  return { id: (await Inspection.insert({ ...same, quantity: input.quantity })).id };
}, { require: true });
`;

/** Rules 212 and 213: Hold Goods on a balance row, and with \`fail\` a refusal after the hold is made. */
const HOLD = `${row}
const day = ${today};
const balance = ctx.record;
return ctx.api.transaction(async () => {
  let hold;
  await postRows({ today: day, date: day, rows: [rowOf(balance, day, { held: input.quantity })], check: async () => {
    hold = await ctx.api.object('erp_hold').insert({
      kind: 'goods', status: 'open', item: balance.item, warehouse: balance.warehouse, batch: balance.batch, unit: balance.unit, quantity: input.quantity, left_quantity: input.quantity,
      not_ok_quantity: input.quantity, reason: 'damaged_on_the_way', what_is_wrong: input.what, pictures: input.picture ? [input.picture] : null, supplier: input.supplier, responsible: input.responsible,
    });
  } });
  if (input.fail) throw { code: 'DOCUMENT_BUSY', params: { document: hold.hold_number } };
  return { id: hold.id };
}, { require: true });
`;

const DECIDE = `${OF_SOURCE}${row}
const day = ${today};
const seen = await Hold.findOne({ where: { id: ctx.recordId } });
return ctx.api.transaction(async () => {
  const source = await takeSource(seen);
  if (source && source.status !== 'posted') throw { code: 'HOLD_CLOSED', params: { hold: seen.hold_number } };
  const hold = await takeHold(ctx.recordId);
  if (hold.status !== 'open') throw { code: 'HOLD_CLOSED', params: { hold: hold.hold_number } };
  const left = whole(hold.left_quantity) - whole(input.quantity);
  if (left < 0) throw { code: 'HOLD_HAS_LESS', params: { hold: hold.hold_number, left: String(hold.left_quantity), item: '-', drafted: '-', drafts: '-' } };
  await Hold.update({ id: hold.id, left_quantity: fromWhole(left), ...(left ? {} : { status: 'decided' }) });
  const again = input.decision === 'inspect_again';
  let inspection;
  if (hold.kind === 'goods') await postRows({ today: day, date: day, rows: [rowOf(hold, day, { held: -input.quantity, waiting: again ? input.quantity : 0 })] });
  if (again) {
    const first = await Inspection.findOne({ where: { id: hold.inspection } });
    const same = Object.fromEntries(['kind', 'item', 'warehouse', 'batch', 'unit', 'supplier', 'plan', 'work_order', 'operation', 'source_object', 'source_record', 'source_line', 'source_line_number', 'source_document_number'].map((field) => [field, first[field]]));
    inspection = (await Inspection.insert({ ...same, status: 'open', quantity: input.quantity, hold: hold.id })).id;
  }
  await ctx.api.object('erp_hold_decision').insert({ hold: hold.id, decided_on: day, decision: input.decision, quantity: input.quantity, unit: hold.unit, decided_by: ctx.user.id, inspection });
  return { inspection };
}, { require: true });
`;

const BLOCK = `
const Batch = ctx.api.object('erp_batch');
const Balance = ctx.api.object('erp_stock_balance');
return ctx.api.transaction(async () => {
  const batch = await Batch.findOne({ where: { id: ctx.recordId } });
  if ((await Batch.update({ blocked_since: new Date().toISOString(), blocked_because: 'It does not dry', blocked_by: ctx.user.id }, { multi: true, where: { id: batch.id, blocked_since: null } })) !== 1)
    throw { code: 'BATCH_ALREADY_BLOCKED', params: { batch: batch.batch_number, item: '-', why: '-' } };
  let on_hand = 0;
  for (const { id } of (await Balance.find({ where: { batch: batch.id }, fields: ['id'], limit: 5000 })).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    for (;;) {
      const balance = await Balance.findOne({ where: { id } });
      if ((await Balance.update({ on_hand: balance.on_hand }, { multi: true, where: { id, on_hand: balance.on_hand } })) === 1) { on_hand += whole(balance.on_hand); break; }
    }
  }
  return { on_hand: fromWhole(on_hand) };
}, { require: true });
`;

const probe = (name: string, objectName: string, source: string, params: { name: string; type: 'number' | 'text' | 'boolean' }[] = []) => defineAction({
  name, objectName, label: name, type: 'script', locations: ['record'],
  params: params.map((param) => ({ ...param, label: param.name })),
  refusals: MORE_REFUSALS, body: postingBody(source),
});
const quantity = { name: 'quantity', type: 'number' as const };

export const PROBES = [
  probe('probe_start', 'erp_inspection', START),
  probe('probe_finish', 'erp_inspection', `${FINISH}\nreturn finish(ctx.recordId, input.rejected || 0);`, [{ name: 'rejected', type: 'number' }]),
  { ...probe('probe_accept', 'erp_inspection', ACCEPT), locations: ['record_row' as const] },
  probe('probe_split', 'erp_inspection', SPLIT, [quantity]),
  probe('probe_hold', 'erp_stock_balance', HOLD, [quantity, { name: 'what', type: 'text' }, { name: 'responsible', type: 'text' }, { name: 'picture', type: 'text' }, { name: 'supplier', type: 'text' }, { name: 'fail', type: 'boolean' }]),
  probe('probe_decide', 'erp_hold', DECIDE, [quantity, { name: 'decision', type: 'text' }]),
  probe('probe_block', 'erp_batch', BLOCK),
];
