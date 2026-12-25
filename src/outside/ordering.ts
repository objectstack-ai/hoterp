import { ORDER_NUMBERS } from '../production/order-numbers.js';
import type { RefusalCode } from '../posting/refusals.js';

/**
 * Rules 272, 273, 278 and 279 of docs/stages/05/design.md: ordering outside work. *Order Outside Work* itself, and what is asked before a supplier, a work center or a
 * service is made inactive, are functions of src/logic/outside/. These are for the hooks and actions that are source texts. What a text refuses with goes on the list
 * beside it, which its caller declares.
 *
 * *Order of writes*: purchase orders, purchase requests, sales orders, and then the work orders, those of one kind by id, sorted in the program.
 */

/** 'WO-000012, WO-000013', ten at most. For a refusal. */
const NAMED = `const named = (numbers) => { const all = [...new Set(numbers)].sort(); return all.slice(0, 10).join(', ') + (all.length > 10 ? ', …' : ''); };`;

/**
 * Behind `ORDER_NUMBERS`: `writeOrdered(order, operations, named, lines)`. *On order* and *expected on* of the operations of a work order whose ids are in `named`, from
 * the purchase order lines that name them, and what follows from both. It writes only what changes. *On order* moves nothing but *to order* and *not needed*, so nothing
 * else is taken from `numbersOf`, and the materials need not be read.
 */
const WRITE_ORDERED = `
const writeOrdered = async (order, operations, named, lines) => {
  const changes = [];
  for (const operation of operations.filter(({ id }) => named.has(id))) {
    const open = lines.filter((line) => line.work_order_operation === operation.id && whole(line.open_quantity || 0) > 0);
    const on_order_quantity = fromWhole(open.reduce((sum, line) => sum + whole(line.open_quantity), 0));
    const day = (date) => (date ? String(date).slice(0, 10) : null);
    const expected_on = open.map((line) => day(line.expected_on)).filter(Boolean).sort()[0] || null;
    if (whole(on_order_quantity) !== whole(operation.on_order_quantity || 0)) changes.push({ id: operation.id, on_order_quantity });
    if (expected_on !== day(operation.expected_on)) changes.push({ id: operation.id, expected_on });
    Object.assign(operation, { on_order_quantity, expected_on });
  }
  const follows = numbersOf({ order, operations, materials: [], decimals: new Map() }).operations.flatMap(({ id, to_order_quantity, not_needed_quantity }) => {
    const numbers = { ...(to_order_quantity === undefined ? {} : { to_order_quantity }), ...(not_needed_quantity === undefined ? {} : { not_needed_quantity }) };
    return named.has(id) && Object.keys(numbers).length ? [{ id, ...numbers }] : [];
  });
  await writeNumbers(order.id, { operations: changes }, { operations: follows });
};
`;

/** Which work a line buys, 'WO-000012 · 20 Coat · FRAME Frame', from the `work` order, its operation as `step`, and `code` and `name` of the product. */
const WORK_TITLE = `[work.order_number, step.operation_number + ' ' + step.name, code + ' ' + name].join(' · ')`;

/** Of the hook of a purchase order line. */
export const ORDERED_LINE_REFUSALS = ['LINE_NOT_FOR_OPERATION', 'LINE_KEEPS_OPERATION'] satisfies RefusalCode[];
/**
 * Rule 272, right behind `lineOfDraft(PURCHASE_ORDER)`: item, unit and warehouse of a line that names an operation, on `line` and `ctx.input`. The operation says what
 * is bought, as an order line does on a receipt, so another item goes. Once the line was confirmed it says nothing any more: what it orders is agreed with the
 * supplier, and Confirm asks whether that still fits.
 */
