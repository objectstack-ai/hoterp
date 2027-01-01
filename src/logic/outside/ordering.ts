import type { AppFieldName, AppRecord, AppWhere, HookContext } from '@objectstack/spec/data';
import type { Ctx, LineHook, Row } from '../context.js';
import { dayText } from '../days.js';
import type { LineOfDraft } from '../drafts.js';
import { takeOrders, type AnyOrder, type OrderLine } from '../goods/orders.js';
import { numbersOf, writeNumbers } from '../production/order-numbers.js';
import { listOf, operationsOf, titleOf, type Operation, type WorkOrder } from '../production/work-orders.js';
import { fromWhole, whole } from '../quantities.js';
import { allOf, byId, compare, inChunks } from '../records.js';

/**
 * Rules 272, 278 and 279 of docs/stages/05/design.md: ordering outside work. *Order Outside Work* itself (rule 273) is in order-outside-work.ts.
 * What a function refuses with goes on the list for it in src/outside/ordering.ts, which its callers declare.
 *
 * *Order of writes*: purchase orders, purchase requests, sales orders, and then the work orders, those of one kind by id, sorted in the program.
 */

/** Each number once, sorted, ten at most. For a refusal. */
const named = (numbers: (string | null)[]) => listOf([...new Set(numbers.map((number) => number!))].sort());

/** What `takeOutside` answers: the work orders and all their operations, by id, as they are once these orders are held, and the ids of the operations that lines name. */
export interface TakenOutside {
  named: Set<string>;
  orders: Map<string, WorkOrder>;
  operations: Map<string, Operation>;
}

/**
 * Rules 272 and 278, for Confirm, Reopen, Close, Cancel and Change Dates of a purchase order: holds the work orders whose operations the lines of these purchase orders
 * name, whatever state they are in, and answers what the others need. Called when the purchase orders, requests and sales orders are taken.
 */
export const takeOutside = async (ctx: Ctx, purchase_orders: string[]): Promise<TakenOutside> => {
  const names = new Set<string>();
  // An order has 500 lines at most when it is confirmed.
  for (const some of inChunks([...new Set(purchase_orders)], 10))
    for (const { work_order_operation } of await ctx.api.object('erp_purchase_order_line').find({
      where: { purchase_order: { $in: some }, work_order_operation: { $ne: null } }, fields: ['id', 'work_order_operation'], limit: 5000,
    })) names.add(work_order_operation!);
  if (!names.size) return { named: names, orders: new Map(), operations: new Map() };
  const works = [...(await byId(ctx, 'erp_work_order_operation', [...names], ['work_order'])).values()].map(({ work_order }) => work_order);
  const orders = (await takeOrders(ctx, [{ object: 'erp_work_order', ids: works }])) as unknown as Map<string, WorkOrder>;
  // Read once they are held: somebody may have changed them while this one waited.
  const operations = new Map<string, Operation>();
  for (const some of inChunks([...orders.keys()], 10))
    for (const operation of (await ctx.api.object('erp_work_order_operation').find({ where: { work_order: { $in: some } }, limit: 5000 })) as Operation[]) operations.set(operation.id, operation);
  return { named: names, orders, operations };
};

/** Whether the line is one for outside work. It is one of a service and has a warehouse all the same. */
export const forOutside = (line: Row): boolean => Boolean(line.work_order_operation);

