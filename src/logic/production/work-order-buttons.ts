import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { takeOrders } from '../goods/orders.js';
import { takeInspectionPlan } from '../locks.js';
import { outsideFindings, suppliersNamed } from '../outside/operations.js';
import { openOutsideOrders, refuseNamedOperations } from '../outside/ordering.js';
import { sentChanges, sentFindings } from '../outside/sending.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { piecesNotPassedOn } from '../quality/workshop/pieces-not-passed-on.js';
import { inactivePlansOf } from '../quality/workshop/plan-of-operation.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { byId } from '../records.js';
import { refuseAll } from '../refusals.js';
import { createMissingBalances } from '../stock/posting.js';
import { dayOfWork, daysAhead, placesOf, plusDays, waitsFor, waitsForDay } from '../stock/reserving.js';
import { emptyNaming, forAnotherItem, holdNaming, ringOf, untilHeld } from './made-for.js';
import { reserveFor, reservesWhenReleased } from './materials-reserved.js';
import { dueOf, numbersOf, passedOn, plannedOf, processedAt, reportedOf, scrappedFrom, usedAt, writeNumbers, type OrderChanges } from './order-numbers.js';
import { deleteLines, fillOrders, linesOfBill } from './orders-as-saved.js';
import { shareReserved, thereFor } from './what-is-there.js';
import { deleteStarted, everythingOf, listOf, materialsOf, operationsOf, pressedOn, refuseFindings, refuseState, takeOwn, titleOf, type Material, type Operation, type WorkOrder } from './work-orders.js';

/** The buttons of a work order: rules 104 to 108 and 124 of docs/stages/04/design.md. The order is taken first, with `takeOwn`. */

type Reserving = WorkOrder & { reserve_stock?: string | null };
type FirstOperation = { work_order: string; operation_number: number; name: string; reported: boolean };
interface Dates {
  start_on?: string | null;
  due_on?: string | null;
  note?: string | null;
}

const materialIds = async (ctx: Ctx, id: string) => (await ctx.api.object('erp_work_order_material').find({ where: { work_order: id }, fields: ['id'], limit: 1000 })).map((material) => material.id);

/**
 * *Load Bill*, rule 104. The bill gives the order its materials and operations anew, and what it makes and *may make more by*. What names the old materials is taken before the
 * order, and loses the link (rule 107).
 */
export const loadBill = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx);
  return untilHeld(ctx, async (again) => {
    const held = await holdNaming(ctx, await materialIds(ctx, id), id);
    const order = await takeOwn(ctx, id, [['draft', 'draft']]);
    const document = order.order_number;
    if (order.first_released_at) throw { code: 'BILL_NOT_LOADED', params: { document } };
    if (!order.bill) throw { code: 'BILL_NOT_LOADED', reason: 'no_bill', params: { document } };
    const { makes: bill_makes, may_exceed_percent } = (await ctx.api.object('erp_bill_of_materials').findOne({ where: { id: order.bill } }))!;
    await refuseNamedOperations(ctx, order as Pick<AppRecord<'erp_work_order'>, 'id' | 'order_number'>);
    if (!(await emptyNaming(ctx, await materialIds(ctx, id), held))) again(document);
    await deleteLines(ctx, id);
    await ctx.api.object('erp_work_order').update({ id, bill_makes, may_exceed_percent });
    await fillOrders(ctx, [{ order: { ...order, bill_makes }, ...(await linesOfBill(ctx, order.bill)) }]);
  });
};

/**
 * *Release*, rules 106 and 107. Everything is checked by what is read after the status has changed, so a change that was saved before that is seen here, and a later one is
 * refused by the hooks. All that is wrong is named, not the first.
 *
 * Rule 124: it reserves what is free of the materials, unless the order reserves by hand, when all reservations are cut to what is still needed. Which materials are
 * short then: src/logic/production/what-is-there.ts. Rule 266 of docs/stages/05/design.md: while the order waits for its day it reserves nothing more.
 */
