import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { OUTSIDE_FINDINGS } from '../outside/operations.js';
import { NAMED_OPERATION_REFUSALS, NAMED_OPERATIONS, OPEN_OUTSIDE_ORDERS } from '../outside/ordering.js';
import { SENT_FINDINGS } from '../outside/sending.js';
import { ORDERS } from '../posting/orders.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { RESERVING } from '../posting/reserving.js';
import { NAMING_MATERIALS, RING, STARTING_OVER } from '../production/made-for.js';
import { MATERIALS_RESERVED } from '../production/materials-reserved.js';
import { ORDER_NUMBERS } from '../production/order-numbers.js';
import { DELETE_LINES, FILL_ORDER } from '../production/orders-as-saved.js';
import { WHAT_IS_THERE } from '../production/what-is-there.js';
import { WORK_ORDER_BUTTON_REFUSALS, WORK_ORDER_BUTTONS, WORK_ORDERS } from '../production/work-orders.js';
import { QUALITY_LOCKS } from '../quality/locks.js';
import { PIECES_NOT_PASSED_ON } from '../quality/workshop/pieces-not-passed-on.js';
import { INACTIVE_PLANS } from '../quality/workshop/plan-of-operation.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/** The body of a button, behind the texts it uses, and what they and the button may refuse with. */
const button = (source: string, ...codes: RefusalCode[]) => ({
  refusals: refusals(...new Set([...POSTING_REFUSALS, ...WORK_ORDER_BUTTON_REFUSALS, ...codes])),
  body: postingBody(ORDERS + WORK_ORDERS + ORDER_NUMBERS + WORK_ORDER_BUTTONS + source),
});

/** Rules 104 to 108. A live order is one that is released, or that was released and is a draft again. */
const onOrder = { objectName: 'erp_work_order', type: 'script' as const, locations: ['record' as const], requiredPermissions: ['erp_keep_work_orders'], refreshAfter: true };

/**
 * Rule 104. The bill gives the order its materials and operations anew, and what it makes and *may make more by*. What names the old materials is taken before the
 * order, and loses the link (rule 107).
 */
const LOAD_BILL = `
const id = pressedOn();
const materialIds = async () => (await ctx.api.object('erp_work_order_material').find({ where: { work_order: id }, fields: ['id'], limit: 1000 })).map((material) => material.id);
return untilHeld(async (again) => {
  await holdNaming(await materialIds(), id);
  const order = await takeOwn(id, [['draft', 'draft']]);
  const document = order.order_number;
  if (order.first_released_at) throw { code: 'BILL_NOT_LOADED', params: { document } };
  if (!order.bill) throw { code: 'BILL_NOT_LOADED', reason: 'no_bill', params: { document } };
  const { makes: bill_makes, may_exceed_percent } = await ctx.api.object('erp_bill_of_materials').findOne({ where: { id: order.bill } });
  await refuseNamedOperations(order);
  if (!(await emptyNaming(await materialIds()))) again(document);
  await deleteLines(id);
  await Order.update({ id, bill_makes, may_exceed_percent });
  await fillOrders([{ order: { ...order, bill_makes }, ...(await linesOfBill(order.bill)) }]);
});
`;

export const LoadBill = defineAction({
  ...onOrder,
  name: 'erp_load_bill',
  // Not *Load Bill*: a bill alone is what a supplier sends.
  label: 'Load Bill of Materials',
  icon: 'list-restart',
  order: 5,
  visible: P`record.status == 'draft' && record.first_released_at == null && record.bill != null`,
  confirmText: 'Replace the materials and operations of {{ record.order_number }} by those of its bill of materials?',
  successMessage: 'The materials and operations are those of the bill of materials.',
  ...button(DELETE_LINES + FILL_ORDER + NAMED_OPERATIONS + NAMING_MATERIALS + STARTING_OVER + LOAD_BILL, 'BILL_NOT_LOADED', ...NAMED_OPERATION_REFUSALS),
});