/** What Confirm asks of such a line. `open` is what will be open on it, a whole number. */
export const refuseOutsideLine = async (
  ctx: Ctx, { order, line, item, open }: { order: AnyOrder; line: OrderLine; item: AppRecord<'erp_item'>; open: number }, { orders, operations }: TakenOutside,
): Promise<void> => {
  if (!forOutside(line) || !open) return;
  const operation = operations.get(line.work_order_operation);
  const work = operation && orders.get(operation.work_order);
  const params = {
    line: String(line.line_number), item: item.code, operation: operation ? titleOf(operation) : '-', order: work ? work.order_number! : '-', document: order.order_number,
  };
  const refusal = (reason?: string, more?: Record<string, string>) => ({ code: 'LINE_NOT_FOR_OPERATION', ...(reason ? { reason } : {}), params: { ...params, ...more } });
  if (!operation || !work) throw refusal('gone');
  if (work.status === 'finished' || work.status === 'cancelled') throw refusal(work.status);
  if (!operation.service) throw refusal('in_the_house_by_now');
  if (operation.service !== line.item) throw refusal(undefined, { other_item: (await byId(ctx, 'erp_item', [operation.service], ['code'])).get(operation.service)!.code });
  if (!operation.supplier) throw refusal('no_supplier');
  if (operation.supplier !== order.supplier) throw refusal('other_supplier', { supplier: (await byId(ctx, 'erp_supplier', [operation.supplier], ['name'])).get(operation.supplier)!.name });
  if (line.unit !== item.base_unit) throw refusal('other_unit');
  // Half a piece could never be received, also where the service has more decimals than what is made. A whole number always fits, and most lines have one.
  if (whole(line.quantity) % 1e5) {
    const { code, decimals } = (await byId(ctx, 'erp_item', [work.product], ['code', 'decimals'])).get(work.product)!;
    if (whole(line.quantity) % 10 ** (5 - Number(decimals)))
      throw refusal(Number(decimals) ? 'decimals' : 'whole', { product: code, quantity: String(Number(line.quantity)), decimals: String(decimals) });
  }
  if (!line.warehouse) throw { code: 'LINE_WAREHOUSE_MISSING', params: { line: params.line, item: item.code } };
};

/**
 * What is printed for the supplier, by the id of the line. Confirm keeps it, as it keeps where to deliver, so that a
 * paper that was sent out can be printed again. Only of lines that order something.
 */
export const worksToDo = async (ctx: Ctx, lines: Row[], { orders, operations }: TakenOutside): Promise<Map<string, string>> => {
  const works = lines.flatMap((line) => {
    const operation = forOutside(line) && whole(line.quantity) > 0 && operations.get(line.work_order_operation);
    return operation ? [{ line, operation, work: orders.get(operation.work_order)! }] : [];
  });
  const products = await byId(ctx, 'erp_item', works.map(({ work }) => work.product), ['code', 'name']);
  return new Map(works.map(({ line, operation, work }) => [line.id, workToDo(work, operation, products.get(work.product)!)]));
};
/** What a line buys, from the draft on: 'WO-000012 · 20 Coat · FRAME Frame', and the instructions of the operation as they are now. */
export const workToDo = (
  work: Pick<WorkOrder, 'order_number'>, operation: Pick<Operation, 'operation_number' | 'name'> & { instructions?: string | null }, { code, name }: Pick<AppRecord<'erp_item'>, 'code' | 'name'>,
): string => [work.order_number, titleOf(operation), code + ' ' + name].join(' · ') + (operation.instructions ? '\n' + operation.instructions : '');

/** Cancel, while a receipt in force names a line for outside work. */
export const refuseReceived = async (ctx: Ctx, purchase_order: string): Promise<void> => {
  const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { purchase_order, work_order_operation: { $ne: null } }, fields: ['id'], limit: 1000 });
  const receipts: string[] = [];
  for (const some of inChunks(lines, 100))
    for (const { purchase_receipt } of await ctx.api.object('erp_purchase_receipt_line').find({ where: { order_line: { $in: some.map(({ id }) => id) } }, fields: ['id', 'purchase_receipt'], limit: 5000 }))
      receipts.push(purchase_receipt);
  const posted = [...(await byId(ctx, 'erp_purchase_receipt', receipts, ['receipt_number', 'status'])).values()].filter(({ status }) => status === 'posted');
  if (!posted.length) return;
  const { order_number } = (await ctx.api.object('erp_purchase_order').findOne({ where: { id: purchase_order } }))!;
  throw { code: 'OUTSIDE_WORK_RECEIVED', params: { document: order_number, receipts: named(posted.map(({ receipt_number }) => receipt_number)) } };
};

/** What an open purchase order line says for *on order*. */
type Ordering = Pick<AppRecord<'erp_purchase_order_line'>, 'work_order_operation' | 'open_quantity' | 'expected_on'>;
/**
 * *On order* and *expected on* of the operations of a work order whose ids are in `names`, from the purchase order lines that name them, and what follows from both. It writes only
 * what changes. *On order* moves nothing but *to order* and *not needed*, so nothing else is taken from `numbersOf`, and the materials need not be read.
 */