export const outsideOnOrderLine = `
      if (byPerson && ctx.event !== 'beforeDelete') {
        const operation = line.work_order_operation || null;
        const chosen = operation !== (before?.work_order_operation || null);
        const params = { line: String(line.line_number) };
        // What scrapped pieces cost is agreed for outside work only.
        if (!operation && line.scrapped_is_paid) { line.scrapped_is_paid = false; ctx.input.scrapped_is_paid = false; }
        const documentOf = async () => (await ctx.api.object('erp_purchase_order').findOne({ where: { id } }))?.order_number || '-';
        if (before?.confirmed && chosen) throw { code: 'LINE_KEEPS_OPERATION', params: { ...params, document: await documentOf() } };
        if (before?.confirmed && Boolean(line.scrapped_is_paid) !== Boolean(before.scrapped_is_paid)) {
          const lines = await ctx.api.object('erp_purchase_receipt_line').find({ where: { order_line: before.id }, fields: ['id', 'purchase_receipt'], limit: 1000 });
          const receipts = [];
          for (let i = 0; i < lines.length; i += 100)
            receipts.push(...(await ctx.api.object('erp_purchase_receipt').find({ where: { id: { $in: lines.slice(i, i + 100).map((one) => one.purchase_receipt) }, status: 'posted' }, limit: 100 })));
          ${NAMED}
          if (receipts.length) throw { code: 'LINE_KEEPS_OPERATION', reason: 'scrap', params: { ...params, document: await documentOf(), receipts: named(receipts.map(({ receipt_number }) => receipt_number)) } };
        }
        const step = operation && !before?.confirmed && (await ctx.api.object('erp_work_order_operation').findOne({ where: { id: operation } })); // one that does not exist the platform refuses
        const work = step && (await ctx.api.object('erp_work_order').findOne({ where: { id: step.work_order } }));
        const keep = (values) => { Object.assign(line, values); Object.assign(ctx.input, values); };
        // What was typed in this save, and not what the line had.
        const typed = (field) => (ctx.input[field] || null) !== null && ctx.input[field] !== before?.[field];
        if (step && !step.service && chosen)
          throw { code: 'LINE_NOT_FOR_OPERATION', reason: 'in_the_house', params: { ...params, operation: step.operation_number + ' ' + step.name, order: work.order_number } };
        if (step?.service) {
          const service = await ctx.api.object('erp_item').findOne({ where: { id: step.service } });
          if (typed('unit') && line.item === service.id && line.unit !== service.base_unit)
            throw { code: 'LINE_NOT_FOR_OPERATION', reason: 'other_unit', params: { ...params, item: service.code, operation: step.operation_number + ' ' + step.name, order: work.order_number } };
          keep({ item: service.id, unit: service.base_unit });
          if (chosen) {
            const { code, name } = await ctx.api.object('erp_item').findOne({ where: { id: work.product } });
            keep({ work_to_do: ${WORK_TITLE} });
          }
          if (!line.warehouse || (chosen && !typed('warehouse'))) keep({ warehouse: work.product_warehouse || line.warehouse || (await ctx.api.object('erp_purchase_order').findOne({ where: { id } }))?.warehouse || null });
        }
        // Not for outside work any more: as a line for a service it has no warehouse (rule 29).
        if (!operation && chosen && before) keep({ work_to_do: null, ...(typed('warehouse') ? {} : { warehouse: null }) });
      }
`;
/** Rule 278, the last text of that hook: *on order* of the operation when a confirmed line is deleted. The purchase order is held, and the work order after it. */
export const outsideOrderLineSaved = `
      if (ctx.event === 'beforeDelete' && before.work_order_operation && whole(before.open_quantity || 0) > 0) {
        ${ORDER_NUMBERS}${WRITE_ORDERED}
        const step = await ctx.api.object('erp_work_order_operation').findOne({ where: { id: before.work_order_operation } });
        const Work = ctx.api.object('erp_work_order');
        for (let tries = 1; step; tries++) {
          const { status, order_number } = await Work.findOne({ where: { id: step.work_order } });
          if ((await Work.update({ status }, { multi: true, where: { id: step.work_order, status } })) === 1) {
            const order = await Work.findOne({ where: { id: step.work_order } });
            const operations = await ctx.api.object('erp_work_order_operation').find({ where: { work_order: order.id }, limit: 500 });
            const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: step.id, open_quantity: { $gt: 0 } }, limit: 1000 });
            await writeOrdered(order, operations, new Set([step.id]), lines.filter((other) => other.id !== before.id));
            break;
          }
          if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: order_number } };
        }
      }
`;

/** Of Confirm, Reopen, Close and Cancel of a purchase order, and with card 9 of Post and Reverse of a receipt: the platform asks for each code that is in the body. */
export const ON_ORDER_REFUSALS = ['LINE_NOT_FOR_OPERATION', 'LINE_WAREHOUSE_MISSING', 'OUTSIDE_WORK_RECEIVED', 'DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY'] satisfies RefusalCode[];
/**
 * Rules 272 and 278, behind the posting routine and `ORDERS`. The first is called when the purchase orders, requests and sales orders are taken.
 *
 * - `takeOutside(purchase_orders)` holds the work orders whose operations the lines of these purchase orders name, whatever state they are in, and answers what the
 *   others need: the `orders` by id, all their `operations` by id, and the ids of those that are `named`.
 * - `forOutside(line)`: whether the line is one for outside work. It is one of a service and has a warehouse all the same.
 * - `refuseOutsideLine({ order, line, item, open }, outside)`: what Confirm asks of such a line. `open` is what will be open on it, a whole number.
 * - `worksToDo(lines, outside)`: by line id, what is printed for the supplier: 'WO-000012 · 20 Coat · FRAME Frame' and the instructions. Confirm keeps it, as it keeps where to
 *   deliver, so that a paper that was sent out can be printed again.
 * - `refuseReceived(purchase_order)`: Cancel, while a receipt in force names a line for outside work.
 * - `writeOnOrder(outside)`: *on order* and *expected on* of these operations, from the purchase order lines as they are written by then, and what `numbersOf` works out
 *   from them. Change Dates calls it too, which changes no quantity.
 *
 * `ORDER_NUMBERS` is in this text. On a receipt it stands before those of receiving.ts, which then have it.
 */