export const releaseWorkOrder = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx);
  const operationName = await ctx.text('operation');
  /** Checks everything, and answers what Release changes on the order, its materials and its operations. `first` gives an order without operations its one, and `planBy` answers an inspection plan by its id. */
  const planOf = async (order: Reserving, first: (operation: FirstOperation) => Promise<unknown>, planBy: (plan: string) => ReturnType<typeof takeInspectionPlan>) => {
    const now = await everythingOf(ctx, order);
    const { items, decimals, materials } = now;
    const document = order.order_number;
    const today = dayText(order.today);
    const product = items.get(order.product)!;
    const findings: { reason: string; params: Record<string, string> }[] = [];
    const find = (reason: string, params: Record<string, string>) => findings.push({ reason, params: { document, ...params } });

    if (!now.operations.length) now.operations.push((await first({ work_order: id, operation_number: 10, name: operationName, reported: true })) as Operation);
    // The last by its number is always reported, and so is one whose pieces are inspected.
    const { operations } = now;
    const last = operations[operations.length - 1];
    const marked = operations.filter((operation) => !operation.reported && (operation.plan || operation === last));
    for (const operation of marked) operation.reported = true;
    const reported = reportedOf(operations);

    const quantity = whole(order.quantity);
    if (!(quantity > 0)) find('quantity_zero', { item: product.code });
    else if (quantity % 10 ** (5 - decimals.get(order.product)!) !== 0)
      find('quantity_decimals', { item: product.code, quantity: String(fromWhole(quantity)), decimals: String(product.decimals) });
    if (product.kind === 'service') find('product_service', { item: product.code });
    if (!order.first_released_at && product.active === false) find('product_inactive', { item: product.code });
    if (order.base_unit !== product.base_unit) find('product_unit', { item: product.code });
    const warehouses = await byId(ctx, 'erp_warehouse', [order.product_warehouse, order.material_warehouse, ...materials.map(({ warehouse }) => warehouse)], ['code', 'active']);
    if (!order.product_warehouse) find('product_warehouse_missing', {});
    else if (warehouses.get(order.product_warehouse)!.active === false) find('warehouse_inactive', { warehouse: warehouses.get(order.product_warehouse)!.code });

    if (materials.length > 200) find('too_many_materials', { materials: String(await ctx.api.object('erp_work_order_material').count({ where: { work_order: id } })) });
    if (operations.length > 50) find('too_many_operations', { operations: String(await ctx.api.object('erp_work_order_operation').count({ where: { work_order: id } })) });
    const numbers = operations.map(({ operation_number }) => Number(operation_number));
    for (const number of new Set(numbers.filter((number, i) => numbers.indexOf(number) !== i))) find('same_number', { number: String(number) });

    // A material can have been saved before the order had a warehouse for materials.
    const warehouseOf = (material: Material) => material.warehouse || order.material_warehouse;
    for (const material of materials) {
      const item = items.get(material.item)!;
      const params = { line: String(material.line_number), material: item.code };
      const place = warehouseOf(material);
      if (material.base_unit !== item.base_unit) find('material_unit', params);
      if (!place) find('material_warehouse_missing', params);
      if (!material.released) {
        const warehouse = warehouses.get(place);
        if (item.kind === 'service') find('material_service', params);
        if (item.active === false) find('material_inactive', params);
        if (warehouse && warehouse.active === false) find('material_warehouse_inactive', { ...params, warehouse: warehouse.code });
      }
      if (material.operation && !reported.some((operation) => operation.id === material.operation)) {
        const operation = (await byId(ctx, 'erp_work_order_operation', [material.operation])).get(material.operation)!;
        find('operation_not_reported', { ...params, operation: titleOf(operation as Operation) });
      }
      if (material.how_taken === 'when_reported') {
        if (item.batch_tracked) find('batches', params);
        if (material.item === order.product) find('product_by_hand', params);
      }
    }

    const centers = await byId(ctx, 'erp_work_center', operations.filter(({ released }) => !released).map(({ work_center }) => work_center), ['code', 'active']);
    for (const operation of operations) {
      const center = !operation.released && centers.get(operation.work_center!);
      if (center && center.active === false) find('work_center_inactive', { operation: titleOf(operation), work_center: center.code });
    }
    // What was sent follows the reports from before a supplier had the work, too.
    const sent = order.first_released_at ? await sentChanges(ctx, now) : [];
    for (const { reason, params } of [...(await outsideFindings(ctx, operations, product)), ...sentFindings(operations, product)]) find(reason, params);
    for (const { operation, plan } of await inactivePlansOf(operations, planBy)) find('plan_inactive', { operation: titleOf(operation), plan });

    // 107 and 115: an order that was released before.
    if (order.first_released_at) {
      const silent = operations.filter((operation) => !operation.reported);
      for (const operation of silent)
        if (await ctx.api.object('erp_production_report').findOne({ where: { operation: operation.id }, fields: ['id'] })) find('operation_reported_on', { operation: titleOf(operation) });
      const inWords = (count: number) => inDecimals(count, decimals.get(order.product)!);
      const changed = order.changed_since_release || quantity !== whole(order.to_make_quantity);
      const step = 10 ** (5 - decimals.get(order.product)!);
      const wanted = Math.floor(Number((BigInt(quantity) * BigInt(whole(100) + whole(order.may_exceed_percent || 0))) / BigInt(whole(100))) / step) * step;
      for (const [i, operation] of reported.entries()) {
        const before = reported[i - 1];
        if (before && processedAt(operation) > passedOn(before))
          find('more_than_given', { operation: titleOf(operation), before: titleOf(before), processed: inWords(processedAt(operation)), given: inWords(passedOn(before)) });
        const most = wanted + scrappedFrom(operation, reported, true);
        if (changed && whole(operation.good_quantity) > most) find('more_than_wanted', { operation: titleOf(operation), good: inWords(whole(operation.good_quantity)), most: inWords(most) });
      }
    }
    if (order.start_on && order.due_on && dayText(order.due_on) < dayText(order.start_on)) find('due_before_start', {});
    // 126: the line that it names can have been given another item since.
    const other = await forAnotherItem(ctx, order);
    if (other) find('made_for_another_item', { item: product.code, order: other.order_number, line: other.line, other_item: other.item });
    // Two links that were saved in the same instant can close a ring.
    const ring = await ringOf(ctx, order);
    if (ring) find(ring.length > 1 ? 'ring' : 'own_material', { orders: ring.join(', ') });

    refuseFindings('WORK_ORDER_NOT_READY', document, findings);

    // The day of what was posted last stays when the order is released again.
    let posted = false;
    if (order.first_released_at)
      for (const object of ['erp_material_issue', 'erp_production_report']) posted ||= Boolean(await rowsOf(ctx, object).findOne({ where: { work_order: id, status: { $ne: 'draft' } }, fields: ['id'] }));
    const released = {
      order: {
        to_make_quantity: order.quantity, revision: (order.revision || 0) + 1, first_released_at: order.first_released_at || new Date().toISOString(),
        changed_since_release: false, reopened_by: null, reopened_at: null, ...(posted ? {} : { last_posted_on: today }),
      },
      // Only what changes: each material takes a call.
      materials: materials.flatMap((material) => {
        const planned_quantity = plannedOf(material, order, decimals.get(material.item)!);
        const next = { planned_quantity, required_quantity: planned_quantity, released: true, warehouse: warehouseOf(material) };
        const changes = Object.entries(next).filter(([field, value]) => (typeof value === 'number' ? Number(material[field] ?? NaN) : material[field]) !== value);
        Object.assign(material, next);
        return changes.length ? [{ id: material.id, ...Object.fromEntries(changes) }] : [];
      }),
      operations: operations.filter((operation) => !operation.released || marked.includes(operation)).map((operation) => ({ id: operation.id, reported: operation.reported, released: true })),
    };
    Object.assign(released.order, { reserve_stock: reservesWhenReleased(order) ? 'when_released' : 'by_hand' });
    Object.assign(order, released.order, { status: 'released' });
    const follows = numbersOf(now);
    const given = follows.materials.flatMap(({ id: changed, ...change }) => {
      const material = materials.find((one) => one.id === changed)!;
      const held = whole(material.reserved_quantity || 0);
      Object.assign(material, change);
      return change.reserved_quantity === undefined ? [] : [{ item: material.item, warehouse: material.warehouse, quantity: held - whole(change.reserved_quantity) }];
    });
    return { today, items, warehouses, materials, changes: [released, { operations: await suppliersNamed(ctx, operations) }, { operations: sent }, follows], given };
  };
  if (ctx.record.status === 'draft' && reservesWhenReleased(ctx.record as Reserving)) {
    // An order that is refused gets no rows for its stock, or its materials could not be deleted any more.
    const planSeen = (plan: string) => ctx.api.object('erp_inspection_plan').findOne({ where: { id: plan } });
    // ⛔ Whatever goes wrong here is left to the same look below: nothing is held yet, so the order, or a part of it, can be deleted between any two reads.
    const look = async () => planOf((await ctx.api.object('erp_work_order').findOne({ where: { id } })) as Reserving, async (operation) => ({ ...operation, id: 'first', good_quantity: 0, scrapped_quantity: 0 }), planSeen);
    const draft = await look().catch(() => null);
    if (draft) await createMissingBalances(ctx, [], placesOf(draft.materials));
  }
  return ctx.api.transaction(async () => {
    const order = await takeOwn(ctx, id, [['draft', 'released']]);
    const { today, items, warehouses, materials, changes, given } = await planOf(order, (operation) => ctx.api.object('erp_work_order_operation').insert(operation), (plan) => takeInspectionPlan(ctx, plan));
    const ahead = await daysAhead(ctx);
    const day = dayOfWork(order, items.get(order.product)!.days_to_get_it);
    const reserves = reservesWhenReleased(order);
    const waits = reserves && waitsForDay(day, today, ahead);
    const reserved = reserves && !waits ? await reserveFor(ctx, materials, today, given) : [];
    await writeNumbers(ctx, id, ...changes, { order: { reserve_days_ahead: ahead }, materials: reserved });
    if (!materials.length) return { outcome: 'no_materials' };

    // What is still needed beyond what is reserved for it and what is free, and how much of that is in the stock but reserved for others.
    const needs = materials.map((material) => ({ ...material, needed: whole(material.still_needed_quantity), own: whole(material.reserved_quantity || 0) }));
    const shorts = (await shareReserved(ctx, await thereFor(ctx, needs, today), today)).filter(({ short }) => short);
    const later = waits && materials.some(waitsFor);
    if (!shorts.length && !later) return {};
    const inWords = (count: (one: (typeof shorts)[number]) => number) => shorts.filter((one) => count(one)).map((one) => items.get(one.item)!.code + ' ' + fromWhole(count(one)) + ' (' + warehouses.get(one.warehouse)!.code + ')');
    const [missing, others] = [inWords((one) => one.short - one.reserved), inWords((one) => one.reserved)];
    return {
      outcome: [...(missing.length ? ['short'] : []), ...(others.length ? ['reserved'] : []), ...(later ? ['later'] : [])].join('_'),
      short: shorts.map((one) => ({ line: Number(one.line_number), item: items.get(one.item)!.code, warehouse: warehouses.get(one.warehouse)!.code, quantity: fromWhole(one.short) })),
      ...(missing.length ? { missing: listOf(missing) } : {}), ...(others.length ? { reserved: listOf(others) } : {}),
      ...(later ? { from: plusDays(day!, -ahead!) } : {}),
    };
  }, { require: true });
};

