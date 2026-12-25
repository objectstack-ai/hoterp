import { outsideOnOrder, SUPPLIERS_NOW } from '../outside/operations.js';
import { NAMED_OPERATIONS } from '../outside/ordering.js';
import { serviceNamed, TAKEN_BY_HAND } from '../outside/sending.js';
import { QUANTITIES } from '../posting/quantities.js';
import { NAMING_MATERIALS, RING } from './made-for.js';
import { OPERATION_PLAN } from '../quality/workshop/plan-of-operation.js';
import { ORDER_NUMBERS } from './order-numbers.js';

/**
 * What the hooks of a work order do besides rule 8: rules 104, 105 and 107 of docs/stages/04/design.md. Source texts, because a body cannot import. They go
 * behind `draftOnly` and `lineOfDraft` (src/posting/drafts.ts), and use what those leave. ⛔ Never copy them by hand.
 *
 * They check what a person saves, also by an import. An action writes what it has worked out by itself, and what is seeded comes with its numbers.
 */

/**
 * `deleteLines(order)` deletes the materials and operations of a draft, and `passLines(order)` only lets the platform delete them. The hooks of the lines would
 * run a sandbox for each of up to 250 lines, for nothing: the order is held already. So their conditions in src/hooks/work-order.hook.ts pass by a material without
 * a line number and an operation without a product, two fields that no person can write.
 */
export const DELETE_LINES = `
const passLines = async (work_order) => {
  await ctx.api.object('erp_work_order_material').update({ line_number: null }, { multi: true, where: { work_order } });
  await ctx.api.object('erp_work_order_operation').update({ product: null }, { multi: true, where: { work_order } });
};
const deleteLines = async (work_order) => {
  await passLines(work_order);
  // Materials first: they name operations.
  for (const object of ['erp_work_order_material', 'erp_work_order_operation']) await ctx.api.object(object).delete({ multi: true, where: { work_order } });
};
`;

/**
 * In front of `draftOnly(WORK_ORDER)` and of `lineOfDraft(WORK_ORDER_MATERIALS)`, which take the order: a person deletes a draft order or one of its materials, and
 * what names those is taken first (*Order of writes*). Behind them `loseLinks` empties the links. A hook cannot start over, so somebody who has named a material in
 * between makes the user try again.
 */
const namedAreHeld = (materials: string, own: string) => `${NAMING_MATERIALS}
      const deletedMaterials = ctx.event === 'beforeDelete' && ctx.user && !ctx.session?.isSystem && !ctx.referentialFieldClear ? ${materials} : [];
      if (deletedMaterials.length) await holdNaming(deletedMaterials, ${own});
      const loseLinks = async (document) => { if (deletedMaterials.length && !(await emptyNaming(deletedMaterials))) throw { code: 'DOCUMENT_BUSY', params: { document } }; };
`;
export const beforeOrderTaken = namedAreHeld(
  "(await ctx.api.object('erp_work_order_material').find({ where: { work_order: ctx.previous.id }, fields: ['id'], limit: 1000 })).map((material) => material.id)", 'ctx.previous.id',
);
export const beforeMaterialTaken = namedAreHeld('[ctx.previous.id]', 'ctx.previous.work_order');

/**
 * Behind `draftOnly(WORK_ORDER)`: the product's base unit, and which bill (104). An order that was released once is not deleted, by a person. And what it is made
 * for (126): something of the same item, and not in a ring.
 *
 * What the lines keep of the order follows here: *planned* and the planned minutes when the quantity changes (105), and the due date by which *To Do* sorts the
 * operations. ⛔ Not after the save: there the order as it was is `ctx.previous`, read before the wait for somebody else who saved the same order.
 */