export const ON_ORDER = `${ORDER_NUMBERS}${WRITE_ORDERED}
const takeOutside = async (purchase_orders) => {
  const named = new Set();
  // An order has 500 lines at most when it is confirmed.
  for (const some of inChunks([...new Set(purchase_orders)], 10))
    for (const { work_order_operation } of await ctx.api.object('erp_purchase_order_line').find({
      where: { purchase_order: { $in: some }, work_order_operation: { $ne: null } }, fields: ['id', 'work_order_operation'], limit: 5000,
    })) named.add(work_order_operation);
  if (!named.size) return { named, orders: new Map(), operations: new Map() };
  const works = [...(await byId('erp_work_order_operation', [...named], ['work_order'])).values()].map(({ work_order }) => work_order);
  const orders = await takeOrders([{ object: 'erp_work_order', ids: works }]);
  // Read once they are held: somebody may have changed them while this one waited.
  const operations = new Map();
  for (const some of inChunks([...orders.keys()], 10))
    for (const operation of await ctx.api.object('erp_work_order_operation').find({ where: { work_order: { $in: some } }, limit: 5000 })) operations.set(operation.id, operation);
  return { named, orders, operations };
};
const forOutside = (line) => Boolean(line.work_order_operation);
const refuseOutsideLine = async ({ order, line, item, open }, { orders, operations }) => {
  if (!forOutside(line) || !open) return;
  const operation = operations.get(line.work_order_operation);
  const work = operation && orders.get(operation.work_order);
  const params = {
    line: String(line.line_number), item: item.code, operation: operation ? operation.operation_number + ' ' + operation.name : '-', order: work ? work.order_number : '-',
    document: order.order_number,
  };
  const refuse = (reason, more) => { throw { code: 'LINE_NOT_FOR_OPERATION', ...(reason ? { reason } : {}), params: { ...params, ...more } }; };
  if (!operation) refuse('gone');
  if (['finished', 'cancelled'].includes(work.status)) refuse(work.status);
  if (!operation.service) refuse('in_the_house_by_now');
  if (operation.service !== line.item) refuse(undefined, { other_item: (await byId('erp_item', [operation.service], ['code'])).get(operation.service).code });
  if (!operation.supplier) refuse('no_supplier');
  if (operation.supplier !== order.supplier) refuse('other_supplier', { supplier: (await byId('erp_supplier', [operation.supplier], ['name'])).get(operation.supplier).name });
  if (line.unit !== item.base_unit) refuse('other_unit');
  if (!line.warehouse) throw { code: 'LINE_WAREHOUSE_MISSING', params: { line: params.line, item: item.code } };
};
const worksToDo = async (lines, { orders, operations }) => {
  const works = new Map(lines.filter((line) => forOutside(line) && whole(line.quantity) > 0 && operations.has(line.work_order_operation)).map((line) => {
    const step = operations.get(line.work_order_operation);
    return [line.id, { step, work: orders.get(step.work_order) }];
  }));
  const products = await byId('erp_item', [...works.values()].map(({ work }) => work.product), ['code', 'name']);
  return new Map([...works].map(([id, { step, work }]) => {
    const { code, name } = products.get(work.product);
    const title = ${WORK_TITLE};
    return [id, step.instructions ? title + '\\n' + step.instructions : title];
  }));
};
const refuseReceived = async (purchase_order) => {
  const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { purchase_order, work_order_operation: { $ne: null } }, fields: ['id'], limit: 1000 });
  const receipts = [];
  for (const some of inChunks(lines, 100))
    receipts.push(...(await ctx.api.object('erp_purchase_receipt_line').find({ where: { order_line: { $in: some.map(({ id }) => id) } }, fields: ['id', 'purchase_receipt'], limit: 5000 })).map((line) => line.purchase_receipt));
  const posted = [...(await byId('erp_purchase_receipt', receipts, ['receipt_number', 'status'])).values()].filter(({ status }) => status === 'posted');
  if (!posted.length) return;
  ${NAMED}
  const { order_number } = await ctx.api.object('erp_purchase_order').findOne({ where: { id: purchase_order } });
  throw { code: 'OUTSIDE_WORK_RECEIVED', params: { document: order_number, receipts: named(posted.map(({ receipt_number }) => receipt_number)) } };
};
const writeOnOrder = async ({ named, orders, operations }) => {
  const lines = [];
  for (const some of inChunks([...named], 100))
    lines.push(...(await ctx.api.object('erp_purchase_order_line').find({
      where: { work_order_operation: { $in: some }, open_quantity: { $gt: 0 } }, fields: ['id', 'work_order_operation', 'open_quantity', 'expected_on'], limit: 5000,
    })));
  for (const order of orders.values()) await writeOrdered(order, [...operations.values()].filter(({ work_order }) => work_order === order.id), named, lines);
};
`;

