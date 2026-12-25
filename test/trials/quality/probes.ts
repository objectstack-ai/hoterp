import { defineAction } from '@objectstack/spec/ui';
import type { PostMovement } from '../../../src/actions/post-movement.action';
import { MOVING } from '../../../src/posting/moving';
import { POSTING_REFUSALS, postingBody } from '../../../src/posting/posting';
import { refusals, type RefusalCode } from '../../../src/posting/refusals';
import { STARTING_OVER, TAKING_MADE_FOR } from '../../../src/production/made-for';
import { ORDER_NUMBERS } from '../../../src/production/order-numbers';
import { WORK_ORDERS } from '../../../src/production/work-orders';
import { HELD_LINES } from '../../../src/quality/held';
import { MAKE_INSPECTIONS } from '../../../src/quality/inspecting';
import { QUALITY_LOCKS } from '../../../src/quality/locks';
import { DECIDE_ON_PIECES } from '../../../src/quality/workshop/decisions';
import { FINISH_PIECES } from '../../../src/quality/workshop/finish';
import { PIECES_OF_REPORT } from '../../../src/quality/workshop/report';
import { END_OF_PIECES } from '../../../src/quality/workshop/reversal';

/**
 * What the texts of src/quality/workshop say that a later card writes, in the design's *Order of writes*, to race it and to measure what it costs. They check only what a trial is
 * about: ⛔ no rule is built from them, and no example is tested with them. The card that writes one of them takes its probe out, and the last one this file.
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
  'QUANTITY_NOT_POSSIBLE', 'WORK_ORDER_NOT_RELEASED', 'MORE_THAN_WANTED', 'HELD_LINE_STAYS', 'HELD_GOODS_GONE',
] satisfies RefusalCode[];
/** What a changed action may refuse with besides its own. */
export const MORE_REFUSALS = refusals(...CODES);

/** What several of these texts begin with, for bodies that have `MOVING` or `ORDERS` and `GOODS_FOR` already. */
const PIECES = `${WORK_ORDERS}${ORDER_NUMBERS}${STARTING_OVER}${TAKING_MADE_FOR}
const day = new Date().toISOString().slice(0, 10);
const Operations = ctx.api.object('erp_work_order_operation');
const batchById = async (id) => (id ? ctx.api.object('erp_batch').findOne({ where: { id } }) : null);
const goodsOf = ({ sales_order_line, work_order_material, product, base_unit }, batch, quantity) => [{ source: { sales_order_line, work_order_material, item: product, base_unit }, batch, quantity }];
const madeRow = (order, of, quantity) => ({
  item: order.product, warehouse: order.product_warehouse, batch: of.batch, quantity, unit: order.base_unit, date: day, reason: 'made',
  source: { object: of.source_object, record: of.source_record, line: of.source_record, line_number: 0, document_number: of.source_document_number },
});
/** The balance rows that may be missing when pieces come in, made before the transaction. */
const roomFor = async (seen) => {
  const order = await ctx.api.object('erp_work_order').findOne({ where: { id: seen.work_order } });
  await createMissingBalances([madeRow(order, seen, 1)], locksOf(goodsOf(order, await batchById(seen.batch), 1), order.product_warehouse));
};
/** Changes the numbers of the operation, and brings \`into\` pieces into stock when it is the last one. \`write\` makes what goes with it. */
const movePieces = async ({ order, operations, materials, goodsFor }, of, { change, into = 0, write }) => {
  const operation = operations.find(({ id }) => id === of.operation);
  const counts = Object.fromEntries(Object.entries(change).map(([field, count]) => [field, fromWhole(whole(operation[field] || 0) + count)]));
  Object.assign(operation, counts);
  const comesIn = into > 0 && reportedOf(operations).pop() === operation;
  const items = await byId('erp_item', [order.product, ...materials.map(({ item }) => item)], ['decimals']);
  const goods = comesIn ? goodsOf(order, await batchById(of.batch), into) : [];
  await postRows({
    today: day, date: comesIn ? day : null, rows: comesIn ? [madeRow(order, of, fromWhole(into))] : [], locks: locksOf(goods, order.product_warehouse),
    check: async () => {
      await write();
      const decimals = new Map([...items].map(([id, item]) => [id, Number(item.decimals)]));
      await writeNumbers(order.id, { operations: [{ id: operation.id, ...counts }] }, numbersOf({ order, operations, materials, decimals }));
      await writeReservations(toReserve(meantFor(goods, goodsFor, order.product_warehouse, day)));
    },
  });
};
`;

/** Rules 202, 210 and 211, for the report. */
const REPORT_OF_PIECES = `${MAKE_INSPECTIONS}
const planForPieces = async ({ order, operation, isLast }) =>
  operation.plan || (isLast ? (await ctx.api.object('erp_item').findOne({ where: { id: order.product } })).inspect_when_made : null) || null;
const inspectPieces = async ({ order, operation, report, batch, inspected_by }) => {
  await makeInspections([{
    goods: {
      item: order.product, unit: order.base_unit, batch: batch && batch.id, work_order: order.id, operation: operation.id,
      source_object: 'erp_production_report', source_record: report.id, source_line: report.id, source_line_number: 0, source_document_number: report.report_number,
    },
    quantity: report.good_quantity, kind: 'made', plan: inspected_by,
  }]);
};
`;

