import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { DRAFT_ORDERS } from '../posting/draft-orders.js';
import { LISTED } from '../posting/low-levels.js';
import { PRICING } from '../posting/pricing.js';
import { QUANTITIES } from '../posting/quantities.js';
import { REFUSE_ALL, refusals } from '../posting/refusals.js';
import { READING, REQUESTED } from '../posting/requests.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/**
 * Rule 47 on ticked lines of requests: draft purchase orders for what is open, one for each supplier.
 *
 * The requests are taken first. So of two who order the same line the second waits and finds the draft of the first, and *Withdraw* finds the draft or is
 * found by it. What a draft holds is what Confirm would make of its line now. A line that was confirmed, also on an order that was reopened, is in
 * *ordered* already.
 */
const ORDER = `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('erp_keep_purchase_orders')) throw { code: 'NOT_ALLOWED' };

return ctx.api.transaction(async () => {
  const { lines, requests } = await takeRequestLines(ticked);
  if (lines.size !== new Set(ticked).size) throw { code: 'DOCUMENT_NOT_FOUND' };
  const requestOf = (line) => requests.get(line.purchase_request);
  const picked = [...lines.values()].sort((a, b) => compare(requestOf(a).request_number, requestOf(b).request_number) || a.line_number - b.line_number);
  const chosen = await chosenSupplier(input.supplier, requestOf(picked[0]).organization_id);
  const items = await byId('erp_item', picked.map((line) => line.item));
  const units = await unitsOf([...items.keys()]);
  const suppliers = chosen ? new Map([[chosen.id, chosen]]) : await byId('erp_supplier', [...items.values()].map((item) => item.preferred_supplier));

  const naming = [];
  for (const some of inChunks([...lines.keys()], 100))
    for (let page; !page || page.length === 1000; naming.push(...page))
      page = await ctx.api.object('erp_purchase_order_line').find({
        where: {
          purchase_request_line: { $in: some }, purchase_order: { status: 'draft' }, confirmed: { $ne: true }, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}),
        },
        orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
        fields: ['id', 'line_number', 'item', 'quantity', 'unit', 'purchase_order', 'purchase_request_line'],
      });
  const orders = await byId('erp_purchase_order', naming.map((line) => line.purchase_order));
  const held = new Map();
  for (const line of naming) {
    // Of another item only until Confirm, which refuses it.
    const item = items.get(line.item) ?? (await byId('erp_item', [line.item])).get(line.item);
    const unit = units.get(line.item + '|' + line.unit) ?? (await unitsOf([line.item])).get(line.item + '|' + line.unit);
    const { base_quantity } = baseQuantity(line, item, unit);
    if (!base_quantity) continue;
    const { quantity, drafts } = held.get(line.purchase_request_line) ?? { quantity: 0, drafts: [] };
    held.set(line.purchase_request_line, { quantity: quantity + whole(base_quantity), drafts: [...drafts, orders.get(line.purchase_order).order_number] });
  }

  /** Rule 36 with Submit in place of Confirm: in the unit of the line if that comes out exactly and holds what it held then, else in the base unit. */
  const inUnitOfLine = (line, item, quantity) => {
    const base = { quantity: fromWhole(quantity), unit: item.base_unit, base_units_per_unit: 1 };
    const each = whole(line.base_units_per_unit);
    const unit = units.get(item.id + '|' + line.unit);
    if (line.unit === item.base_unit || !unit || whole(unit.base_units_per_unit) !== each) return base;
    const asked = { unit: line.unit, base_units_per_unit: line.base_units_per_unit };
    if (quantity === whole(line.base_quantity)) return { ...asked, quantity: Number(line.quantity) };
    const count = BigInt(quantity) * 100000n;
    return count % BigInt(each) === 0n ? { ...asked, quantity: fromWhole(Number(count / BigInt(each))) } : base;
  };

  const left = { not_open: [], no_item: [], drafts: [], no_warehouse: [], no_supplier: [] };
  const bySupplier = new Map();
  for (const line of picked) {
    const item = items.get(line.item);
    const { request_number, status } = requestOf(line);
    const line_name = request_number + ' · ' + line.line_number + (item ? ' ' + item.code : '');
    const leave = (why, drafts = []) => left[why].push({ line: line_name, drafts: [...new Set(drafts)].sort(compare) });
    if (status !== 'submitted') { leave('not_open'); continue; }
    if (!item || line.base_quantity == null) { leave('no_item'); continue; }
    const { quantity: there, drafts } = held.get(line.id) ?? { quantity: 0, drafts: [] };
    const quantity = whole(line.open_quantity) - there;
    if (quantity <= 0) { leave(drafts.length ? 'drafts' : 'not_open', drafts); continue; }
    if (item.kind !== 'service' && !line.warehouse) { leave('no_warehouse'); continue; }
    const supplier = chosen ? chosen.id : item.preferred_supplier;
    if (!isActive(suppliers.get(supplier))) { leave('no_supplier'); continue; }
    bySupplier.set(supplier, [...(bySupplier.get(supplier) ?? []), {
      item: item.id, warehouse: line.warehouse || null, base_unit: item.base_unit, purchase_request_line: line.id, sales_order_line: line.sales_order_line || null,
      work_order_material: line.work_order_material || null,
      ...inUnitOfLine(line, item, quantity),
    }]);
  }
  const lineNames = (some) => (some.length ? listed(some.map(({ line }) => line)) : undefined);
  if (!bySupplier.size) {
    const found = Object.keys(left).filter((why) => left[why].length)
      .map((why) => ({ reason: why, params: { items: lineNames(left[why]), ...(why === 'drafts' ? { drafts: allDrafts(left.drafts) } : {}) } }));
    refuseAll('NOTHING_TO_ORDER', found, {}, null);
  }
  return {
    made: await makeOrders(bySupplier, suppliers),
    on_drafts: left.drafts.length ? left.drafts.map(({ line, drafts }) => ({ line, drafts: drafts.join(', ') })) : undefined,
    no_supplier: lineNames(left.no_supplier),
    no_warehouse: lineNames(left.no_warehouse),
    no_item: lineNames(left.no_item),
    not_open: lineNames(left.not_open),
  };
}, { require: true });
`;