/** *Reserve Materials*. Rule 124, which has rule 41 for materials, whatever the day of the order (rule 266 of docs/stages/05/design.md). The order is held, so that a Reopen or a posting under way is over or waits. */
export const reserveMaterials = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx, 'erp_reserve_materials');
  if (ctx.record.status === 'released') await createMissingBalances(ctx, [], placesOf(await materialsOf(ctx, id)));
  return ctx.api.transaction(async () => {
    const order = await takeOwn(ctx, id, [['released', 'released']], 'reserve');
    if (order.reserve_stock !== 'when_released') await ctx.api.object('erp_work_order').update({ id, reserve_stock: 'when_released', reserve_days_ahead: await daysAhead(ctx) });
    await writeNumbers(ctx, id, { materials: await reserveFor(ctx, await materialsOf(ctx, id), dayText(order.today)) });
  }, { require: true });
};

/**
 * *Release Reserved Materials*, rule 124: the materials give back what they hold, and the order reserves by hand from then on, or the job of rule 43 would take it again. It needs no lock on the
 * stock: whoever reads in between still counts it as reserved.
 */
const free = async (ctx: Ctx, materials: Iterable<{ id: string; reserved_quantity?: number | null }>, orders: Iterable<Row>) => {
  for (const { id, first_released_at, order_number, reserve_stock } of orders) {
    if (!first_released_at) refuseState({ order_number, status: 'draft' }, 'free');
    if (reserve_stock !== 'by_hand') await ctx.api.object('erp_work_order').update({ id, reserve_stock: 'by_hand' });
  }
  for (const { id, reserved_quantity } of materials) if (whole(reserved_quantity || 0)) await ctx.api.object('erp_work_order_material').update({ id, reserved_quantity: 0 });
};