export const orderAsSaved = `${QUANTITIES}${ORDER_NUMBERS}${DELETE_LINES}${NAMED_OPERATIONS}${RING}
      if (ctx.event === 'beforeDelete') {
        if (ctx.user && !ctx.session?.isSystem && before.first_released_at) throw { code: 'WORK_ORDER_WAS_RELEASED', params: { document: before.order_number } };
        await refuseNamedOperations(before);
        await loseLinks(before.order_number);
        await passLines(before.id);
        return;
      }
      const order = { ...before, ...ctx.input };
      const codeOf = async (item) => (await ctx.api.object('erp_item').findOne({ where: { id: item } }))?.code;
      const product = order.product && (await ctx.api.object('erp_item').findOne({ where: { id: order.product } }));
      if (product) ctx.input.base_unit = product.base_unit; // the platform refuses an item that does not exist
      if (!ctx.user || ctx.session?.isSystem) return;
      const changed = (field) => ctx.input[field] !== undefined && (ctx.input[field] || null) !== (before?.[field] || null);

      if (id && changed('product')) throw { code: 'WORK_ORDER_KEEPS_PRODUCT', ...(before.first_released_at ? { reason: 'released' } : {}), params: { document: before.order_number } };
      if (id && before.first_released_at && changed('bill')) throw { code: 'WORK_ORDER_KEEPS_PRODUCT', reason: 'bill', params: { document: before.order_number } };
      const Bill = ctx.api.object('erp_bill_of_materials');
      // A new order that says nothing takes the active bill. One that says null is made without a bill.
      if (!id && order.bill === undefined && product) ctx.input.bill = order.bill = (await Bill.findOne({ where: { item: order.product, status: 'active' } }))?.id ?? null;
      if (order.bill && (!id || changed('bill'))) {
        const bill = await Bill.findOne({ where: { id: order.bill } }); // the platform refuses one that does not exist
        const params = bill && { item: await codeOf(bill.item), version: String(bill.version) };
        if (bill && bill.item !== order.product) throw { code: 'BILL_NOT_USABLE', reason: 'other_item', params: { ...params, product: product ? product.code : '' } };
        if (bill && bill.status === 'draft') throw { code: 'BILL_NOT_USABLE', params };
        // What another bill makes counts from Load Bill on. A percentage that is entered stays, also 0.
        if (bill && !id) Object.assign(ctx.input, { bill_makes: bill.makes, may_exceed_percent: ctx.input.may_exceed_percent ?? bill.may_exceed_percent });
      }
      if (id ? ctx.input.may_exceed_percent === null : ctx.input.may_exceed_percent == null) ctx.input.may_exceed_percent = 0;

      const links = Object.fromEntries(['sales_order_line', 'work_order_material'].filter(changed).map((field) => [field, ctx.input[field]]));
      const other = product && (await forAnotherItem({ ...links, product: order.product }));
      if (other) throw { code: 'MADE_FOR_ANOTHER_ITEM', params: { item: product.code, order: other.order_number, order_line: other.line, other_item: other.item } };
      const ring = id && changed('work_order_material') && (await ringOf(order));
      if (ring) throw { code: 'MADE_IN_A_RING', ...(ring.length > 1 ? {} : { reason: 'own' }), params: { document: before.order_number, orders: ring.join(', ') } };

      if (id && before.first_released_at) {
        // 106: refused when it is entered, because Release accepts a warehouse that was made inactive only later.
        for (const field of ['material_warehouse', 'product_warehouse']) {
          const warehouse = changed(field) && ctx.input[field] && (await ctx.api.object('erp_warehouse').findOne({ where: { id: ctx.input[field] } }));
          if (warehouse && warehouse.active === false) throw { code: 'WAREHOUSE_INACTIVE', params: { warehouse: warehouse.code } };
        }
        // 115: Release then looks at every operation again, also when the old number has been put back.
        if (['quantity', 'may_exceed_percent'].some((field) => ctx.input[field] !== undefined && Number(ctx.input[field]) !== Number(before[field]))) ctx.input.changed_since_release = true;
      }
      if (!id) return;

      const dayOnly = (date) => (date ? String(date).slice(0, 10) : null);
      const Material = ctx.api.object('erp_work_order_material');
      const Operation = ctx.api.object('erp_work_order_operation');
      // A date or a quantity that is none the platform refuses after this.
      const due_on = dayOnly(order.due_on);
      if (due_on !== dayOnly(before.due_on) && (due_on === null || /^\\d{4}-\\d{2}-\\d{2}$/.test(due_on))) await Operation.update({ due_on }, { multi: true, where: { work_order: id } });
      if (!(Number(order.quantity) >= 0) || whole(order.quantity) === whole(before.quantity)) return;
      const materials = await Material.find({ where: { work_order: id }, limit: 1000 });
      const decimals = new Map();
      const ids = [...new Set(materials.map(({ item }) => item))];
      for (let i = 0; i < ids.length; i += 100)
        for (const item of await ctx.api.object('erp_item').find({ where: { id: { $in: ids.slice(i, i + 100) } }, limit: 100 })) decimals.set(item.id, item.decimals);
      for (const material of materials) {
        const planned_quantity = plannedOf(material, order, decimals.get(material.item));
        if (planned_quantity !== Number(material.planned_quantity)) await Material.update({ id: material.id, planned_quantity });
      }
      const operations = await Operation.find({ where: { work_order: id }, limit: 500 });
      for (const operation of operations) {
        const changes = {};
        const planned_minutes = plannedMinutesOf(operation, order);
        if (planned_minutes !== Number(operation.planned_minutes)) changes.planned_minutes = planned_minutes;
        // Outside work that was ordered before the order was released: rule 278 of docs/stages/05/design.md.
        const not_needed = operation.service ? notNeededOf(operation, order, reportedOf(operations)) : 0;
        if (not_needed !== whole(operation.not_needed_quantity || 0)) changes.not_needed_quantity = fromWhole(not_needed);
        if (Object.keys(changes).length) await Operation.update({ id: operation.id, ...changes });
      }
`;