/**
 * Rules 106 and 107. Everything is checked by what is read after the status has changed, so a change that was saved before that is seen here, and a later one is
 * refused by the hooks. All that is wrong is named, not the first.
 *
 * Rule 124: it reserves what is free of the materials, unless the order reserves by hand, when all reservations are cut to what is still needed. Which materials are
 * short then: src/production/what-is-there.ts. Rule 266 of docs/stages/05/design.md: while the order waits for its day it reserves nothing more.
 */
const RELEASE = `
const id = pressedOn();
const operationName = await ctx.text('operation'); // in the company's language, for an order without operations
/**
 * Checks everything, and answers what Release changes on the order, its materials and its operations. \`first\` gives an order without operations its one, and \`planBy\` answers an
 * inspection plan by its id.
 */
const planOf = async (order, first, planBy) => {
  const now = await everythingOf(order);
  const { items, decimals, materials } = now;
  const document = order.order_number;
  const today = dayOnly(order.today);
  const product = items.get(order.product);
  const findings = [];
  const find = (reason, params) => findings.push({ reason, params: { document, ...params } });

  if (!now.operations.length) now.operations.push(await first({ work_order: id, operation_number: 10, name: operationName, reported: true }));
  // The last by its number is always reported, and so is one whose pieces are inspected.
  const { operations } = now;
  const last = operations[operations.length - 1];
  const marked = operations.filter((operation) => !operation.reported && (operation.plan || operation === last));
  for (const operation of marked) operation.reported = true;
  const reported = reportedOf(operations);

  const quantity = whole(order.quantity);
  if (!(quantity > 0)) find('quantity_zero', { item: product.code });
  else if (quantity % 10 ** (5 - decimals.get(order.product)) !== 0)
    find('quantity_decimals', { item: product.code, quantity: String(fromWhole(quantity)), decimals: String(product.decimals) });
  if (product.kind === 'service') find('product_service', { item: product.code });
  if (!order.first_released_at && product.active === false) find('product_inactive', { item: product.code });
  if (order.base_unit !== product.base_unit) find('product_unit', { item: product.code });
  const warehouses = await byId('erp_warehouse', [order.product_warehouse, order.material_warehouse, ...materials.map(({ warehouse }) => warehouse)], ['code', 'active']);
  if (!order.product_warehouse) find('product_warehouse_missing', {});
  else if (warehouses.get(order.product_warehouse).active === false) find('warehouse_inactive', { warehouse: warehouses.get(order.product_warehouse).code });

  if (materials.length > 200) find('too_many_materials', { materials: String(await ctx.api.object('erp_work_order_material').count({ where: { work_order: id } })) });
  if (operations.length > 50) find('too_many_operations', { operations: String(await ctx.api.object('erp_work_order_operation').count({ where: { work_order: id } })) });
  const numbers = operations.map(({ operation_number }) => Number(operation_number));
  for (const number of new Set(numbers.filter((number, i) => numbers.indexOf(number) !== i))) find('same_number', { number: String(number) });

  // A material can have been saved before the order had a warehouse for materials.
  const warehouseOf = (material) => material.warehouse || order.material_warehouse;
  for (const material of materials) {
    const item = items.get(material.item);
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
      const operation = (await byId('erp_work_order_operation', [material.operation])).get(material.operation);
      find('operation_not_reported', { ...params, operation: titleOf(operation) });
    }
    if (material.how_taken === 'when_reported') {
      if (item.batch_tracked) find('batches', params);
      if (material.item === order.product) find('product_by_hand', params);
    }
  }

  const centers = await byId('erp_work_center', operations.filter(({ released }) => !released).map(({ work_center }) => work_center), ['code', 'active']);
  for (const operation of operations) {
    const center = !operation.released && centers.get(operation.work_center);
    if (center && center.active === false) find('work_center_inactive', { operation: titleOf(operation), work_center: center.code });
  }
  for (const { reason, params } of [...(await outsideFindings(operations, product)), ...sentFindings(operations, product)]) find(reason, params);

  for (const { operation, plan } of await inactivePlansOf(operations, planBy)) find('plan_inactive', { operation: titleOf(operation), plan });

  // 107 and 115: an order that was released before.
  if (order.first_released_at) {
    const silent = operations.filter((operation) => !operation.reported);
    for (const operation of silent)
      if (await ctx.api.object('erp_production_report').findOne({ where: { operation: operation.id }, fields: ['id'] })) find('operation_reported_on', { operation: titleOf(operation) });
    const inWords = (count) => inDecimals(count, decimals.get(order.product));
    const changed = order.changed_since_release || quantity !== whole(order.to_make_quantity);
    const step = 10 ** (5 - decimals.get(order.product));
    const wanted = Math.floor(Number((BigInt(quantity) * BigInt(whole(100) + whole(order.may_exceed_percent || 0))) / BigInt(whole(100))) / step) * step;
    for (const [i, operation] of reported.entries()) {
      const before = reported[i - 1];
      if (before && processedAt(operation) > passedOn(before))
        find('more_than_given', { operation: titleOf(operation), before: titleOf(before), processed: inWords(processedAt(operation)), given: inWords(passedOn(before)) });
      const most = wanted + scrappedFrom(operation, reported, true);
      if (changed && whole(operation.good_quantity) > most) find('more_than_wanted', { operation: titleOf(operation), good: inWords(whole(operation.good_quantity)), most: inWords(most) });
    }
  }
  if (order.start_on && order.due_on && dayOnly(order.due_on) < dayOnly(order.start_on)) find('due_before_start', {});
  // 126: the line that it names can have been given another item since.
  const other = await forAnotherItem(order);
  if (other) find('made_for_another_item', { item: product.code, order: other.order_number, line: other.line, other_item: other.item });
  // Two links that were saved in the same instant can close a ring.
  const ring = await ringOf(order);
  if (ring) find(ring.length > 1 ? 'ring' : 'own_material', { orders: ring.join(', ') });

  refuseFindings('WORK_ORDER_NOT_READY', document, findings);

  // The day of what was posted last stays when the order is released again.
  let posted = false;
  if (order.first_released_at)
    for (const object of ['erp_material_issue', 'erp_production_report']) posted ||= Boolean(await ctx.api.object(object).findOne({ where: { work_order: id, status: { $ne: 'draft' } }, fields: ['id'] }));
  const released = {
    order: {
      to_make_quantity: order.quantity, revision: (order.revision || 0) + 1, first_released_at: order.first_released_at || new Date().toISOString(),
      changed_since_release: false, reopened_by: null, reopened_at: null, ...(posted ? {} : { last_posted_on: today }),
    },
    // Only what changes: each material takes a call.
    materials: materials.flatMap((material) => {
      const planned_quantity = plannedOf(material, order, decimals.get(material.item));
      const next = { planned_quantity, required_quantity: planned_quantity, released: true, warehouse: warehouseOf(material) };
      const changes = Object.entries(next).filter(([field, value]) => (typeof value === 'number' ? Number(material[field] ?? NaN) : material[field]) !== value);
      Object.assign(material, next);
      return changes.length ? [{ id: material.id, ...Object.fromEntries(changes) }] : [];
    }),
    operations: operations.filter((operation) => !operation.released || marked.includes(operation)).map((operation) => ({ id: operation.id, reported: operation.reported, released: true })),
  };
  released.order.reserve_stock = reservesWhenReleased(order) ? 'when_released' : 'by_hand';
  Object.assign(order, released.order, { status: 'released' });
  const follows = numbersOf(now);
  const given = follows.materials.flatMap(({ id: changed, ...change }) => {
    const material = materials.find((one) => one.id === changed);
    const held = whole(material.reserved_quantity || 0);
    Object.assign(material, change);
    return change.reserved_quantity === undefined ? [] : [{ item: material.item, warehouse: material.warehouse, quantity: held - whole(change.reserved_quantity) }];
  });
  return { today, items, warehouses, materials, changes: [released, { operations: await suppliersNamed(operations) }, follows], given };
};

if (ctx.record.status === 'draft' && reservesWhenReleased(ctx.record)) {
  // An order that is refused gets no rows for its stock, or its materials could not be deleted any more.
  const planSeen = (plan) => ctx.api.object('erp_inspection_plan').findOne({ where: { id: plan } });
  const draft = await planOf(await Order.findOne({ where: { id } }), async (operation) => ({ ...operation, id: 'first', good_quantity: 0, scrapped_quantity: 0 }), planSeen).catch((refusal) => {
    if (refusal && refusal.code) return null;
    throw refusal;
  });
  if (draft) await createMissingBalances([], placesOf(draft.materials));
}
return ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['draft', 'released']]);
  const { today, items, warehouses, materials, changes, given } = await planOf(order, (operation) => ctx.api.object('erp_work_order_operation').insert(operation), takeInspectionPlan);
  const ahead = await daysAhead();
  const day = dayOfWork(order, items.get(order.product).days_to_get_it);
  const reserves = reservesWhenReleased(order);
  const waits = reserves && waitsForDay(day, today, ahead);
  const reserved = reserves && !waits ? await reserveFor(materials, today, given) : [];
  await writeNumbers(id, ...changes, { order: { reserve_days_ahead: ahead }, materials: reserved });
  if (!materials.length) return { outcome: 'no_materials' };

  // What is still needed beyond what is reserved for it and what is free, and how much of that is in the stock but reserved for others.
  const needs = materials.map((material) => ({ ...material, needed: whole(material.still_needed_quantity), own: whole(material.reserved_quantity || 0) }));
  const shorts = (await shareReserved(await thereFor(needs, today), today)).filter(({ short }) => short);
  const later = waits && materials.some(waitsFor);
  if (!shorts.length && !later) return {};
  const inWords = (count) => shorts.filter((one) => count(one)).map((one) => items.get(one.item).code + ' ' + fromWhole(count(one)) + ' (' + warehouses.get(one.warehouse).code + ')');
  const [missing, others] = [inWords((one) => one.short - one.reserved), inWords((one) => one.reserved)];
  return {
    outcome: [...(missing.length ? ['short'] : []), ...(others.length ? ['reserved'] : []), ...(later ? ['later'] : [])].join('_'),
    short: shorts.map((one) => ({ line: Number(one.line_number), item: items.get(one.item).code, warehouse: warehouses.get(one.warehouse).code, quantity: fromWhole(one.short) })),
    ...(missing.length ? { missing: listOf(missing) } : {}), ...(others.length ? { reserved: listOf(others) } : {}),
    ...(later ? { from: plusDays(day, -ahead) } : {}),
  };
}, { require: true });
`;