/** *Free Materials* on the order. */
export const freeMaterials = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx, 'erp_reserve_materials');
  return ctx.api.transaction(async () => {
    const order = await takeOwn(ctx, id, [['released', 'released'], ['draft', 'draft']]);
    await free(ctx, await materialsOf(ctx, id), [order]);
  }, { require: true });
};

/** *Free Materials* on ticked materials. */
export const freeMaterialLines = async (input: Ticked, ctx: ActionContext<'erp_work_order_material', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_reserve_materials');
  return ctx.api.transaction(async () => {
    const named = await byId(ctx, 'erp_work_order_material', ticked);
    const orders = await takeOrders(ctx, [{ object: 'erp_work_order', ids: [...named.values()].map(({ work_order }) => work_order), states: ['released', 'draft'] }]);
    for (const order of orders.values()) if (!order.ready) refuseState(order as Row as WorkOrder);
    // As they are now that nobody else changes them. One that was deleted meanwhile has nothing reserved.
    await free(ctx, (await byId(ctx, 'erp_work_order_material', ticked)).values(), orders.values());
  }, { require: true });
};
/** The day on the materials and operations as well: a report is narrowed to a period only by a date of its own rows. */
const finishedOn = ({ materials, operations }: { materials: Material[]; operations: Operation[] }, finished_on: string | null): OrderChanges => {
  const at = ({ id }: { id: string }) => ({ id, finished_on });
  return { materials: materials.map(at), operations: operations.map(at), order: { finished_on } };
};