/**
 * Behind `QUANTITIES` and `ORDER_NUMBERS`: the operations and materials that a new order gets, those of a bill or of another order. They come with their numbers,
 * with what is planned and with the product, so that the hooks of the lines pass them by.
 *
 * - `linesOfBill(bill)`: the operations and lines of a bill, as `fillOrders` takes them. `linesOfBills(ids)` has those of several, by the id of the bill.
 * - `fillOrders([{ order, operations, materials }])`: writes them to orders that have none, and gives the materials the numbers from 1 on. An order that comes with
 *   its `last_line_number` is not written again. ⛔ Never one call for each order: 500 orders in one action have 30 seconds.
 */
export const FILL_ORDER = `${SUPPLIERS_NOW}
const linesOfBills = async (bills) => {
  const lines = new Map(bills.map((bill) => [bill, { operations: [], materials: [] }]));
  const parts = [['erp_bill_of_materials_operation', 'operation_number', 'operations'], ['erp_bill_of_materials_line', 'line_number', 'materials']];
  for (let i = 0; i < bills.length; i += 10)
    for (const [object, field, part] of parts)
      for (const row of await ctx.api.object(object).find({ where: { bill: { $in: bills.slice(i, i + 10) } }, orderBy: [{ field, order: 'asc' }], limit: 5000 }))
        // The first Activate of a version has written the base quantity, whatever a unit holds since (rule 102).
        lines.get(row.bill)[part].push(part === 'operations' ? { ...row, bill_operation: row.id } : row);
  return lines;
};
const linesOfBill = async (bill) => (await linesOfBills([bill])).get(bill);
const fillOrders = async (orders) => {
  const inPages = async (object, rows) => {
    const saved = [];
    for (let i = 0; i < rows.length; i += 100) saved.push(...(await ctx.api.object(object).insert(rows.slice(i, i + 100))));
    return saved;
  };
  const items = new Map();
  const ids = [...new Set(orders.flatMap(({ materials }) => materials.map(({ item }) => item)))];
  for (let i = 0; i < ids.length; i += 100)
    for (const item of await ctx.api.object('erp_item').find({ where: { id: { $in: ids.slice(i, i + 100) } }, limit: 100 })) items.set(item.id, item);
  const suppliers = await suppliersNow(orders.flatMap(({ operations }) => operations));
  const steps = orders.flatMap(({ order, operations }) => operations.map(({ operation_number, name, work_center, setup_minutes, minutes, reported, plan, instructions, bill_operation, service }) => {
    const { supplier, supplier_name } = (service && suppliers.get(work_center)) || { supplier: null, supplier_name: null };
    const operation = { operation_number, name, work_center, setup_minutes, minutes, reported, plan, instructions, bill_operation, service, supplier, supplier_name };
    return { ...operation, work_order: order.id, product: order.product, base_unit: order.base_unit, due_on: order.due_on ?? null, planned_minutes: plannedMinutesOf(operation, order) };
  }));
  // By the operation it was copied from, not by its number: two operations of a draft may have the same one. The platform answers with the rows in the order they were given.
  const copies = new Map();
  const saved = await inPages('erp_work_order_operation', steps);
  orders.flatMap(({ order, operations }) => operations.map(({ id }) => order.id + '|' + id)).forEach((original, i) => copies.set(original, saved[i].id));
  await inPages('erp_work_order_material', orders.flatMap(({ order, materials }) => materials.map(({ item, base_quantity, waste_percent, how_taken, operation, warehouse }, i) => {
    const { base_unit, decimals, batch_tracked } = items.get(item);
    return {
      work_order: order.id, line_number: i + 1, item, base_quantity, base_unit, waste_percent: waste_percent || 0, how_taken: how_taken || (batch_tracked ? 'by_hand' : 'when_reported'),
      operation: operation ? copies.get(order.id + '|' + operation) : null, warehouse: warehouse || order.material_warehouse || null,
      planned_quantity: plannedOf({ base_quantity, waste_percent }, order, decimals),
    };
  })));
  for (const { order, materials } of orders)
    if (Number(order.last_line_number || 0) !== materials.length) await ctx.api.object('erp_work_order').update({ id: order.id, last_line_number: materials.length });
};
`;