export const ReleaseWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_release_work_order',
  // Not *Release*: on a sales order that gives a reservation back.
  label: 'Release Order',
  icon: 'play',
  variant: 'primary',
  order: 1,
  visible: P`record.status == 'draft'`,
  confirmText: 'Release {{ record.order_number }}? Materials can then be issued and pieces reported. To change it afterwards, reopen it.',
  successMessage: '{{ record.order_number }} is released.',
  outcomeMessages: {
    short: '{{ record.order_number }} is released. This much is not in the stock: {{ result.missing }}.',
    reserved: '{{ record.order_number }} is released. This much is in the stock, but reserved for other orders: {{ result.reserved }}.',
    short_reserved:
      '{{ record.order_number }} is released. This much is not in the stock: {{ result.missing }}. This much is in the stock, but reserved for other orders: {{ result.reserved }}.',
    later: '{{ record.order_number }} is released. Its materials are reserved from {{ result.from }} on, because its day is still far ahead.',
    short_later:
      '{{ record.order_number }} is released. This much is not in the stock: {{ result.missing }}. Its materials are reserved from {{ result.from }} on, because its day is still far ahead.',
    reserved_later:
      '{{ record.order_number }} is released. This much is in the stock, but reserved for other orders: {{ result.reserved }}. Its materials are reserved from {{ result.from }} on, because its day is still far ahead.',
    short_reserved_later:
      '{{ record.order_number }} is released. This much is not in the stock: {{ result.missing }}. This much is in the stock, but reserved for other orders: {{ result.reserved }}. Its materials are reserved from {{ result.from }} on, because its day is still far ahead.',
    no_materials: '{{ record.order_number }} is released. It has no materials, so nothing is taken from the stock for it.',
  },
  texts: { operation: { message: 'Make' } },
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Releases a draft work order: from then on materials can be issued and production reported for it, and what is free of its materials is reserved for it, or later when it starts far ahead. Answers which materials are short, which does not stop it. To change a released order, reopen it and release it again.',
  },
  ...button(RESERVING + MATERIALS_RESERVED + WHAT_IS_THERE + RING + OUTSIDE_FINDINGS + SENT_FINDINGS + QUALITY_LOCKS + INACTIVE_PLANS + RELEASE, 'WORK_ORDER_NOT_READY'),
});