/** Rule 47 on request lines. Runs once for all ticked lines: the view *To Order* names it (`bulkActionDefs`). */
export const OrderRequested = defineAction({
  name: 'erp_order_requested',
  label: 'Order',
  objectName: 'erp_purchase_request_line',
  icon: 'shopping-cart',
  type: 'script',
  order: 1,
  ...TICKED_ROWS,
  visible: P`record.open_quantity != null && record.open_quantity > 0`,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Makes draft purchase orders of what is still open, one for each supplier. What drafts already ask for is not ordered again.',
  submitText: 'Order',
  params: [
    { name: 'supplier', label: 'Supplier', type: 'lookup', reference: 'erp_supplier', helpText: 'Leave empty to order each item from its preferred supplier.' },
  ],
  // A dialog and no message, as on reorder levels: order-low-stock.action.ts.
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
        columns: [{ path: 'line', label: 'Request Line' }, { path: 'drafts', label: 'Drafts' }],
      },
      { path: 'no_supplier', label: 'Not Ordered: No Active Preferred Supplier', format: 'text' },
      { path: 'no_warehouse', label: 'Not Ordered: No Warehouse. Set One on the Line', format: 'text' },
      { path: 'no_item', label: 'Not Ordered: No Item Yet. Set One on the Line', format: 'text' },
      { path: 'not_open', label: 'Not Ordered: Nothing Open', format: 'text' },
    ],
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NOTHING_TO_ORDER'),
  body: {
    language: 'js',
    source: QUANTITIES + REFUSE_ALL + READING + REQUESTED + LISTED + PRICING + DRAFT_ORDERS + ORDER,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30_000,
  },
});