export const writeOrdered = async (ctx: Ctx, order: WorkOrder, operations: Operation[], names: Set<string>, lines: Ordering[]): Promise<void> => {
  const day = (date?: string | null) => (date ? dayText(date) : null);
  const changes: (Partial<Operation> & { id: string })[] = [];
  for (const operation of operations.filter(({ id }) => names.has(id))) {
    const open = lines.filter((line) => line.work_order_operation === operation.id && whole(line.open_quantity || 0) > 0);
    const on_order_quantity = fromWhole(open.reduce((sum, line) => sum + whole(line.open_quantity), 0));
    const expected_on = open.map((line) => day(line.expected_on)).filter(Boolean).sort()[0] || null;
    if (whole(on_order_quantity) !== whole(operation.on_order_quantity || 0)) changes.push({ id: operation.id, on_order_quantity });
    if (expected_on !== day(operation.expected_on)) changes.push({ id: operation.id, expected_on });
    Object.assign(operation, { on_order_quantity, expected_on });
  }
  const follows = numbersOf({ order, operations, materials: [], decimals: new Map() }).operations.flatMap(({ id, to_order_quantity, not_needed_quantity }) => {
    const numbers = { ...(to_order_quantity === undefined ? {} : { to_order_quantity }), ...(not_needed_quantity === undefined ? {} : { not_needed_quantity }) };
    return names.has(id) && Object.keys(numbers).length ? [{ id, ...numbers }] : [];
  });
  await writeNumbers(ctx, order.id, { operations: changes }, { operations: follows });
};
/** For a line that was confirmed: another operation, or what scrapped pieces cost once some were received. */
const refuseAgreedOtherwise = async (ctx: LineHook, { line, before, id }: LineOfDraft) => {
  const refuse = async (more = {}, reason?: 'scrap') => {
    const order = await ctx.api.object('erp_purchase_order').findOne({ where: { id } });
    throw { code: 'LINE_KEEPS_OPERATION', ...(reason ? { reason } : {}), params: { line: String(line.line_number), document: order?.order_number || '-', ...more } };
  };
  if ((line.work_order_operation || null) !== (before.work_order_operation || null)) await refuse();
  if (Boolean(line.scrapped_is_paid) === Boolean(before.scrapped_is_paid)) return;
  const lines = await ctx.api.object('erp_purchase_receipt_line').find({ where: { order_line: before.id }, fields: ['id', 'purchase_receipt'], limit: 1000 });
  const receipts = [...(await byId(ctx, 'erp_purchase_receipt', lines.map(({ purchase_receipt }) => purchase_receipt), ['receipt_number', 'status'])).values()].filter(({ status }) => status === 'posted');
  if (receipts.length) await refuse({ receipts: named(receipts.map(({ receipt_number }) => receipt_number)) }, 'scrap');
};
/**
 * Whether a line that comes back from the recycle bin is for outside work: one that was deleted before an update has no mark. The platform gives back the operation that the line named, also when that is deleted by now, and
 * then the line stays marked.
 */
export const markRestored = async (ctx: HookContext<'erp_purchase_order_line', 'afterRestore'>): Promise<void> => {
  const { id, work_order_operation } = ctx.result;
  await ctx.api.object('erp_purchase_order_line').update({ id, outside_work: Boolean(work_order_operation) });
};
/**
 * Rule 272, for the hook of a purchase order line, right behind `lineOfDraft`: item, unit and warehouse of a line that names an operation, on `line` and `ctx.input`. The operation
 * says what is bought, as an order line does on a receipt, so another item goes. Once the line was confirmed it says nothing any more: what it orders is agreed with the supplier,
 * and Confirm asks whether that still fits.
 */