/** The end of rule 211. */
const END_PIECES = `${QUALITY_LOCKS}
const endPiecesOf = async ({ id: source_record }) => {
  const ended = { to_inspect: 0, held: 0, scrapped: 0 };
  const idsOf = async (object) => (await ctx.api.object(object).find({ where: { source_record }, fields: ['id'], limit: 5000 })).map(({ id }) => id).sort((a, b) => (a < b ? -1 : 1));
  for (const id of await idsOf('erp_inspection')) {
    const { status, quantity } = await takeInspection(id);
    const isOpen = ['open', 'in_progress'].includes(status);
    if (isOpen) ended.to_inspect += whole(quantity);
    await ctx.api.object('erp_inspection').update({ id, source_reversed: true, ...(isOpen ? { status: 'cancelled' } : {}) });
  }
  for (const id of await idsOf('erp_hold')) {
    ended.held += whole((await takeHold(id)).left_quantity);
    await ctx.api.object('erp_hold').update({ id, status: 'cancelled', left_quantity: 0 });
    for (const { quantity } of await ctx.api.object('erp_hold_decision').find({ where: { hold: id, decision: 'scrap', taken_back: false }, limit: 500 })) ended.scrapped += whole(quantity);
  }
  return ended;
};
`;

/** The half of rule 207 for pieces of an operation. */
const FINISH_OF_PIECES = `${PIECES}
const finishPieces = async (seen, { rejected = 0, reason, what_is_wrong } = {}, only) => {
  await roomFor(seen);
  return untilHeld(async (again) => {
    let now;
    const inspection = await takeUnfinished(seen, async () => { now = await takeWorkOrderAndMadeFor(seen.work_order, again); });
    const instead = only && (await only(inspection));
    if (instead !== undefined) return instead;
    const [all, bad] = [whole(inspection.quantity), whole(rejected || 0)];
    await Inspections.update({ id: inspection.id, status: 'done', finished_at: new Date().toISOString(), accepted_quantity: fromWhole(all - bad), rejected_quantity: fromWhole(bad), not_ok_quantity: fromWhole(bad) });
    let hold;
    await movePieces(now, inspection, {
      change: { to_inspect_quantity: 0 - all, held_quantity: bad }, into: all - bad,
      write: async () => { if (bad) hold = await makeHold({ goods: inspection, quantity: fromWhole(bad), reason, what_is_wrong, inspection: inspection.id }); },
    });
    return hold ? { outcome: 'held', hold: hold.hold_number, hold_id: hold.id } : {};
  });
};
`;

/** The last column of rule 213. */
const DECISIONS_ON_PIECES = `${PIECES}
const decideOnPieces = async (decision) => {
  const passes = decision === 'good_after_all' || decision === 'use_as_is';
  if (passes) await roomFor(seen);
  return untilHeld(async (again) => {
    let now;
    const { hold, quantity } = await takeGoods(async () => {
      now = await takeWorkOrderAndMadeFor(seen.work_order, again);
      if (decision === 'good_after_all' && seen.inspection) await takeInspection(seen.inspection);
    });
    await takeOff(hold, quantity);
    let inspection;
    await movePieces(now, hold, {
      change: {
        held_quantity: 0 - quantity, ...(decision === 'inspect_again' ? { to_inspect_quantity: quantity } : {}), ...(decision === 'scrap' ? { good_quantity: 0 - quantity, scrapped_quantity: quantity } : {}),
      },
      into: passes ? quantity : 0,
      write: async () => {
        if (decision === 'inspect_again') {
          const { plan } = await ctx.api.object('erp_inspection').findOne({ where: { id: seen.inspection } });
          [inspection] = await makeInspections([{ goods: hold, quantity: fromWhole(quantity), kind: 'made', plan, hold: hold.id }]);
        }
        await writeDecision(hold, { decision, quantity, inspection, ...decided });
      },
    });
    return { inspection };
  });
};
`;

/** *Take Back*, with the second half of rule 115. */
const TAKE_BACK = `${MOVING}${QUALITY_LOCKS}${PIECES}
const seen = await ctx.api.object('erp_hold').findOne({ where: { id: ctx.record.hold } });
return untilHeld(async (again) => {
  await takeSource(seen);
  const now = await takeWorkOrderAndMadeFor(seen.work_order, again);
  const hold = await takeHold(seen.id);
  const decision = await ctx.api.object('erp_hold_decision').findOne({ where: { id: ctx.recordId } });
  if (decision.taken_back || hold.status === 'cancelled') throw { code: 'HOLD_CLOSED', params: { hold: hold.hold_number } };
  const count = whole(decision.quantity);
  const reported = reportedOf(now.operations);
  const operation = reported.find(({ id }) => id === hold.operation);
  const most = whole(now.order.to_make_quantity) + scrappedFrom(operation, reported, true) - whole(operation.good_quantity);
  if (count > most) throw { code: 'MORE_THAN_WANTED', params: { operation: operation.name, order: now.order.order_number, good: String(fromWhole(count)), most: String(fromWhole(most)) } };
  await ctx.api.object('erp_hold').update({ id: hold.id, status: 'open', left_quantity: fromWhole(whole(hold.left_quantity) + count) });
  await movePieces(now, hold, {
    change: { good_quantity: count, scrapped_quantity: 0 - count, held_quantity: count },
    write: () => ctx.api.object('erp_hold_decision').update({ id: decision.id, taken_back: true }),
  });
  return {};
});
`;

