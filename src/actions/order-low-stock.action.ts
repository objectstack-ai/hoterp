import { defineAction } from '@objectstack/spec/ui';
import { DAYS } from '../posting/days.js';
import { PRICING } from '../posting/pricing.js';
import { PROJECTED } from '../posting/projected.js';
import { QUANTITIES } from '../posting/quantities.js';
import { REFUSE_ALL, refusals } from '../posting/refusals.js';
import { SUMS_BY_PLACE } from '../posting/reserved.js';
import { SUPPLIER_CODES } from '../posting/supplier-codes.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/**
 * Rule 47 on reorder levels: draft purchase orders for what is low now, one for each supplier. What the last hourly check found is not looked at.
 *
 * The levels are taken first, by a write that changes nothing (*Order of writes*). So of two people who press at once the second waits, then finds the
 * draft of the first. Taking them in the order of their ids keeps two who ticked the same levels from blocking each other.
 *
 * What a draft asks for is what Confirm would make of its line now: rule 2 with what the unit holds today, and nothing for a line that Confirm would refuse.
 * On a draft that was confirmed before, what it asks for is open and so in *projected* already.
 *
 * The lines pass their hook by. So this gives them what the hook does: number, base unit, price, amount and what the supplier calls the item, and the
 * order its total and last line number. The order itself goes through its hook, which fills in the currency.
 */
const ORDER = `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('erp_keep_purchase_orders')) throw { code: 'NOT_ALLOWED' };
const MOST_LINES = 500;
const Level = ctx.api.object('erp_reorder_level');
const Order = ctx.api.object('erp_purchase_order');
const Line = ctx.api.object('erp_purchase_order_line');
const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const byId = async (object, ids) => {
  const found = new Map();
  for (const some of inChunks([...new Set(ids.filter(Boolean))], 500))
    for (const record of await ctx.api.object(object).find({ where: { id: { $in: some } }, limit: 500 })) found.set(record.id, record);
  return found;
};
/** By UTF-16 code unit, never by the collation of the database. */
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const today = (await dayWhereTheCompanyIs())(new Date());

const takeLevels = async () => {
  const ids = [...new Set(ticked)].sort(compare);
  const found = await byId('erp_reorder_level', ids);
  for (const id of ids) {
    for (let tries = 1; ; tries++) {
      const level = tries === 1 ? found.get(id) : await Level.findOne({ where: { id } });
      if (!level) throw { code: 'DOCUMENT_NOT_FOUND' };
      if ((await Level.update({ target: level.target }, { multi: true, where: { id, target: level.target } })) === 1) break;
      if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: level.name } };
    }
  }
  // Read again: somebody may have changed one while this waited.
  return [...(await byId('erp_reorder_level', ids)).values()];
};

/** By place, what the lines of orders that were never confirmed ask for, and on which orders. */
const askedByDrafts = async (places, items) => {
  const asked = new Map();
  const lines = [];
  const oneOf = (values) => ({ $in: [...new Set(values)] });
  for (const some of inChunks(places, 100)) {
    const where = {
      item: oneOf(some.map(({ item }) => item)), warehouse: oneOf(some.map(({ warehouse }) => warehouse)), purchase_order: { status: 'draft', first_confirmed_at: null },
    };
    const wanted = new Set(some.map(placeOf));
    for (let last = ''; ; ) {
      const page = await Line.find({
        where: { ...where, id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
        fields: ['id', 'line_number', 'item', 'warehouse', 'quantity', 'unit', 'purchase_order'],
      });
      lines.push(...page.filter((line) => wanted.has(placeOf(line))));
      if (page.length < 1000) break;
      last = page[page.length - 1].id;
    }
  }
  const units = new Map();
  const inOtherUnits = new Set(lines.filter((line) => line.unit !== items.get(line.item).base_unit).map((line) => line.item));
  for (const some of inChunks([...inOtherUnits], 100))
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);
  const orders = await byId('erp_purchase_order', lines.map((line) => line.purchase_order));
  for (const line of lines) {
    const { base_quantity } = baseQuantity(line, items.get(line.item), units.get(line.item + '|' + line.unit));
    if (!base_quantity) continue;
    const place = placeOf(line);
    if (!asked.has(place)) asked.set(place, { quantity: 0, drafts: new Set() });
    asked.get(place).quantity += whole(base_quantity);
    asked.get(place).drafts.add(orders.get(line.purchase_order).order_number);
  }
  return asked;
};

return ctx.api.transaction(async () => {
  const levels = await takeLevels();
  const chosen = input.supplier ? await ctx.api.object('erp_supplier').findOne({ where: { id: input.supplier } }) : null;
  if (input.supplier && (!chosen || chosen.organization_id !== levels[0].organization_id)) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (chosen && chosen.active === false) throw { code: 'NOTHING_TO_ORDER', reason: 'supplier_inactive', params: { supplier: chosen.code } };

  const items = await byId('erp_item', levels.map((level) => level.item));
  const warehouses = await byId('erp_warehouse', levels.map((level) => level.warehouse));
  const suppliers = chosen ? new Map([[chosen.id, chosen]]) : await byId('erp_supplier', [...items.values()].map((item) => item.preferred_supplier));
  levels.sort((a, b) => compare(items.get(a.item).code, items.get(b.item).code) || compare(warehouses.get(a.warehouse).code, warehouses.get(b.warehouse).code));

  // In this order: a draft that is confirmed between the two counts twice, and is not ordered again.
  const asked = await askedByDrafts(levels, items);
  const stock = await projectedIn(levels, today);
  const [notLow, onDrafts, noSupplier] = [[], [], []];
  const bySupplier = new Map();
  for (const level of levels) {
    const item = items.get(level.item);
    const warehouse = warehouses.get(level.warehouse);
    const place = { item: item.code, warehouse: warehouse.code };
    const suggested = item.active === false || warehouse.active === false ? null : suggestedBy(level, stock.get(placeOf(level)).projected);
    if (suggested === null) {
      notLow.push(place);
      continue;
    }
    const { quantity: there, drafts } = asked.get(placeOf(level)) ?? { quantity: 0, drafts: [] };
    // Up to the item's decimals: a target of 100.5 pieces is reached with 101, and Confirm refuses half a piece.
    const smallest = 10 ** (5 - Number(item.decimals));
    const quantity = Math.ceil((suggested - there) / smallest) * smallest;
    const supplier = chosen ? chosen.id : item.preferred_supplier;
    if (quantity <= 0) {
      onDrafts.push({ ...place, drafts: [...drafts].sort(compare) });
    } else if (!supplier || !suppliers.has(supplier) || suppliers.get(supplier).active === false) noSupplier.push(place);
    else bySupplier.set(supplier, [...(bySupplier.get(supplier) ?? []), {
      item: level.item, warehouse: level.warehouse, quantity: fromWhole(quantity), unit: item.base_unit, base_unit: item.base_unit, discount: 0,
    }]);
  }

  const listed = (names) => names.slice(0, 20).join(', ') + (names.length > 20 ? ' (+' + (names.length - 20) + ')' : '');
  const named = (places) => (places.length ? listed(places.map(({ item, warehouse }) => item + ' @ ' + warehouse)) : undefined);
  if (!bySupplier.size) {
    const found = [];
    if (notLow.length) found.push({ reason: 'not_low', params: { items: named(notLow) } });
    if (onDrafts.length) found.push({ reason: 'drafts', params: { items: named(onDrafts), drafts: listed([...new Set(onDrafts.flatMap(({ drafts }) => drafts))].sort(compare)) } });
    if (noSupplier.length) found.push({ reason: 'no_supplier', params: { items: named(noSupplier) } });
    refuseAll('NOTHING_TO_ORDER', found, {}, null);
  }

  const made = [];
  for (const [supplier, all] of [...bySupplier].sort(([a], [b]) => compare(suppliers.get(a).code, suppliers.get(b).code))) {
    for (const lines of inChunks(all, MOST_LINES)) {
      const { id } = await Order.insert({ supplier, last_line_number: lines.length });
      const order = await Order.findOne({ where: { id } });
      const prices = await findPrices('erp_purchase_order', order, lines.map((line) => ({ ...line, base_units_per_unit: 1 })));
      const codes = await supplierCodes(supplier, lines.map((line) => line.item));
      const priced = lines.map((line, i) => ({
        ...line, purchase_order: id, line_number: i + 1, supplier_code: codes.get(line.item) ?? null,
        price: prices[i], amount: amountOf({ ...line, price: prices[i] }, order.currency),
      }));
      for (const some of inChunks(priced, 100)) await Line.insert(some);
      await Order.update({ id, total: totalOf(priced.map(({ amount }) => amount), order.currency) });
      made.push({ order: order.order_number, supplier: suppliers.get(supplier).name, lines: String(lines.length) });
    }
  }
  return {
    made,
    on_drafts: onDrafts.length ? onDrafts.map(({ drafts, ...place }) => ({ ...place, drafts: drafts.join(', ') })) : undefined,
    no_supplier: named(noSupplier),
    not_low: named(notLow),
  };
}, { require: true });
`;