/** *Reopen*, rule 107. The order stays a live one: what is open, needed and owed is worked out as it was, and nothing is ready at an operation. */
export const reopenWorkOrder = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx);
  return ctx.api.transaction(async () => {
    const order = await takeOwn(ctx, id, [['released', 'draft'], ['finished', 'draft']]);
    const now = await everythingOf(ctx, order);
    const reopened = { reopened_by: ctx.user!.id, reopened_at: new Date().toISOString() };
    await writeNumbers(ctx, id, numbersOf(now), order.finished_on ? finishedOn(now, null) : {}, { order: reopened });
  }, { require: true });
};

/**
 * *Finish*, rule 108. What the last reports left behind is looked at as if the order were still released: finished, nothing is owed, ready or needed any more.
 */
export const finishWorkOrder = async (input: { finish_anyway?: boolean }, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx);
  const answer = await ctx.api.transaction(async () => {
    const order = await takeOwn(ctx, id, [['released', 'finished'], ['draft', 'finished']], 'finish');
    const document = order.order_number;
    if (!order.first_released_at) throw { code: 'WORK_ORDER_IS_DRAFT', reason: 'finish', params: { document } };
    const now = await everythingOf(ctx, order);
    const { items, decimals, materials } = now;
    const reported = reportedOf(now.operations);
    const findings: { reason: string; params: Record<string, string> }[] = [];
    const beyond: string[] = [];
    const made = reported.length ? passedOn(reported[reported.length - 1]) : 0;
    // Rule 211 of docs/stages/06-quality/design.md. *Finish anyway* does not pass over it.
    const pieces = await piecesNotPassedOn(ctx, reported, (count) => inDecimals(count, decimals.get(order.product)!));
    if (pieces.length) refuseAll('PIECES_NOT_PASSED_ON', pieces, { document }, null);
    for (const material of materials) {
      const item = items.get(material.item)!.code;
      // Below zero it is owed, above zero it was taken beyond what the pieces need.
      const over = whole(material.taken_quantity) - dueOf(material, order, reported, decimals.get(material.item)!);
      if (over > 0) beyond.push(item + ' ' + fromWhole(over));
      if (over < 0) findings.push({ reason: 'owed', params: { document, item, quantity: String(fromWhole(-over)), operation: titleOf(usedAt(material, reported)!) } });
      const used = whole(material.issued_quantity) + whole(material.taken_quantity) - whole(material.returned_quantity);
      if (made > 0 && material.how_taken === 'by_hand' && whole(material.required_quantity) > 0 && used === 0)
        findings.push({ reason: 'not_issued', params: { document, item, made: fromWhole(made) + ' ' + items.get(order.product)!.code } });
    }
    if (!input.finish_anyway) refuseFindings('WORK_ORDER_NOT_FINISHED', document, findings);
    const waiting = reported.flatMap((operation, i) => {
      const pieces = i === 0 ? 0 : passedOn(reported[i - 1]) - processedAt(operation);
      return pieces > 0 ? [titleOf(operation) + ': ' + fromWhole(pieces)] : [];
    });
    await writeNumbers(ctx, id, numbersOf(now), finishedOn(now, dayText(order.today)), { order: { reopened_by: null, reopened_at: null } });
    return { waiting, beyond };
  }, { require: true });
  await deleteStarted(ctx, id);
  const drafts: string[] = [];
  for (const [object, number] of [['erp_material_issue', 'issue_number'], ['erp_production_report', 'report_number']])
    drafts.push(...(await rowsOf(ctx, object).find({ where: { work_order: id, status: 'draft' }, fields: [number], orderBy: [{ field: number, order: 'asc' }], limit: 11 })).map((draft) => draft[number]));
  const purchase_orders = await openOutsideOrders(ctx, id);
  const named = Object.entries({ ...answer, drafts, purchase_orders }).filter(([, names]) => names.length);
  return named.length ? { outcome: named.map(([what]) => what).join('_'), ...Object.fromEntries(named.map(([what, names]) => [what, listOf(names)])) } : {};
};

