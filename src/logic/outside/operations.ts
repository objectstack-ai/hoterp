import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, LineHook, Row } from '../context.js';
import type { LineOfDraft } from '../drafts.js';
import { notNeededOf, processedAt, reportedOf } from '../production/order-numbers.js';
import { operationsOf, titleOf, type Operation, type WorkOrder } from '../production/work-orders.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { byId } from '../records.js';
import type { Finding } from '../refusals.js';

/**
 * Rule 271 of docs/stages/05/design.md: what makes an operation an outside one, on a bill of materials and on a work order.
 *
 * Part 5B has a file here for each card that changes the hooks and actions of the stages before: ordering.ts, sending.ts and receiving.ts. Every function is called from
 * where it belongs already, so a card writes in its own file and not in those.
 */
type Service = Pick<AppRecord<'erp_item'>, 'kind' | 'active' | 'base_unit' | 'decimals' | 'code'>;

/** For the hook of an operation of a bill. An outside operation is always a reported one, and its minutes are the supplier's: whatever was typed. */
export const outsideOnBill = (ctx: LineHook, line: Row) => {
  if (ctx.event !== 'beforeDelete' && line.service) Object.assign(ctx.input, { reported: true, setup_minutes: 0, minutes: 0 });
};

/**
 * For the hook of an operation of a work order, for what a person saves on the draft `order`. The same as on a bill, and the supplier: that of
 * the work center when service or work center are chosen, unless another one is entered in the same save. Without a service there is none.
 *
 * Service and supplier stay while a purchase order line for the operation has something open or stands on a draft, a reopened order included, and while pieces are at
 * the supplier. Confirm takes the work order that a line names (`takeOutside`), so what is confirmed in the same instant is seen here, or sees this.
 */
export const outsideOnOrder = async (ctx: LineHook, { line, before }: LineOfDraft, order: AppRecord<'erp_work_order'>) => {
  if (ctx.event === 'beforeDelete') return;
  const changes = (field: string) => (line[field] || null) !== (before?.[field] || null);
  const keep = (values: Record<string, unknown>) => { Object.assign(line, values); Object.assign(ctx.input, values); };
  if (!line.service) { if (line.supplier) keep({ supplier: null }); }
  else {
    keep({ reported: true, setup_minutes: 0, minutes: 0 });
    if (!changes('supplier') && (changes('service') || changes('work_center'))) {
      const center = line.work_center && (await ctx.api.object('erp_work_center').findOne({ where: { id: line.work_center } }));
      keep({ supplier: center?.supplier || null });
    }
  }
  // For those who read work orders and not suppliers. Release writes it again.
  if (changes('supplier') || Boolean(line.supplier) !== Boolean(line.supplier_name))
    keep({ supplier_name: (line.supplier && (await ctx.api.object('erp_supplier').findOne({ where: { id: line.supplier } }))?.name) || null });
  if (before && !before.service && line.service && whole(before.on_order_quantity || 0) > 0) {
    // On order from before it was done in the house, so none of it was needed (rule 278): what is needed now counts again.
    const operations = (await operationsOf(ctx, order.id)).map((one) => (one.id === before.id ? { ...one, ...line } : one)) as Operation[];
    keep({ not_needed_quantity: fromWhole(notNeededOf(operations.find(({ id }) => id === before.id)!, order as WorkOrder, reportedOf(operations))) });
  }
  if (!before?.service || !(changes('service') || changes('supplier'))) return;
  const params = { document: order.order_number, operation: before.operation_number + ' ' + before.name };
  const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: before.id }, limit: 1000 });
  const held = new Set<string>();
  for (const id of new Set(lines.map(({ purchase_order }) => purchase_order))) {
    const found = await ctx.api.object('erp_purchase_order').findOne({ where: { id } }); // none when it was deleted just now
    if (!found?.order_number) continue;
    if (found.status === 'draft' || lines.some(({ purchase_order, open_quantity }) => purchase_order === id && whole(open_quantity || 0) > 0)) held.add(found.order_number);
  }
  const names = [...held].sort();
  if (names.length) throw { code: 'OUTSIDE_WORK_STAYS', params: { ...params, purchase_orders: names.slice(0, 10).join(', ') + (names.length > 10 ? ', …' : '') } };
  const there = whole(before.sent_quantity || 0) - processedAt(before);
  if (there > 0) {
    const supplier = before.supplier && (await ctx.api.object('erp_supplier').findOne({ where: { id: before.supplier } }));
    const { decimals } = (await ctx.api.object('erp_item').findOne({ where: { id: order.product } }))!;
    throw { code: 'OUTSIDE_WORK_STAYS', reason: 'at_supplier', params: { ...params, pieces: inDecimals(there, Number(decimals)), supplier: supplier ? supplier.code : '-' } };
  }
};

/** For Activate and Release: what is wrong with the service that an operation names, none or one thing. The operation is given by number and name. */
export const serviceFindings = (operation: string, service: Service, product: Service): Required<Finding>[] => {
  const reason = service.kind !== 'service' ? 'service_is_goods'
    : service.active === false ? 'service_inactive'
    : service.base_unit !== product.base_unit ? 'service_unit'
    : Number(service.decimals) < Number(product.decimals) ? 'service_decimals' : undefined;
  return reason ? [{ reason, params: { operation, service: service.code, item: product.code, decimals: String(product.decimals) } }] : [];
};

/** For Release: the same of all outside operations of an order, and what is wrong with their suppliers. */
export const outsideFindings = async (ctx: Ctx, operations: Operation[], product: Service): Promise<Required<Finding>[]> => {
  const outside = operations.filter(({ service }) => service);
  const services = await byId(ctx, 'erp_item', outside.map(({ service }) => service));
  const suppliers = await byId(ctx, 'erp_supplier', outside.map(({ supplier }) => supplier), ['code', 'active']);
  return outside.flatMap((one) => {
    const operation = titleOf(one);
    const supplier = suppliers.get(one.supplier);
    return [
      ...serviceFindings(operation, services.get(one.service!)!, product),
      ...(!supplier ? [{ reason: 'supplier_missing', params: { operation } }] : supplier.active === false ? [{ reason: 'supplier_inactive', params: { operation, supplier: supplier.code } }] : []),
    ];
  });
};

/** For Release: the names of the suppliers as they are now, for `writeNumbers`. */
export const suppliersNamed = async (ctx: Ctx, operations: Operation[]): Promise<{ id: string; supplier_name: string }[]> => {
  const suppliers = await byId(ctx, 'erp_supplier', operations.filter(({ service }) => service).map(({ supplier }) => supplier), ['name']);
  return operations.flatMap(({ id, supplier, supplier_name }) => {
    const now = suppliers.get(supplier);
    return now && now.name !== supplier_name ? [{ id, supplier_name: now.name }] : [];
  });
};

/**
 * For `fillOrders`: the supplier of each work center of an outside operation, as `supplier` and `supplier_name`, as they are now, by the id of the work center. What was typed on another
 * order is not copied.
 */
export const suppliersNow = async (ctx: Ctx, operations: Row[]) => {
  const centers = [...(await byId(ctx, 'erp_work_center', operations.filter(({ service }) => service).map(({ work_center }) => work_center))).values()];
  const suppliers = await byId(ctx, 'erp_supplier', centers.map(({ supplier }) => supplier));
  return new Map(centers.map(({ id, supplier }) => [id, { supplier: supplier || null, supplier_name: suppliers.get(supplier!)?.name || null }]));
};
