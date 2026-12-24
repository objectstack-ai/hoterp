import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { ORDERS } from '../posting/orders.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { ORDER_NUMBERS } from '../production/order-numbers.js';
import { FILL_ORDER } from '../production/orders-as-saved.js';
import { WORK_ORDER_BUTTON_REFUSALS, WORK_ORDER_BUTTONS, WORK_ORDERS } from '../production/work-orders.js';

/** The body of a button, behind the texts it uses, and what they and the button may refuse with. */
const button = (source: string, ...codes: RefusalCode[]) => ({
  refusals: refusals(...new Set([...POSTING_REFUSALS, ...WORK_ORDER_BUTTON_REFUSALS, ...codes])),
  body: postingBody(ORDERS + WORK_ORDERS + ORDER_NUMBERS + WORK_ORDER_BUTTONS + source),
});

/** Rules 104 to 108. A live order is one that is released, or that was released and is a draft again. */
const onOrder = { objectName: 'erp_work_order', type: 'script' as const, locations: ['record' as const], requiredPermissions: ['erp_keep_work_orders'], refreshAfter: true };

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
  ...notBuiltYet(['erp_keep_work_orders']),
});

/**
 * Rules 106 and 107. Everything is checked by what is read after the status has changed, so a change that was saved before that is seen here, and a later one is
 * refused by the hooks. All that is wrong is named, not the first.
 *
 * Which materials are short is worked out as *Words used here* has it: those of one item and warehouse share what is free, in the order of their lines. Nothing is
 * held for the order before part 4B, so another order may count on the same stock.
 */
const RELEASE = `
const id = pressedOn();
return ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['draft', 'released']]);
  const now = await everythingOf(order);
  const { items, decimals, materials } = now;
  const document = order.order_number;
  const today = dayOnly(order.today);
  const product = items.get(order.product);
  const findings = [];
  const find = (reason, params) => findings.push({ reason, params: { document, ...params } });

  if (!now.operations.length)
    now.operations.push(await ctx.api.object('erp_work_order_operation').insert({ work_order: id, operation_number: 10, name: 'Make', reported: true }));
  // The last by its number is always reported.
  const { operations } = now;
  const last = operations[operations.length - 1];
  const marked = !last.reported;
  last.reported = true;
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
      if (before && processedAt(operation) > whole(before.good_quantity))
        find('more_than_given', { operation: titleOf(operation), before: titleOf(before), processed: inWords(processedAt(operation)), given: inWords(whole(before.good_quantity)) });
      const most = wanted + scrappedFrom(operation, reported, true);
      if (changed && whole(operation.good_quantity) > most) find('more_than_wanted', { operation: titleOf(operation), good: inWords(whole(operation.good_quantity)), most: inWords(most) });
    }
  }
  if (order.start_on && order.due_on && dayOnly(order.due_on) < dayOnly(order.start_on)) find('due_before_start', {});

  if (findings.length === 1) throw { code: 'WORK_ORDER_NOT_READY', ...findings[0] };
  if (findings.length) {
    const reasons = findings.slice(0, 5);
    if (findings.length > 5) reasons.push({ reason: 'more', params: { count: String(findings.length - 5) } });
    throw { code: 'WORK_ORDER_NOT_READY', reasons, params: { document } };
  }

  const released = {
    order: {
      to_make_quantity: order.quantity, revision: (order.revision || 0) + 1, first_released_at: order.first_released_at || new Date().toISOString(),
      changed_since_release: false, reopened_by: null, reopened_at: null, last_posted_on: today,
    },
    // Only what changes: each material takes a call.
    materials: materials.flatMap((material) => {
      const planned_quantity = plannedOf(material, order, decimals.get(material.item));
      const next = { planned_quantity, required_quantity: planned_quantity, released: true, warehouse: warehouseOf(material) };
      const changes = Object.entries(next).filter(([field, value]) => (typeof value === 'number' ? Number(material[field] ?? NaN) : material[field]) !== value);
      Object.assign(material, next);
      return changes.length ? [{ id: material.id, ...Object.fromEntries(changes) }] : [];
    }),
    operations: operations.filter((operation) => !operation.released || (operation === last && marked)).map((operation) => ({ id: operation.id, reported: operation.reported, released: true })),
  };
  Object.assign(order, released.order);
  const follows = numbersOf(now);
  await writeNumbers(id, released, follows);
  if (!materials.length) return { outcome: 'no_materials' };

  // What is still needed beyond what is free.
  const needed = new Map(follows.materials.map((change) => [change.id, change.still_needed_quantity]));
  const free = await freeIn(materials, today, []);
  const short = [];
  for (const material of materials) {
    const still = whole(needed.get(material.id) ?? material.still_needed_quantity);
    const there = Math.max(0, free.get(placeOf(material)));
    if (still > there) short.push({ line: Number(material.line_number), item: items.get(material.item).code, warehouse: warehouses.get(material.warehouse).code, quantity: fromWhole(still - there) });
    free.set(placeOf(material), there - Math.min(there, still));
  }
  if (!short.length) return {};
  return { outcome: 'short', short, missing: listOf(short.map(({ item, warehouse, quantity }) => item + ' ' + quantity + ' (' + warehouse + ')')) };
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
    no_materials: '{{ record.order_number }} is released. It has no materials, so nothing is taken from the stock for it.',
  },
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Releases a draft work order: from then on materials can be issued and production reported for it. Answers which materials are short, which does not stop it. To change a released order, reopen it and release it again.',
  },
  ...button(RELEASE, 'WORK_ORDER_NOT_READY'),
});

export const ReopenWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_reopen_work_order',
  label: 'Reopen',
  icon: 'rotate-ccw',
  order: 6,
  visible: P`record.status in ['released', 'finished']`,
  confirmText: 'Reopen {{ record.order_number }}? Until it is released again, nothing can be issued or reported for it.',
  successMessage: '{{ record.order_number }} can be changed. Release it afterwards.',
  ...notBuiltYet(['erp_keep_work_orders']),
});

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
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Finishes a released work order: what is open is not made any more. It is refused while a material is owed or none of a material was issued, unless finish_anyway is set. Set that only when the user says it is right.',
  },
  ...notBuiltYet(['erp_keep_work_orders']),
});

export const CancelWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_cancel_work_order',
  label: 'Cancel Order',
  icon: 'ban',
  order: 9,
  visible: P`record.status in ['draft', 'released']`,
  confirmText: 'Cancel {{ record.order_number }}? That is for good.',
  successMessage: '{{ record.order_number }} is cancelled.',
  ...notBuiltYet(['erp_keep_work_orders']),
});

export const CopyWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_copy_work_order',
  label: 'Copy',
  icon: 'copy',
  order: 10,
  description: 'Makes a new draft with the same product, quantity, materials and operations, without dates.',
  successMessage: '{{ result.order_number }} is a new draft with the same materials and operations.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_work_order/record/${result.id}' },
  ...notBuiltYet(['erp_keep_work_orders']),
});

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
  ...notBuiltYet(['erp_keep_work_orders']),
});