/** *Cancel*, rule 108: only while nothing is posted for the order that has not been reversed. */
export const cancelWorkOrder = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx);
  await ctx.api.transaction(async () => {
    const order = await takeOwn(ctx, id, [['draft', 'cancelled'], ['released', 'cancelled']]);
    const posted: string[] = [];
    for (const [object, number] of [['erp_material_issue', 'issue_number'], ['erp_production_report', 'report_number']])
      posted.push(...(await rowsOf(ctx, object).find({ where: { work_order: id, status: 'posted' }, fields: [number], orderBy: [{ field: number, order: 'asc' }], limit: 11 })).map((document) => document[number]));
    if (posted.length) throw { code: 'WORK_ORDER_HAS_POSTINGS', params: { document: order.order_number, documents: listOf(posted) } };
    await writeNumbers(ctx, id, numbersOf(await everythingOf(ctx, order)), { order: { reopened_by: null, reopened_at: null } });
  }, { require: true });
  await deleteStarted(ctx, id);
  const purchase_orders = await openOutsideOrders(ctx, id);
  return purchase_orders.length ? { outcome: 'purchase_orders', purchase_orders: listOf(purchase_orders) } : {};
};

/** *Copy*, from any order: what it is made of, for the same quantity. No dates, nothing reported, and nothing about what it was made for. */
export const copyWorkOrder = async (_input: unknown, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx);
  return ctx.api.transaction(async () => {
    const original = await ctx.api.object('erp_work_order').findOne({ where: { id } });
    if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
    const { product, bill, bill_makes, quantity, may_exceed_percent, material_warehouse, product_warehouse } = original;
    const copy = await ctx.api.object('erp_work_order').insert({ product, bill, bill_makes, quantity, may_exceed_percent, material_warehouse, product_warehouse });
    const materials = (await materialsOf(ctx, id)).filter(({ base_quantity }) => whole(base_quantity) > 0);
    await fillOrders(ctx, [{ order: (await ctx.api.object('erp_work_order').findOne({ where: { id: copy.id } }))!, operations: await operationsOf(ctx, id), materials }]);
    return { id: copy.id, order_number: copy.order_number };
  }, { require: true });
};

/** *Change Dates*, rule 107. What is not sent along stays as it is, and what is sent empty is emptied. */
export const changeWorkOrderDates = async (input: Dates, ctx: ActionContext<'erp_work_order', unknown>) => {
  const id = pressedOn(ctx);
  return ctx.api.transaction(async () => {
    const order = await takeOwn(ctx, id, [['released', 'released']], 'dates');
    const changes: AppRecordWrite<'erp_work_order'> = {};
    for (const field of ['start_on', 'due_on'] as const) if (input[field] !== undefined) changes[field] = input[field] ? dayText(input[field]) : null;
    if (input.note !== undefined) changes.note = input.note || null;
    const { start_on, due_on } = { ...order, ...changes };
    if (start_on && due_on && dayText(due_on) < dayText(start_on)) throw { code: 'DUE_BEFORE_START', params: { due_on: dayText(due_on), start_on: dayText(start_on) } };
    if (Object.keys(changes).length) await ctx.api.object('erp_work_order').update({ id, ...changes });
    if ('due_on' in changes) await ctx.api.object('erp_work_order_operation').update({ due_on: changes.due_on }, { multi: true, where: { work_order: id } });
  }, { require: true });
};