export const outsideOnOrderLine = async (ctx: LineHook, taken: LineOfDraft): Promise<void> => {
  const { line, before, id, byPerson } = taken;
  if (!byPerson || ctx.event === 'beforeDelete') return;
  const operation = line.work_order_operation || null;
  const chosen = operation !== (before?.work_order_operation || null);
  const keep = (values: Record<string, unknown>) => { Object.assign(line, values); Object.assign(ctx.input, values); };
  // What was typed in this save, and not what the line had.
  const typed = (field: string) => (ctx.input[field] || null) !== null && ctx.input[field] !== before?.[field];
  // What scrapped pieces cost is agreed for outside work only.
  if (!operation && line.scrapped_is_paid) keep({ scrapped_is_paid: false });
  if (before?.confirmed) await refuseAgreedOtherwise(ctx, taken);
  // For whoever reads the line and not the operation.
  if (Boolean(operation) !== Boolean(line.outside_work)) keep({ outside_work: Boolean(operation) });
  // Not for outside work any more: as a line for a service it has no warehouse (rule 29).
  if (!operation && chosen && before) keep({ work_to_do: null, ...(typed('warehouse') ? {} : { warehouse: null }) });
  if (!operation || before?.confirmed) return;

  const step = (await ctx.api.object('erp_work_order_operation').findOne({ where: { id: operation } })) as Operation | null;
  if (!step) return; // the platform refuses one that does not exist
  const work = (await ctx.api.object('erp_work_order').findOne({ where: { id: step.work_order } })) as WorkOrder;
  const params = { line: String(line.line_number), operation: titleOf(step), order: work.order_number };
  if (!step.service) {
    if (chosen) throw { code: 'LINE_NOT_FOR_OPERATION', reason: 'in_the_house', params };
    return;
  }
  const service = (await ctx.api.object('erp_item').findOne({ where: { id: step.service } }))!;
  if (typed('unit') && line.item === service.id && line.unit !== service.base_unit) throw { code: 'LINE_NOT_FOR_OPERATION', reason: 'other_unit', params: { ...params, item: service.code } };
  keep({ item: service.id, unit: service.base_unit });
  if (chosen) keep({ work_to_do: workToDo(work, step, (await ctx.api.object('erp_item').findOne({ where: { id: work.product } }))!) });
  if (!line.warehouse || (chosen && !typed('warehouse')))
    keep({ warehouse: work.product_warehouse || line.warehouse || (await ctx.api.object('erp_purchase_order').findOne({ where: { id } }))?.warehouse || null });
};
/**
 * Rule 278, for a hook of its own: *on order* of the operation when a confirmed line is deleted. The hook of the line comes first and holds the purchase order, and this one the work
 * order after it. The line is read again, because `ctx.previous` was read before the wait.
 */
export const outsideOrderLineDeleted = async (ctx: HookContext<'erp_purchase_order_line', 'beforeDelete'>): Promise<void> => {
  const before = await ctx.api.object('erp_purchase_order_line').findOne({ where: { id: ctx.previous.id } });
  if (!before?.work_order_operation || whole(before.open_quantity || 0) <= 0) return;
  const step = await ctx.api.object('erp_work_order_operation').findOne({ where: { id: before.work_order_operation } });
  if (!step) return;
  const order = (await takeOrders(ctx, [{ object: 'erp_work_order', ids: [step.work_order] }])).get(step.work_order) as unknown as WorkOrder;
  const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: step.id, open_quantity: { $gt: 0 } }, limit: 1000 });
  await writeOrdered(ctx, order, await operationsOf(ctx, order.id), new Set([step.id]), lines.filter(({ id }) => id !== before.id));
};

/**
 * *On order* and *expected on* of these operations, from the purchase order lines as they are written by then, and what `numbersOf` works out from them. Change Dates calls
 * it too, which changes no quantity.
 */
export const writeOnOrder = async (ctx: Ctx, { named: names, orders, operations }: TakenOutside): Promise<void> => {
  const lines: Ordering[] = [];
  for (const some of inChunks([...names], 100))
    lines.push(...(await ctx.api.object('erp_purchase_order_line').find({
      where: { work_order_operation: { $in: some }, open_quantity: { $gt: 0 } }, fields: ['id', 'work_order_operation', 'open_quantity', 'expected_on'], limit: 5000,
    })));
  for (const order of orders.values()) await writeOrdered(ctx, order, [...operations.values()].filter(({ work_order }) => work_order === order.id), names, lines);
};

/** Rule 272, for Copy of a purchase order: the lines that a copy gets, and in `answer` what Copy says of the others, with the outcome `without_outside_work`. */
export const copiedLines = (original: Row, lines: Row[]): { kept: Row[]; answer: Record<string, unknown> } => {
  const kept = lines.filter((line) => !forOutside(line));
  if (lines.length && !kept.length) throw { code: 'ONLY_OUTSIDE_WORK', params: { document: original.order_number } };
  return { kept, answer: kept.length < lines.length ? { outcome: 'without_outside_work', left_out: String(lines.length - kept.length) } : {} };
};

/**
 * Rule 279, for the hooks of a work order and its operations and for *Load Bill of Materials*: before an operation is deleted, or with none named all those of an order. Then only
 * lines of cancelled purchase orders name them, and it empties these links: the platform would do that as the one who deletes, and Production may not write purchase orders.
 */
