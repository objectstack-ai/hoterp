import type { AppObjectName } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { OTHER_REASON, RECEIPT_REASONS } from '../../objects/stock-reasons.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { pressedBy } from '../pressed.js';
import { fromWhole, whole } from '../quantities.js';
import { byId, compare, inChunks, rowsById } from '../records.js';

/**
 * The trail of a batch: rules 122 and 123 of docs/stages/04/design.md, with what docs/stages/06-quality/design.md changes in rule 123, and rule 367 of docs/stages/07/design.md.
 *
 * It is worked out when somebody asks, and nothing of it is stored. It reads the orders of a whole level at once, so its time follows the number of levels and of
 * batches and not the size of the ledger: test/postgres/batch-trail-speed.test.ts. It holds nothing: what is posted while it reads can be on one level and
 * not yet on another.
 *
 * Quantities are whole numbers here (src/logic/quantities.ts).
 */
export interface Trail {
  /** The level of every order, by its id. */
  levels: Map<string, number>;
  /** The item of every batch on the list, the first one included. */
  batches: Map<string, string>;
  /** What the orders used and made, less what came back or was reversed. */
  moved: Map<string, { order: string; item: string; batch: string | null } & Counts>;
  /** Rule 367 of docs/stages/07/design.md: a conversion counts like a work order. Those that were reached, by id, with their level. What went out of them is *used* in `moved`, and what came in *made*. */
  conversions: Map<string, { level: number; number: string; date: string }>;
}

/** *Made* is what came into stock. Finished pieces that wait for inspection or are held stand beside it, and are not in it. */
interface Counts { used: number; made: number; waiting: number; held: number }
const NOTHING: Counts = { used: 0, made: 0, waiting: 0, held: 0 };

/** The objects whose documents move goods of a batch, each with the field that says whose goods they are. */
export type Documents = Partial<Record<AppObjectName, 'customer' | 'supplier'>>;

interface OrderRow {
  level: string;
  order: string;
  item: string;
  batch: string | null;
  /** Empty when the order did not use it, or not make it. */
  used: string | null;
  made: string | null;
  waiting: string | null;
  held: string | null;
}

interface ConvertedRow { level: string; date: string; conversion: string; item: string; batch: string | null; went_out: string | null; came_in: string | null }

interface MovedRow {
  reason: string;
  date: string;
  document: string;
  /** Name of the customer or supplier. A stock movement may have none. */
  party: string | null;
  item: string;
  batch: string;
  quantity: string;
}

/** Every record of which a field has one of these values, read page by page. By id there is never a second page. */
const every = async (ctx: Ctx, object: AppObjectName, field: string, values: (string | null | undefined)[], fields: string[], where: Record<string, unknown> = {}): Promise<Row[]> => {
  const found: Row[] = [];
  for (const some of inChunks([...new Set(values)].filter(Boolean), 100))
    for (let page: Row[] | undefined; !page || page.length === 2000; found.push(...page))
      page = await rowsOf(ctx, object).find({
        where: { [field]: { $in: some }, ...where, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) },
        fields: ['id', field, ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 2000,
      });
  return found;
};

/** What posted issues handed out, less what posted returns brought back: every line with its order. */
type UsedLine = Row & { issue: Row };
const linesOf = async (ctx: Ctx, issues: Map<string, Row>): Promise<UsedLine[]> => {
  const lines = await every(ctx, 'erp_material_issue_line', 'material_issue', [...issues.keys()], ['item', 'batch', 'base_quantity'], { batch: { $ne: null } });
  return lines.map((line) => ({ ...line, issue: issues.get(line.material_issue)! }));
};

const linesWith = async (ctx: Ctx, batches: string[]): Promise<UsedLine[]> => {
  const lines = await every(ctx, 'erp_material_issue_line', 'batch', batches, ['material_issue', 'item', 'base_quantity']);
  const issues = await byId(ctx, 'erp_material_issue', lines.map((line) => line.material_issue), ['status', 'kind', 'work_order']);
  return lines.map((line) => ({ ...line, issue: issues.get(line.material_issue)! })).filter(({ issue }) => issue.status === 'posted');
};

/** The conversions in force with these batches on that side, and all lines of each. */
const convertedWith = async (ctx: Ctx, batches: string[], side: 'out' | 'in'): Promise<{ conversions: Map<string, Row>; lines: (known: Map<string, unknown>) => Promise<Row[]> }> => {
  const named = await every(ctx, 'erp_conversion_line', 'batch', batches, ['conversion'], { side });
  const found = (await byId(ctx, 'erp_conversion', named.map((line) => line.conversion), ['status', 'conversion_number', 'conversion_date'])) as unknown as Map<string, Row>;
  const conversions = new Map([...found].filter(([, { status }]) => status === 'posted'));
  return { conversions, lines: (known) => every(ctx, 'erp_conversion_line', 'conversion', [...conversions.keys()].filter((id) => !known.has(id)), ['side', 'item', 'batch', 'base_quantity']) };
};