/** Rule 214 for the third of the documents it names: the draft that *Rework* makes, and its posting. */
const REWORK = `
const hold = await ctx.api.object('erp_hold').findOne({ where: { id: ctx.recordId } });
return ctx.api.transaction(async () => {
  const issue = await ctx.api.object('erp_material_issue').insert({ kind: 'issue', work_order: input.work_order, warehouse: hold.warehouse, issue_date: new Date().toISOString().slice(0, 10), last_line_number: 1 });
  await ctx.api.object('erp_material_issue_line').insert({
    material_issue: issue.id, line_number: 1, item: hold.item, batch: hold.batch, unit: hold.unit, base_unit: hold.unit, quantity: input.quantity, base_units_per_unit: 1, base_quantity: input.quantity, hold: hold.id,
  });
  return { issue: issue.id };
}, { require: true });
`;
const POST_HELD: [string, string][] = [
  [`const refuseOn = (line, item, code`, `${QUALITY_LOCKS}${HELD_LINES}\nconst refuseOn = (line, item, code`],
  [`quantity: kind === 'issue' ? -base_quantity : base_quantity, unit: item.base_unit, date,`, `quantity: kind === 'issue' ? -base_quantity : base_quantity, unit: item.base_unit, date, ...(line.hold ? { held: -base_quantity } : {}),`],
  [`const { today, date, lines, rows, book, last } = await read(now);`, `const { today, date, lines, rows, book, last } = await read(now);\n  const taken = await takeHeldLines(lines, { stays: true, warehouse: issue.warehouse });`],
  [`      const ids = new Map();\n      for (const { id: added`, `      await decideLines(taken, { decision: 'rework', decided_on: date, document_object: 'erp_material_issue', document_record: id, document_number: issue.issue_number });\n      const ids = new Map();\n      for (const { id: added`],
];

const FINISHED: [string, string][] = [[FINISH_PIECES, FINISH_OF_PIECES]];
/** The buttons whose bodies post for no order bring no text for it yet. */
const ofPieces = (...before: string[]): [string, string][] => [[DECIDE_ON_PIECES, before.join('') + DECISIONS_ON_PIECES]];
/** By the name of the action each of these is put into. The report posts, so it has every text but the one that makes inspections. */
export const CHANGES: Record<string, [string, string][]> = {
  erp_report_operation: [[PIECES_OF_REPORT, REPORT_OF_PIECES]],
  erp_reverse_production_report: [[END_OF_PIECES, END_PIECES]],
  erp_finish_inspection: FINISHED,
  erp_accept_inspections: FINISHED,
  erp_held_goods_good_after_all: ofPieces(MAKE_INSPECTIONS),
  erp_held_goods_use_as_is: ofPieces(MAKE_INSPECTIONS),
  erp_held_goods_inspect_again: ofPieces(MOVING),
  erp_held_goods_scrap: ofPieces(MOVING, MAKE_INSPECTIONS),
  erp_post_material_issue: POST_HELD,
};

const row = `const rowOf = ({ item, warehouse, batch, unit }, today, change) => ({ item, warehouse, batch, unit, quantity: 0, date: today, reason: 'other', source: {}, ...change });`;
const today = 'new Date().toISOString().slice(0, 10)';

/** A hold with whom to tell, or nobody, and with \`fail\` a refusal after it is made: for the trial of the notice. Everything else presses the real *Hold Goods*. */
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

const probe = (name: string, objectName: string, source: string, params: { name: string; type: 'number' | 'text' | 'boolean' }[] = []) => defineAction({
  name, objectName, label: name, type: 'script', locations: ['record'],
  params: params.map((param) => ({ ...param, label: param.name })),
  refusals: MORE_REFUSALS, body: postingBody(source),
});
const quantity = { name: 'quantity', type: 'number' as const };

export const PROBES = [
  probe('probe_hold', 'erp_stock_balance', HOLD, [quantity, { name: 'what', type: 'text' }, { name: 'responsible', type: 'text' }, { name: 'picture', type: 'text' }, { name: 'supplier', type: 'text' }, { name: 'fail', type: 'boolean' }]),
  probe('probe_take_back', 'erp_hold_decision', TAKE_BACK),
  probe('probe_rework', 'erp_hold', REWORK, [quantity, { name: 'work_order', type: 'text' }]),
];