export const refuseNamedOperations = async (ctx: Ctx, order: Pick<AppRecord<'erp_work_order'>, 'id' | 'order_number'>, operation?: Row): Promise<void> => {
  const operations = operation ? [operation as Operation] : await operationsOf(ctx, order.id);
  if (!operations.length) return;
  const naming = { work_order_operation: { $in: operations.map(({ id }) => id) } };
  const lines = await ctx.api.object('erp_purchase_order_line').find({ where: naming, fields: ['id', 'purchase_order'], limit: 5000 });
  const orders = [...(await byId(ctx, 'erp_purchase_order', lines.map(({ purchase_order }) => purchase_order), ['order_number', 'status'])).values()].filter(({ status }) => status !== 'cancelled');
  const refusal = (reason: string | undefined, params: Record<string, string>) => ({ code: 'OUTSIDE_WORK_IS_NAMED', ...(reason ? { reason } : {}), params: { document: order.order_number, ...params } });
  if (orders.length)
    throw refusal(operation ? undefined : 'order', { ...(operation ? { operation: titleOf(operations[0]) } : {}), purchase_orders: named(orders.map(({ order_number }) => order_number)) });
  const issues = await ctx.api.object('erp_material_issue').find({ where: naming, limit: 1000 });
  if (issues.length)
    throw refusal('issues', { operation: titleOf(operations.find(({ id }) => id === issues[0].work_order_operation)!), issues: named(issues.map(({ issue_number }) => issue_number)) });
  for (const { id } of lines.sort((a, b) => compare(a.id, b.id))) await ctx.api.object('erp_purchase_order_line').update({ id, work_order_operation: null });
};

/**
 * Rule 278, for Finish and Cancel of a work order: the numbers of purchase orders that have something open for it, sorted. They are named and not changed. ⛔ Not only for operations
 * that name a service: one that is done in the house by now has something on order again when its closed purchase order is reopened.
 */
export const openOutsideOrders = async (ctx: Ctx, work_order: string): Promise<string[]> => {
  const operations = await ctx.api.object('erp_work_order_operation').find({ where: { work_order, on_order_quantity: { $gt: 0 } }, fields: ['id'], limit: 500 });
  if (!operations.length) return [];
  const lines = await ctx.api.object('erp_purchase_order_line').find({
    where: { work_order_operation: { $in: operations.map(({ id }) => id) }, open_quantity: { $gt: 0 } }, fields: ['id', 'purchase_order'], limit: 5000,
  });
  return [...(await byId(ctx, 'erp_purchase_order', lines.map(({ purchase_order }) => purchase_order), ['order_number'])).values()].map(({ order_number }) => order_number!).sort();
};

/** A live work order: one that is released, or that was released and is a draft again (*Words used here* of docs/stages/04/design.md). */
const LIVE = [{ status: 'released' }, { status: 'draft', first_released_at: { $ne: null } }];
/**
 * Rule 279, for the hooks in src/hooks/outside-work.hook.ts, before a supplier, a work center or a service is made inactive. An order that was never released is left alone: Release
 * says what does not fit. The refusal names five orders at most.
 */
const refuseUsedOutside = async (ctx: Ctx, field: 'supplier' | 'work_center' | 'service', id: string, name: string): Promise<void> => {
  const names = field === 'service' ? { service: id } : { [field]: id, service: { $ne: null } };
  const naming = { ...names, $or: LIVE.map((state) => ({ work_order: state })) } as AppWhere<'erp_work_order_operation'>;
  const operations = await allOf(ctx, 'erp_work_order_operation', naming, ['work_order'] satisfies AppFieldName<'erp_work_order_operation'>[]);
  const works = await byId(ctx, 'erp_work_order', operations.map(({ work_order }) => work_order), ['order_number']);
  const orders = [...works.values()].map(({ order_number }) => order_number!).sort(compare);
  if (orders.length) throw { code: 'USED_BY_OUTSIDE_WORK', params: { name, orders: orders.slice(0, 5).join(', ') + (orders.length > 5 ? ', …' : '') } };
};
export const supplierInactive = (ctx: HookContext<'erp_supplier', 'beforeUpdate'>) => refuseUsedOutside(ctx, 'supplier', ctx.previous.id, ctx.previous.name);
export const workCenterInactive = (ctx: HookContext<'erp_work_center', 'beforeUpdate'>) => refuseUsedOutside(ctx, 'work_center', ctx.previous.id, ctx.previous.code);
export const serviceInactive = (ctx: HookContext<'erp_item', 'beforeUpdate'>) => refuseUsedOutside(ctx, 'service', ctx.previous.id, ctx.previous.code);