/** Of Copy of a purchase order. */
export const COPIED_REFUSALS = ['ONLY_OUTSIDE_WORK'] satisfies RefusalCode[];
/** Rule 272: `copiedLines(original, lines)`: the lines that a copy gets, and in `answer` what Copy says of the others, with the outcome `without_outside_work`. */
export const COPIED_LINES = `
const copiedLines = (original, lines) => {
  const kept = lines.filter((line) => !line.work_order_operation);
  if (lines.length && !kept.length) throw { code: 'ONLY_OUTSIDE_WORK', params: { document: original.order_number } };
  return { kept, answer: kept.length < lines.length ? { outcome: 'without_outside_work', left_out: String(lines.length - kept.length) } : {} };
};
`;

/** Of the hooks of a work order and its operations, and of *Load Bill of Materials*. */
export const NAMED_OPERATION_REFUSALS = ['OUTSIDE_WORK_IS_NAMED'] satisfies RefusalCode[];
/**
 * Rule 279: `refuseNamedOperations(order, operation)` before an operation is deleted, or with none named all those of an order. Then only lines of cancelled purchase
 * orders name them, and it empties these links: the platform would do that as the one who deletes, and Production may not write purchase orders.
 */
export const NAMED_OPERATIONS = `
const refuseNamedOperations = async (order, operation) => {
  const operations = operation ? [operation] : await ctx.api.object('erp_work_order_operation').find({ where: { work_order: order.id }, limit: 500 });
  const naming = { work_order_operation: { $in: operations.map(({ id }) => id) } };
  if (!operations.length) return;
  ${NAMED}
  const lines = await ctx.api.object('erp_purchase_order_line').find({ where: naming, fields: ['id', 'purchase_order'], limit: 5000 });
  const ids = [...new Set(lines.map(({ purchase_order }) => purchase_order))];
  const orders = [];
  for (let i = 0; i < ids.length; i += 100)
    orders.push(...(await ctx.api.object('erp_purchase_order').find({ where: { id: { $in: ids.slice(i, i + 100) }, status: { $ne: 'cancelled' } }, limit: 100 })));
  const title = ({ operation_number, name }) => operation_number + ' ' + name;
  const refuse = (reason, params) => { throw { code: 'OUTSIDE_WORK_IS_NAMED', ...(reason ? { reason } : {}), params: { document: order.order_number, ...params } }; };
  if (orders.length) refuse(operation ? undefined : 'order', { ...(operation ? { operation: title(operation) } : {}), purchase_orders: named(orders.map(({ order_number }) => order_number)) });
  const issues = await ctx.api.object('erp_material_issue').find({ where: naming, limit: 1000 });
  if (issues.length) refuse('issues', { operation: title(operations.find(({ id }) => id === issues[0].work_order_operation)), issues: named(issues.map(({ issue_number }) => issue_number)) });
  for (const { id } of lines.sort((a, b) => (a.id < b.id ? -1 : 1))) await ctx.api.object('erp_purchase_order_line').update({ id, work_order_operation: null });
};
`;

/** Rule 278, for Finish and Cancel of a work order: the numbers of purchase orders that have something open for it, sorted. They are named and not changed. */
export const OPEN_OUTSIDE_ORDERS = `
const openOutsideOrders = async (work_order) => {
  const operations = await ctx.api.object('erp_work_order_operation').find({ where: { work_order, service: { $ne: null } }, fields: ['id'], limit: 500 });
  if (!operations.length) return [];
  const lines = await ctx.api.object('erp_purchase_order_line').find({
    where: { work_order_operation: { $in: operations.map(({ id }) => id) }, open_quantity: { $gt: 0 } }, fields: ['id', 'purchase_order'], limit: 5000,
  });
  return [...(await byId('erp_purchase_order', lines.map(({ purchase_order }) => purchase_order), ['order_number'])).values()].map(({ order_number }) => order_number).sort();
};
`;