/** After a new order was saved: the materials and operations of its bill (104). An action that makes an order gives it its materials by itself. Where it
 * says how many, neither this hook nor the one before the save runs: src/hooks/work-order.hook.ts. */
export const afterOrderSaved = `${QUANTITIES}${ORDER_NUMBERS}${FILL_ORDER}
      const order = await ctx.api.object('erp_work_order').findOne({ where: { id: ctx.result.id } });
      if (order.bill && ctx.user && !ctx.session?.isSystem) await fillOrders([{ order, ...(await linesOfBill(order.bill)) }]);
`;

/**
 * Behind `lineOfDraft(WORK_ORDER_MATERIALS)`: the item's base unit, the order's warehouse for a material that names none, how it is taken when it does not say
 * (101), what is planned (105), and what stays on a material that was released or that a document names (107).
 *
 * What a reopened order still needs and owes follows the operation of the material and how it is taken, so a change of those is worked out at once.
 */
export const materialAsSaved = `${QUANTITIES}${ORDER_NUMBERS}${TAKEN_BY_HAND}
      const order = id && (await ctx.api.object('erp_work_order').findOne({ where: { id } }));
      const item = line.item && (await ctx.api.object('erp_item').findOne({ where: { id: line.item } }));
      if (ctx.event !== 'beforeDelete') {
        if (item) ctx.input.base_unit = line.base_unit = item.base_unit;
        if (!line.warehouse && order?.material_warehouse) ctx.input.warehouse = line.warehouse = order.material_warehouse;
      }
      if (!byPerson || !order || !item) return; // the platform refuses a material without an order or an item

      const released = Boolean(order.first_released_at);
      const refuse = async (code, reason) => {
        const { code: named } = await ctx.api.object('erp_item').findOne({ where: { id: before.item } });
        throw { code, ...(reason ? { reason } : {}), params: { document: order.order_number, line: String(before.line_number), item: named } };
      };
      /** Whether a line of an issue or a return names it, or a row of the ledger that a report wrote, whatever has become of that document. */
      const named = async () => {
        if (await ctx.api.object('erp_material_issue_line').findOne({ where: { material: before.id }, fields: ['id'] })) return true;
        const reports = await ctx.api.object('erp_production_report').find({ where: { work_order: id, status: { $ne: 'draft' } }, fields: ['id'], limit: 10000 });
        for (let i = 0; i < reports.length; i += 100) {
          const source_record = { $in: reports.slice(i, i + 100).map((report) => report.id) };
          if (await ctx.api.object('erp_stock_ledger').findOne({ where: { source_object: 'erp_production_report', source_record, source_line: before.id }, fields: ['id'] })) return true;
        }
        return false;
      };
      if (ctx.event === 'beforeDelete') {
        if (released && (await named())) await refuse('MATERIAL_STAYS', 'named');
        await loseLinks(order.order_number);
        return;
      }

      const params = { line: String(line.line_number), item: item.code };
      const decimals = Number(item.decimals);
      const quantity = whole(line.base_quantity);
      if (quantity % 10 ** (5 - decimals) !== 0)
        throw { code: 'TOO_MANY_DECIMALS', ...(decimals === 0 ? { reason: 'whole' } : {}), params: { ...params, quantity: String(fromWhole(quantity)), decimals: String(decimals) } };
      if (!line.how_taken)
        ctx.input.how_taken = line.how_taken = item.batch_tracked || (await takenByHand('erp_work_order_operation', line.operation)) ? 'by_hand' : 'when_reported';
      if (released && before) {
        if (before.released && (line.item !== before.item || line.warehouse !== before.warehouse)) await refuse('MATERIAL_STAYS');
        if (line.how_taken !== before.how_taken && (await named())) await refuse('MATERIAL_STAYS', 'how_taken');
      }
      if (released && line.warehouse && line.warehouse !== before?.warehouse) {
        const warehouse = await ctx.api.object('erp_warehouse').findOne({ where: { id: line.warehouse } });
        if (warehouse && warehouse.active === false) throw { code: 'WAREHOUSE_INACTIVE', params: { warehouse: warehouse.code } };
      }
      if (quantity >= 0) ctx.input.planned_quantity = plannedOf(line, order, decimals);
      if (released && before) {
        const operations = await ctx.api.object('erp_work_order_operation').find({ where: { work_order: id }, limit: 500 });
        const [{ id: _, ...numbers } = {}] = numbersOf({ order, operations, materials: [line], decimals: new Map([[line.item, decimals]]) }).materials;
        Object.assign(ctx.input, numbers);
      }
`;