type Made = Omit<Counts, 'used'>;
const isAnything = ({ made, waiting, held }: Made) => made > 0 || waiting > 0 || held > 0;

/**
 * What became of the good pieces of these reports, by the id of the report. Without an inspection all of them came into stock. Otherwise the ledger knows what did, because every row
 * that brings pieces in names their report (rule 211 of docs/stages/06-quality/design.md).
 */
const becameOf = async (ctx: Ctx, reports: Row[]): Promise<Map<string, Made>> => {
  const became = new Map(reports.map(({ id, good_quantity }) => [id, { made: whole(good_quantity), waiting: 0, held: 0 }]));
  const inspections = await every(ctx, 'erp_inspection', 'source_record', [...became.keys()], ['status', 'quantity']);
  const inspected = [...new Set(inspections.map(({ source_record }) => source_record))];
  for (const id of inspected) became.get(id)!.made = 0;
  for (const { source_record, status, quantity } of inspections) if (status === 'open' || status === 'in_progress') became.get(source_record)!.waiting += whole(quantity);
  for (const { source_record, left_quantity } of await every(ctx, 'erp_hold', 'source_record', inspected, ['left_quantity'], { status: 'open' })) became.get(source_record)!.held += whole(left_quantity);
  const rows = await every(ctx, 'erp_stock_ledger', 'source_record', inspected, ['quantity'], { source_object: 'erp_production_report', reason: 'made' });
  for (const { source_record, quantity } of rows) became.get(source_record)!.made += whole(quantity);
  return became;
};