/** Rule 124, which has rule 41 for materials, whatever the day of the order (rule 266 of docs/stages/05/design.md). The order is held, so that a Reopen or a posting under way is over or waits. */
const RESERVE = `
const id = pressedOn('erp_reserve_materials');
if (ctx.record.status === 'released') await createMissingBalances([], placesOf(await materialsOf(id)));
return ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['released', 'released']], 'reserve');
  if (order.reserve_stock !== 'when_released') await Order.update({ id, reserve_stock: 'when_released', reserve_days_ahead: await daysAhead() });
  await writeNumbers(id, { materials: await reserveFor(await materialsOf(id), dayOnly(order.today)) });
}, { require: true });
`;

const onStock = { ...onOrder, requiredPermissions: ['erp_reserve_materials'] };

/** Production and the stock manager. */
export const ReserveMaterials = defineAction({
  ...onStock,
  name: 'erp_reserve_materials',
  label: 'Reserve',
  icon: 'lock',
  order: 5,
  visible: P`record.status == 'released'`,
  description: 'Takes what is free of the materials that this order still needs, and from now on the rest when its turn comes.',
  successMessage: '{{ record.order_number }} has what was free.',
  ...button(RESERVING + MATERIALS_RESERVED + RESERVE),
});

/**
 * Rule 124: the materials give back what they hold, and the order reserves by hand from then on, or the job of rule 43 would take it again. It needs no lock on the
 * stock: whoever reads in between still counts it as reserved.
 */