/**
 * Behind `lineOfDraft(WORK_ORDER_OPERATIONS)`: what a list of operations shows of the order, what makes one an outside operation (271), its planned minutes (105), and what stays on an order that was
 * released: an operation that has reports, and the last one while pieces are reported (107).
 *
 * A plan that is set on an operation is an active one, and one that was not reported gets none once a later one has processed pieces (rules 201 and 211 of
 * docs/stages/06-quality/design.md). Another plan is no change that Release has to look at again.
 *
 * On such an order an operation that is added, deleted, or given another number or mark is kept in mind for Release (115), and what the materials still need and
 * owe is worked out again: one without an operation belongs to the first that is reported.
 */
export const operationAsSaved = `${QUANTITIES}${ORDER_NUMBERS}${NAMED_OPERATIONS}${OPERATION_PLAN}
      const order = id && (await ctx.api.object('erp_work_order').findOne({ where: { id } }));
      if (!order) return;
      const deleted = ctx.event === 'beforeDelete';
      // The hook of the order writes the new due date before the order has it.
      if (!deleted && (byPerson || !ctx.previous)) Object.assign(ctx.input, { product: order.product, base_unit: order.base_unit, due_on: order.due_on ?? null });
      if (!byPerson) return;
      if (deleted) await refuseNamedOperations(order, before);
${outsideOnOrder}${serviceNamed('erp_work_order_material')}
      if (!deleted && Number(line.setup_minutes || 0) >= 0 && Number(line.minutes || 0) >= 0) ctx.input.planned_minutes = plannedMinutesOf(line, order);
      if (!order.first_released_at) return;

      if (!deleted && line.work_center && line.work_center !== before?.work_center) {
        const center = await ctx.api.object('erp_work_center').findOne({ where: { id: line.work_center } });
        if (center && center.active === false) throw { code: 'WORK_CENTER_INACTIVE', params: { work_center: center.code } };
      }
      const renumbered = before && !deleted && Number(line.operation_number) !== Number(before.operation_number);
      const remarked = before && !deleted && Boolean(line.reported) !== Boolean(before.reported);
      const planned = getsPlan && !before?.reported;
      if (before && !deleted && !renumbered && !remarked && !planned) return;

      const Report = ctx.api.object('erp_production_report');
      const operations = await ctx.api.object('erp_work_order_operation').find({ where: { work_order: id }, orderBy: [{ field: 'operation_number', order: 'asc' }], limit: 500 });
      const titleOf = ({ operation_number, name }) => operation_number + ' ' + name;
      const refuse = (reason, operation, more = {}) => {
        throw { code: 'OPERATION_STAYS', ...(reason ? { reason } : {}), params: { document: order.order_number, operation: titleOf(operation), ...more } };
      };
      // Rule 211 of docs/stages/06-quality/design.md: with a plan it would become one that is reported, and would have passed on none of what lies behind it.
      const later = planned && operations.find((operation) => operation.id !== before?.id && Number(operation.operation_number) > Number(line.operation_number) && processedAt(operation) > 0);
      if (later) refuse('plan', line, { later: titleOf(later) });
      if (before && !deleted && !renumbered && !remarked) return;

      if (before && (deleted || (remarked && !line.reported)) && (await Report.findOne({ where: { operation: before.id }, fields: ['id'] }))) refuse(deleted ? undefined : 'reported', before);
      const last = operations[operations.length - 1];
      if (last && (await Report.findOne({ where: { work_order: id, status: 'posted' }, fields: ['id'] }))) {
        if (before && before.id === last.id) { if (deleted || renumbered) refuse('last', last); }
        else if (!deleted && (!before || renumbered) && Number(line.operation_number) >= Number(last.operation_number)) refuse('behind', last);
      }

      const others = operations.filter((operation) => operation.id !== before?.id);
      const materials = await ctx.api.object('erp_work_order_material').find({ where: { work_order: id }, limit: 1000 });
      const decimals = new Map();
      const ids = [...new Set(materials.map(({ item }) => item))];
      for (let i = 0; i < ids.length; i += 100)
        for (const item of await ctx.api.object('erp_item').find({ where: { id: { $in: ids.slice(i, i + 100) } }, limit: 100 })) decimals.set(item.id, item.decimals);
      // The numbers of the operations themselves stay: nothing is ready while the order is a draft.
      const numbers = numbersOf({ order, operations: deleted ? others : [...others, { good_quantity: 0, scrapped_quantity: 0, ...line }], materials, decimals });
      await writeNumbers(id, { order: { ...numbers.order, changed_since_release: true }, materials: numbers.materials });
`;