/** The work orders that a batch went into and all that followed, or those it came from and all before them. */
export const follow = async (ctx: Ctx, { id, item }: { id: string; item: string }, way: 'where_it_went' | 'what_is_in_it'): Promise<Trail> => {
  const levels = new Map<string, number>();
  const conversions: Trail['conversions'] = new Map();
  const batches = new Map([[id, item]]);
  const moved: Trail['moved'] = new Map();
  const put = (order: string, item: string, batch: string | null, counts: Partial<Counts>) => {
    const key = order + '|' + item + '|' + (batch || '-');
    if (!moved.has(key)) moved.set(key, { order, item, batch: batch || null, ...NOTHING });
    const row = moved.get(key)!;
    for (const [field, quantity] of Object.entries(counts) as [keyof Counts, number][]) row[field] += quantity;
  };
  const putUsed = (lines: UsedLine[]) => {
    for (const { item, batch, base_quantity, issue } of lines) put(issue.work_order, item, batch, { used: (issue.kind === 'return' ? -1 : 1) * whole(base_quantity || 0) });
  };
  /** What the reports of these orders made. Only a report of the last operation names a batch. One of which every piece was scrapped after its inspection made nothing. */
  const madeBy = async (field: 'batch' | 'work_order', values: string[]) => {
    const reports = await every(ctx, 'erp_production_report', field, values, ['work_order', 'product', 'batch', 'good_quantity'].filter((name) => name !== field), {
      status: 'posted', good_quantity: { $gt: 0 }, ...(field === 'batch' ? {} : { batch: { $ne: null } }),
    });
    const became = await becameOf(ctx, reports);
    return reports.map(({ id, work_order, product, batch }) => ({ work_order, product, batch, counts: became.get(id)! })).filter(({ counts }) => isAnything(counts));
  };

  for (let next = [id], level = 1; next.length; level++) {
    let reached: string[];
    if (way === 'where_it_went') {
      putUsed(await linesWith(ctx, next));
      const these = new Set(next);
      // A conversion of a level before stands among them too, when it took one of these batches beside another one.
      reached = [...moved.values()].filter(({ order, batch, used }) => used > 0 && these.has(batch!) && !conversions.has(order)).map(({ order }) => order);
    } else reached = (await madeBy('batch', next)).map(({ work_order }) => work_order);
    // An order that is reached on two levels stands on the first.
    const orders = [...new Set(reached)].filter((order) => !levels.has(order));
    for (const order of orders) levels.set(order, level);
    for (const { work_order, product, batch, counts } of await madeBy('work_order', orders)) put(work_order, product, batch, counts);
    if (way === 'what_is_in_it') {
      const issues = await every(ctx, 'erp_material_issue', 'work_order', orders, ['kind'], { status: 'posted' });
      putUsed(await linesOf(ctx, new Map(issues.map((issue) => [issue.id, issue]))));
    }
    const converted = await convertedWith(ctx, next, way === 'where_it_went' ? 'out' : 'in');
    const lines = await converted.lines(conversions);
    for (const [conversion, { conversion_number, conversion_date }] of converted.conversions) if (!conversions.has(conversion)) conversions.set(conversion, { level, number: conversion_number, date: dayText(conversion_date) });
    for (const { conversion, side, item, batch, base_quantity } of lines) put(conversion, item, batch, { [side === 'out' ? 'used' : 'made']: whole(base_quantity || 0) });
    const here = new Set([...orders, ...lines.map(({ conversion }) => conversion)]);
    next = [];
    for (const { order, item, batch, used, ...made } of moved.values()) {
      if (!here.has(order) || !batch || batches.has(batch) || !(way === 'where_it_went' ? isAnything(made) : used > 0)) continue;
      batches.set(batch, item);
      next.push(batch);
    }
  }

  // An item without batches ends the trail: the orders know how much of it they made and used.
  const orders = await byId(ctx, 'erp_work_order', [...levels.keys()], ['product', 'made_quantity']);
  const materials = way === 'what_is_in_it' ? await every(ctx, 'erp_work_order_material', 'work_order', [...levels.keys()], ['item', 'used_quantity'], { used_quantity: { $gt: 0 } }) : [];
  const items = await byId(ctx, 'erp_item', [...[...orders.values()].map(({ product }) => product), ...materials.map((material) => material.item)], ['batch_tracked']);
  const plain = [...orders.values()].filter(({ product }) => !items.get(product)!.batch_tracked);
  // What waits or is held at the last operation, as a report of it would be there with its batch.
  const last = new Map<string, Row>();
  for (const operation of await every(ctx, 'erp_work_order_operation', 'work_order', plain.map((order) => order.id), ['operation_number', 'to_inspect_quantity', 'held_quantity'], { reported: true }))
    if (operation.operation_number > (last.get(operation.work_order)?.operation_number ?? -1)) last.set(operation.work_order, operation);
  for (const { id: order, product, made_quantity } of plain)
    put(order, product, null, { made: whole(made_quantity || 0), waiting: whole(last.get(order)?.to_inspect_quantity || 0), held: whole(last.get(order)?.held_quantity || 0) });
  for (const { work_order, item, used_quantity } of materials) if (!items.get(item)!.batch_tracked) put(work_order, item, null, { used: whole(used_quantity) });
  return { levels, batches, moved, conversions };
};

/** The batches of a trail that are blocked, by item and batch number, for the action to show first. Nothing when there are none. */
export const blockedOf = async (ctx: Ctx, { batches: listed }: Trail): Promise<{ blocked?: { item: string; batch: string; since: string; why: string }[] }> => {
  const found = [...(await byId(ctx, 'erp_batch', [...listed.keys()], ['batch_number', 'item', 'blocked_since', 'blocked_because'])).values()].filter(({ blocked_since }) => blocked_since);
  if (!found.length) return {};
  const items = await byId(ctx, 'erp_item', found.map(({ item }) => item), ['code']);
  return {
    blocked: found
      .map(({ item, batch_number, blocked_since, blocked_because }) => ({ item: items.get(item)!.code, batch: batch_number, since: dayOf(ctx, blocked_since!), why: blocked_because! }))
      .sort((a, b) => compare(a.item, b.item) || compare(a.batch, b.batch)),
  };
};

const inText = (count: number) => String(fromWhole(count));
const orEmpty = (count: number) => (count > 0 ? inText(count) : null);

/** What the action shows of them, by level, order number, item code and batch number. A row says of one item and batch what the order used and what it made. */
const orderRows = async (ctx: Ctx, { levels, moved }: Pick<Trail, 'levels' | 'moved'>): Promise<OrderRow[]> => {
  const rows = [...moved.values()].filter(({ order, used, ...made }) => levels.has(order) && (used > 0 || isAnything(made)));
  const orders = await byId(ctx, 'erp_work_order', rows.map(({ order }) => order), ['order_number']);
  const items = await byId(ctx, 'erp_item', rows.map(({ item }) => item), ['code']);
  const batches = await byId(ctx, 'erp_batch', rows.map(({ batch }) => batch), ['batch_number']);
  return rows
    .map(({ order, item, batch, used, made, waiting, held }) => ({
      level: levels.get(order)!, order: orders.get(order)!.order_number!, item: items.get(item)!.code, batch: batch && batches.get(batch)!.batch_number,
      used: orEmpty(used), made: orEmpty(made), waiting: orEmpty(waiting), held: orEmpty(held),
    }))
    .sort((a, b) => a.level - b.level || compare(a.order, b.order) || compare(a.item, b.item) || compare(a.batch || '', b.batch || ''))
    .map((row) => ({ ...row, level: String(row.level) }));
};