const FREE = `
const free = async (materials, orders) => {
  for (const { id, first_released_at, order_number, reserve_stock } of orders) {
    if (!first_released_at) refuseState({ order_number, status: 'draft' }, 'free');
    if (reserve_stock !== 'by_hand') await Order.update({ id, reserve_stock: 'by_hand' });
  }
  for (const { id, reserved_quantity } of materials) if (whole(reserved_quantity || 0)) await ctx.api.object('erp_work_order_material').update({ id, reserved_quantity: 0 });
};
`;

export const FreeMaterials = defineAction({
  ...onStock,
  name: 'erp_free_materials',
  label: 'Free Materials',
  icon: 'lock-open',
  order: 8,
  visible: P`record.status == 'released' || (record.status == 'draft' && record.first_released_at != null)`,
  confirmText: 'Give back everything that is reserved for {{ record.order_number }}? It takes nothing by itself any more.',
  successMessage: 'Nothing is reserved for {{ record.order_number }} any more.',
  ...button(`${FREE}
const id = pressedOn('erp_reserve_materials');
return ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['released', 'released'], ['draft', 'draft']]);
  await free(await materialsOf(id), [order]);
}, { require: true });
`),
});

export const FreeMaterialLines = defineAction({
  name: 'erp_free_material_lines',
  label: 'Free Materials',
  objectName: 'erp_work_order_material',
  icon: 'lock-open',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_reserve_materials'],
  visible: P`record.reserved_quantity > 0`,
  description: 'Gives back what is reserved for the ticked materials.',
  successMessage: 'What was reserved for these materials is free.',
  refreshAfter: true,
  ...button(`${TICKED}${FREE}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_reserve_materials')) throw { code: 'NOT_ALLOWED' };
return ctx.api.transaction(async () => {
  const named = await byId('erp_work_order_material', ticked);
  const orders = await takeOrders([{ object: 'erp_work_order', ids: [...named.values()].map(({ work_order }) => work_order), states: ['released', 'draft'] }]);
  for (const order of orders.values()) if (!order.ready) refuseState(order);
  // As they are now that nobody else changes them. One that was deleted meanwhile has nothing reserved.
  await free((await byId('erp_work_order_material', ticked)).values(), orders.values());
}, { require: true });
`),
});

