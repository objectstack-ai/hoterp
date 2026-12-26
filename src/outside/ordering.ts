import { ORDER_NUMBERS } from '../production/order-numbers.js';
import type { RefusalCode } from '../posting/refusals.js';

/**
 * What the functions of src/logic/outside/ordering.ts refuse with, by who calls them. The hook of a purchase order line is still a source text, and so are the two pieces of it
 * that are here, with what they need. ⛔ `WRITE_ORDERED` and `WORK_TITLE` are there as functions too: test/shared-code.test.ts holds them together. The texts go with that hook.
 */

/** 'WO-000012, WO-000013', ten at most. For a refusal. */
const NAMED = `const named = (numbers) => { const all = [...new Set(numbers)].sort(); return all.slice(0, 10).join(', ') + (all.length > 10 ? ', …' : ''); };`;

/**
 * Behind `ORDER_NUMBERS`: `writeOrdered(order, operations, named, lines)`. *On order* and *expected on* of the operations of a work order whose ids are in `named`, from
 * the purchase order lines that name them, and what follows from both. It writes only what changes. *On order* moves nothing but *to order* and *not needed*, so nothing
 * else is taken from `numbersOf`, and the materials need not be read.
 */
export const WRITE_ORDERED = `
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
export const WORK_TITLE = `[work.order_number, step.operation_number + ' ' + step.name, code + ' ' + name].join(' · ')`;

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

/** Of Confirm, Reopen, Close and Cancel of a purchase order, and with card 9 of Post and Reverse of a receipt. */
export const ON_ORDER_REFUSALS = ['LINE_NOT_FOR_OPERATION', 'LINE_WAREHOUSE_MISSING', 'OUTSIDE_WORK_RECEIVED', 'DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY'] satisfies RefusalCode[];
/** Of Copy of a purchase order. */
export const COPIED_REFUSALS = ['ONLY_OUTSIDE_WORK'] satisfies RefusalCode[];
/** Of the hooks of a work order and its operations, and of *Load Bill of Materials*. */
export const NAMED_OPERATION_REFUSALS = ['OUTSIDE_WORK_IS_NAMED'] satisfies RefusalCode[];
/** Of the hooks in src/hooks/outside-work.hook.ts. */
export const USED_OUTSIDE_REFUSALS = ['USED_BY_OUTSIDE_WORK'] satisfies RefusalCode[];