/** The conversions of a trail, by level, number, item and batch: what went out and what came in. Nothing when there are none. */
const convertedRows = async (ctx: Ctx, { conversions, moved }: Pick<Trail, 'conversions' | 'moved'>): Promise<{ conversions?: ConvertedRow[] }> => {
  const rows = [...moved.values()].filter(({ order }) => conversions.has(order));
  if (!rows.length) return {};
  const items = await byId(ctx, 'erp_item', rows.map(({ item }) => item), ['code']);
  const batches = await byId(ctx, 'erp_batch', rows.map(({ batch }) => batch), ['batch_number']);
  return {
    conversions: rows
      .map(({ order, item, batch, used, made }) => ({ ...conversions.get(order)!, item: items.get(item)!.code, batch: batch && batches.get(batch)!.batch_number, used, made }))
      .sort((a, b) => a.level - b.level || compare(a.number, b.number) || Number(b.used > 0) - Number(a.used > 0) || compare(a.item, b.item) || compare(a.batch || '', b.batch || ''))
      .map(({ level, date, number, item, batch, used, made }) => ({ level: String(level), date, conversion: number, item, batch, went_out: orEmpty(used), came_in: orEmpty(made) })),
  };
};

/**
 * The documents in force that brought the batches of a trail in, or took them out, for one of these reasons, by item, batch, date and number. The way is asked for
 * because *Other* is a reason of both. `documents` names the field of each object
 * with whose goods they were. What came back of a delivery is taken off, because a return names the line it brings back. Nobody records that for a stock movement.
 */
const movedRows = async (ctx: Ctx, { batches: listed }: Pick<Trail, 'batches'>, way: 'in' | 'out', reasons: string[], documents: Documents): Promise<MovedRow[]> => {
  const fields = ['item', 'quantity', 'reason', 'ledger_date', 'source_object', 'source_record', 'source_line', 'source_line_number', 'source_document_number'];
  // With the items, because the ledger's index begins with the item.
  const ledger: Row[] = [];
  for (const some of inChunks([...listed], 100))
    ledger.push(...(await every(ctx, 'erp_stock_ledger', 'batch', some.map(([batch]) => batch), fields, {
      item: { $in: [...new Set(some.map(([, item]) => item))] }, reason: { $in: reasons }, quantity: way === 'in' ? { $gt: 0 } : { $lt: 0 }, source_object: { $in: Object.keys(documents) }, reverses: null,
    })));
  const back = new Map<string, number>();
  const returns = await every(ctx, 'erp_delivery_line', 'returned_line', ledger.filter((row) => row.source_object === 'erp_delivery').map((row) => row.source_line), ['delivery', 'base_quantity']);
  const returned = await byId(ctx, 'erp_delivery', returns.map((line) => line.delivery), ['status']);
  for (const { returned_line, delivery, base_quantity } of returns)
    if (returned.get(delivery)!.status === 'posted') back.set(returned_line, (back.get(returned_line) || 0) + whole(base_quantity));

  const rows: (Row & { quantity: number; party: string | null })[] = [];
  for (const [object, party] of Object.entries(documents) as [AppObjectName, 'customer' | 'supplier'][]) {
    const here = ledger.filter((row) => row.source_object === object);
    const sources = await rowsById(ctx, object, here.map((row) => row.source_record), ['status', party]);
    const parties = await rowsById(ctx, 'erp_' + party, [...sources.values()].map((source) => source[party]), ['name']);
    for (const row of here) {
      const source = sources.get(row.source_record)!;
      const quantity = Math.abs(whole(row.quantity)) - (object === 'erp_delivery' ? back.get(row.source_line) || 0 : 0);
      if (source.status !== 'posted' || quantity <= 0) continue;
      rows.push({ ...row, quantity, party: source[party] ? parties.get(source[party])!.name : null });
    }
  }
  const items = await byId(ctx, 'erp_item', rows.map(({ item }) => item), ['code']);
  const batches = await byId(ctx, 'erp_batch', rows.map(({ batch }) => batch), ['batch_number']);
  return rows
    .map((row) => ({
      reason: row.reason, date: dayText(row.ledger_date), document: row.source_document_number, line: Number(row.source_line_number), party: row.party,
      item: items.get(row.item)!.code, batch: batches.get(row.batch)!.batch_number, quantity: row.quantity,
    }))
    .sort((a, b) => compare(a.item, b.item) || compare(a.batch, b.batch) || compare(a.date, b.date) || compare(a.document, b.document) || a.line - b.line)
    .map(({ line, ...row }) => ({ ...row, quantity: inText(row.quantity) }));
};