/** The day on the materials and operations as well: a report is narrowed to a period only by a date of its own rows. */
const FINISHED_ON = `
const finishedOn = ({ materials, operations }, finished_on) => {
  const at = ({ id }) => ({ id, finished_on });
  return { materials: materials.map(at), operations: operations.map(at), order: { finished_on } };
};
`;

/** Rule 107. The order stays a live one: what is open, needed and owed is worked out as it was, and nothing is ready at an operation. */
const REOPEN = `
const id = pressedOn();
return ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['released', 'draft'], ['finished', 'draft']]);
  const now = await everythingOf(order);
  const reopened = { reopened_by: ctx.user.id, reopened_at: new Date().toISOString() };
  await writeNumbers(id, numbersOf(now), order.finished_on ? finishedOn(now, null) : {}, { order: reopened });
}, { require: true });
`;

export const ReopenWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_reopen_work_order',
  label: 'Reopen',
  icon: 'rotate-ccw',
  order: 6,
  visible: P`record.status in ['released', 'finished']`,
  confirmText: 'Reopen {{ record.order_number }}? Until it is released again, nothing can be issued or reported for it.',
  successMessage: '{{ record.order_number }} can be changed. Release it afterwards.',
  ...button(FINISHED_ON + REOPEN),
});

/**
 * Rule 108. What the last reports left behind is looked at as if the order were still released: finished, nothing is owed, ready or needed any more.
 */
const FINISH = `
const id = pressedOn();
const answer = await ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['released', 'finished'], ['draft', 'finished']], 'finish');
  const document = order.order_number;
  if (!order.first_released_at) throw { code: 'WORK_ORDER_IS_DRAFT', reason: 'finish', params: { document } };
  const now = await everythingOf(order);
  const { items, decimals, materials } = now;
  const reported = reportedOf(now.operations);
  const findings = [];
  const beyond = [];
  const made = reported.length ? passedOn(reported[reported.length - 1]) : 0;
  // Rule 211 of docs/stages/06-quality/design.md. *Finish anyway* does not pass over it.
  const pieces = await piecesNotPassedOn(reported, (count) => inDecimals(count, decimals.get(order.product)));
  if (pieces.length) refuseAll('PIECES_NOT_PASSED_ON', pieces, { document }, null);
  for (const material of materials) {
    const item = items.get(material.item).code;
    // Below zero it is owed, above zero it was taken beyond what the pieces need.
    const over = whole(material.taken_quantity) - dueOf(material, order, reported, decimals.get(material.item));
    if (over > 0) beyond.push(item + ' ' + fromWhole(over));
    if (over < 0) findings.push({ reason: 'owed', params: { document, item, quantity: String(fromWhole(-over)), operation: titleOf(usedAt(material, reported)) } });
    const used = whole(material.issued_quantity) + whole(material.taken_quantity) - whole(material.returned_quantity);
    if (made > 0 && material.how_taken === 'by_hand' && whole(material.required_quantity) > 0 && used === 0)
      findings.push({ reason: 'not_issued', params: { document, item, made: fromWhole(made) + ' ' + items.get(order.product).code } });
  }
  if (!input.finish_anyway) refuseFindings('WORK_ORDER_NOT_FINISHED', document, findings);
  const waiting = reported.flatMap((operation, i) => {
    const pieces = i === 0 ? 0 : passedOn(reported[i - 1]) - processedAt(operation);
    return pieces > 0 ? [titleOf(operation) + ': ' + fromWhole(pieces)] : [];
  });
  await writeNumbers(id, numbersOf(now), finishedOn(now, dayOnly(order.today)), { order: { reopened_by: null, reopened_at: null } });
  return { waiting, beyond };
}, { require: true });
await deleteStarted(id);

const drafts = [];
for (const [object, number] of [['erp_material_issue', 'issue_number'], ['erp_production_report', 'report_number']])
  drafts.push(...(await ctx.api.object(object).find({ where: { work_order: id, status: 'draft' }, fields: [number], orderBy: [{ field: number, order: 'asc' }], limit: 11 })).map((draft) => draft[number]));
const purchase_orders = await openOutsideOrders(id);
const named = Object.entries({ ...answer, drafts, purchase_orders }).filter(([, names]) => names.length);
return named.length ? { outcome: named.map(([what]) => what).join('_'), ...Object.fromEntries(named.map(([what, names]) => [what, listOf(names)])) } : {};
`;