/** Runs once for all ticked levels: the views of the reorder levels name it (`bulkActionDefs`). */
export const OrderLowStock = defineAction({
  name: 'erp_order_low_stock',
  label: 'Order',
  objectName: 'erp_reorder_level',
  icon: 'shopping-cart',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Makes draft purchase orders for what is low now, one for each supplier. What drafts already ask for is not ordered again.',
  submitText: 'Order',
  params: [
    { name: 'supplier', label: 'Supplier', type: 'lookup', reference: 'erp_supplier', helpText: 'Leave empty to order each item from its preferred supplier.' },
  ],
  // A dialog and no message: 19.0.0 shows no message of an action that runs once for several ticked rows. A part that is not in the answer is not shown.
  resultDialog: {
    title: 'Draft Purchase Orders',
    description: 'Check them under Purchase Orders, then confirm them.',
    acknowledge: 'Close',
    fields: [
      { path: 'made', format: 'table', columns: [{ path: 'order', label: 'Order' }, { path: 'supplier', label: 'Supplier' }, { path: 'lines', label: 'Lines' }] },
      {
        path: 'on_drafts',
        label: 'Not Ordered Again: Drafts Already Ask for It',
        format: 'table',
        columns: [{ path: 'item', label: 'Item' }, { path: 'warehouse', label: 'Warehouse' }, { path: 'drafts', label: 'Drafts' }],
      },
      { path: 'no_supplier', label: 'Not Ordered: No Active Preferred Supplier', format: 'text' },
      { path: 'not_low', label: 'Not Ordered: Not Low', format: 'text' },
    ],
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NOTHING_TO_ORDER'),
  body: {
    language: 'js',
    source: QUANTITIES + DAYS + REFUSE_ALL + SUMS_BY_PLACE + PROJECTED + PRICING + SUPPLIER_CODES + ORDER,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30_000,
  },
});