/** An inspection of goods or pieces of a batch on the list. */
interface InspectionRow { document: string; item: string; batch: string; quantity: string }

/**
 * The inspections of the batches of a trail, by item, batch and number: those that are finished, with what was found, and those that still wait. Left out is what was cancelled, and what
 * came with a document that was reversed, as the document is. Nothing when there are none.
 */
const inspectionsOf = async (ctx: Ctx, { batches: listed }: Pick<Trail, 'batches'>): Promise<{ inspected?: (InspectionRow & { date: string; accepted: string; rejected: string })[]; to_inspect?: InspectionRow[] }> => {
  const fields = ['item', 'status', 'quantity', 'accepted_quantity', 'rejected_quantity', 'inspection_number', 'finished_at'];
  const found = await every(ctx, 'erp_inspection', 'batch', [...listed.keys()], fields, { status: { $ne: 'cancelled' }, source_reversed: { $ne: true } });
  const items = await byId(ctx, 'erp_item', found.map(({ item }) => item), ['code']);
  const batches = await byId(ctx, 'erp_batch', found.map(({ batch }) => batch), ['batch_number']);
  const rowOf = ({ inspection_number, item, batch, quantity }: Row) => ({ document: inspection_number, item: items.get(item)!.code, batch: batches.get(batch)!.batch_number, quantity: inText(whole(quantity)) });
  const inOrder = <R extends InspectionRow>(rows: R[]) => rows.sort((a, b) => compare(a.item, b.item) || compare(a.batch, b.batch) || compare(a.document, b.document));
  const done = found.filter(({ status }) => status === 'done');
  const inspected = inOrder(done.map((row) => ({ ...rowOf(row), date: dayOf(ctx, row.finished_at), accepted: inText(whole(row.accepted_quantity || 0)), rejected: inText(whole(row.rejected_quantity || 0)) })));
  const to_inspect = inOrder(found.filter(({ status }) => status !== 'done').map(rowOf));
  return { ...(inspected.length ? { inspected } : {}), ...(to_inspect.length ? { to_inspect } : {}) };
};

/** The batch that a button is on, for a caller who may see it and holds the capability. */
const pressedBatch = async (ctx: ActionContext<'erp_batch', unknown>) => {
  pressedBy(ctx, 'erp_trace_batches');
  const batch = await ctx.api.object('erp_batch').findOne({ where: { id: ctx.recordId! } });
  if (!batch) throw { code: 'DOCUMENT_NOT_FOUND' };
  return batch;
};

/** The button *Where Did It Go*. */
export const whereDidItGo = async (_input: unknown, ctx: ActionContext<'erp_batch', unknown>) => {
  const trail = await follow(ctx, await pressedBatch(ctx), 'where_it_went');
  const out = await movedRows(ctx, trail, 'out', ['sale', 'sample'], { erp_stock_movement: 'customer', erp_delivery: 'customer' });
  const because = (wanted: string) => out.filter(({ reason }) => reason === wanted).map(({ reason, ...row }) => row);
  const samples = because('sample');
  return { ...(await blockedOf(ctx, trail)), sold: because('sale'), ...(samples.length ? { samples } : {}), orders: await orderRows(ctx, trail), ...(await convertedRows(ctx, trail)) };
};

/** The button *What Is in It*. */
export const whatIsInIt = async (_input: unknown, ctx: ActionContext<'erp_batch', unknown>) => {
  const trail = await follow(ctx, await pressedBatch(ctx), 'what_is_in_it');
  const reasons = [...RECEIPT_REASONS, OTHER_REASON].map(({ value }) => value);
  const received: Record<string, Omit<MovedRow, 'reason'>[]> = { purchase: [] };
  for (const { reason, ...row } of await movedRows(ctx, trail, 'in', reasons, { erp_stock_movement: 'supplier', erp_purchase_receipt: 'supplier' })) (received[reason] ??= []).push(row);
  return { ...(await blockedOf(ctx, trail)), orders: await orderRows(ctx, trail), ...(await convertedRows(ctx, trail)), ...(await inspectionsOf(ctx, trail)), received };
};