/** The answer of Finish names up to four things, and each combination of them is an outcome of its own. The first sentence stands in front of every one. */
const LEFT_BEHIND = ['waiting', 'beyond', 'drafts', 'purchase_orders'] as const;
export const finishOutcomes = (finished: string, sentences: Record<(typeof LEFT_BEHIND)[number], string>) =>
  Object.fromEntries(
    Array.from({ length: 2 ** LEFT_BEHIND.length - 1 }, (_, i) => i + 1).map((set) => {
      const named = LEFT_BEHIND.filter((_, i) => set & (1 << i));
      return [named.join('_'), [finished, ...named.map((what) => sentences[what])].join('')];
    }),
  );

export const FinishWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_finish_work_order',
  label: 'Finish',
  icon: 'flag',
  order: 4,
  visible: P`record.status == 'released' || (record.status == 'draft' && record.first_released_at != null)`,
  description: 'What is still open on {{ record.order_number }} will not be made.',
  submitText: 'Finish',
  params: [
    {
      name: 'finish_anyway',
      label: 'Finish Anyway',
      type: 'boolean',
      defaultValue: false,
      helpText: 'Also when materials are still owed, or when none of a material was issued.',
    },
  ],
  successMessage: '{{ record.order_number }} is finished.',
  outcomeMessages: finishOutcomes('{{ record.order_number }} is finished.', {
    waiting: ' These pieces waited at an operation and are not made any more: {{ result.waiting }}.',
    beyond: ' More was taken than the pieces needed: {{ result.beyond }}.',
    drafts: ' These are still drafts and cannot be posted now: {{ result.drafts }}.',
    purchase_orders: ' These purchase orders still have something open for it. Close them, or lower their quantities: {{ result.purchase_orders }}.',
  }),
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Finishes a released work order: what is open is not made any more. It is refused while a material is owed or none of a material was issued, unless finish_anyway is set. Set that only when the user says it is right.',
  },
  ...button(OPEN_OUTSIDE_ORDERS + FINISHED_ON + PIECES_NOT_PASSED_ON + FINISH, 'WORK_ORDER_NOT_FINISHED', 'PIECES_NOT_PASSED_ON'),
});

/** Rule 108: only while nothing is posted for the order that has not been reversed. */
const CANCEL = `
const id = pressedOn();
await ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['draft', 'cancelled'], ['released', 'cancelled']]);
  const posted = [];
  for (const [object, number] of [['erp_material_issue', 'issue_number'], ['erp_production_report', 'report_number']])
    posted.push(...(await ctx.api.object(object).find({ where: { work_order: id, status: 'posted' }, fields: [number], orderBy: [{ field: number, order: 'asc' }], limit: 11 })).map((document) => document[number]));
  if (posted.length) throw { code: 'WORK_ORDER_HAS_POSTINGS', params: { document: order.order_number, documents: listOf(posted) } };
  await writeNumbers(id, numbersOf(await everythingOf(order)), { order: { reopened_by: null, reopened_at: null } });
}, { require: true });
await deleteStarted(id);
const purchase_orders = await openOutsideOrders(id);
return purchase_orders.length ? { outcome: 'purchase_orders', purchase_orders: listOf(purchase_orders) } : {};
`;

export const CancelWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_cancel_work_order',
  label: 'Cancel Order',
  icon: 'ban',
  order: 9,
  visible: P`record.status in ['draft', 'released']`,
  confirmText: 'Cancel {{ record.order_number }}? That is for good.',
  successMessage: '{{ record.order_number }} is cancelled.',
  outcomeMessages: {
    purchase_orders: '{{ record.order_number }} is cancelled. These purchase orders still have something open for it. Close them, or lower their quantities: {{ result.purchase_orders }}.',
  },
  ...button(OPEN_OUTSIDE_ORDERS + CANCEL, 'WORK_ORDER_HAS_POSTINGS'),
});

/** From any order: what it is made of, for the same quantity. No dates, nothing reported, and nothing about what it was made for. */
const COPY = `
const id = pressedOn();
return ctx.api.transaction(async () => {
  const original = await Order.findOne({ where: { id } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { product, bill, bill_makes, quantity, may_exceed_percent, material_warehouse, product_warehouse } = original;
  const copy = await Order.insert({ product, bill, bill_makes, quantity, may_exceed_percent, material_warehouse, product_warehouse });
  const materials = (await materialsOf(id)).filter(({ base_quantity }) => whole(base_quantity) > 0);
  await fillOrders([{ order: await Order.findOne({ where: { id: copy.id } }), operations: await operationsOf(id), materials }]);
  return { id: copy.id, order_number: copy.order_number };
}, { require: true });
`;

export const CopyWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_copy_work_order',
  label: 'Copy',
  icon: 'copy',
  order: 10,
  description: 'Makes a new draft with the same product, quantity, materials and operations, without dates.',
  successMessage: '{{ result.order_number }} is a new draft with the same materials and operations.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_work_order/record/${result.id}' },
  ...button(FILL_ORDER + COPY),
});

/** Rule 107. What is not sent along stays as it is, and what is sent empty is emptied. */
const CHANGE_DATES = `
const id = pressedOn();
return ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['released', 'released']], 'dates');
  const changes = {};
  for (const field of ['start_on', 'due_on']) if (input[field] !== undefined) changes[field] = input[field] ? dayOnly(input[field]) : null;
  if (input.note !== undefined) changes.note = input.note || null;
  const { start_on, due_on } = { ...order, ...changes };
  if (start_on && due_on && dayOnly(due_on) < dayOnly(start_on)) throw { code: 'DUE_BEFORE_START', params: { due_on: dayOnly(due_on), start_on: dayOnly(start_on) } };
  if (Object.keys(changes).length) await Order.update({ id, ...changes });
  if ('due_on' in changes) await ctx.api.object('erp_work_order_operation').update({ due_on: changes.due_on }, { multi: true, where: { work_order: id } });
}, { require: true });
`;

export const ChangeWorkOrderDates = defineAction({
  ...onOrder,
  name: 'erp_change_work_order_dates',
  label: 'Change Dates',
  icon: 'calendar',
  order: 7,
  visible: P`record.status == 'released'`,
  description: 'Sets the dates and the note of {{ record.order_number }} without reopening it.',
  submitText: 'Save',
  params: [
    { field: 'start_on', defaultFromRow: true },
    { field: 'due_on', defaultFromRow: true },
    { field: 'note', defaultFromRow: true },
  ],
  successMessage: 'The dates of {{ record.order_number }} are changed.',
  ...button(CHANGE_DATES, 'DUE_BEFORE_START'),
});
