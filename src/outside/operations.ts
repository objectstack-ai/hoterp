import type { RefusalCode } from '../posting/refusals.js';

/**
 * Rule 271 of docs/stages/05/design.md: what makes an operation an outside one, on a bill of materials and on a work order. Source texts, because a body cannot
 * import. ⛔ Never copy them by hand.
 *
 * Part 5B has a file here for each card that changes the hooks and actions of the stages before: ordering.ts, sending.ts and receiving.ts. Every text is where it
 * is called from already, so a card writes in its own file and not in those.
 */

/** Behind `lineOfDraft(BILL_OPERATIONS)`. An outside operation is always a reported one, and its minutes are the supplier's: whatever was typed. */
export const outsideOnBill = `
      if (ctx.event !== 'beforeDelete' && line.service) Object.assign(ctx.input, { reported: true, setup_minutes: 0, minutes: 0 });
`;

/** What `outsideOnOrder` refuses with. */
export const OUTSIDE_OPERATION_REFUSALS = ['OUTSIDE_WORK_STAYS'] satisfies RefusalCode[];

/**
 * Behind `lineOfDraft(WORK_ORDER_OPERATIONS)` and `ORDER_NUMBERS`, for what a person saves on the draft `order`. The same as on a bill, and the supplier: that of
 * the work center when service or work center are chosen, unless another one is entered in the same save. Without a service there is none.
 *
 * Service and supplier stay while a purchase order line for the operation has something open or stands on a draft, a reopened order included, and while pieces are at
 * the supplier. Once card 7 has written `takeOutside`, Confirm takes the work order that a line names, so what is confirmed in the same instant is seen here, or sees this.
 */
export const outsideOnOrder = `
      if (!deleted) {
        const changes = (field) => (line[field] || null) !== (before?.[field] || null);
        const keep = (values) => { Object.assign(line, values); Object.assign(ctx.input, values); };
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
        if (before?.service && (changes('service') || changes('supplier'))) {
          const params = { document: order.order_number, operation: before.operation_number + ' ' + before.name };
          const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: before.id }, limit: 1000 });
          const held = new Set();
          for (const id of new Set(lines.map(({ purchase_order }) => purchase_order))) {
            const { order_number, status } = (await ctx.api.object('erp_purchase_order').findOne({ where: { id } })) || {}; // none when it was deleted just now
            if (!order_number) continue;
            if (status === 'draft' || lines.some(({ purchase_order, open_quantity }) => purchase_order === id && whole(open_quantity || 0) > 0)) held.add(order_number);
          }
          const names = [...held].sort();
          if (names.length) throw { code: 'OUTSIDE_WORK_STAYS', params: { ...params, purchase_orders: names.slice(0, 10).join(', ') + (names.length > 10 ? ', …' : '') } };
          const there = whole(before.sent_quantity || 0) - processedAt(before);
          if (there > 0) {
            const supplier = before.supplier && (await ctx.api.object('erp_supplier').findOne({ where: { id: before.supplier } }));
            const { decimals } = await ctx.api.object('erp_item').findOne({ where: { id: order.product } });
            throw { code: 'OUTSIDE_WORK_STAYS', reason: 'at_supplier', params: { ...params, pieces: inDecimals(there, Number(decimals)), supplier: supplier ? supplier.code : '-' } };
          }
        }
      }
`;

/**
 * For Activate and Release. `serviceFindings(operation, service, product)`: what is wrong with the service that an operation names, none or one thing, as `reason`
 * and `params`. The operation is given by number and name.
 */
export const SERVICE_FINDINGS = `
const serviceFindings = (operation, service, product) => {
  const reason = service.kind !== 'service' ? 'service_is_goods'
    : service.active === false ? 'service_inactive'
    : service.base_unit !== product.base_unit ? 'service_unit'
    : Number(service.decimals) < Number(product.decimals) ? 'service_decimals' : undefined;
  return reason ? [{ reason, params: { operation, service: service.code, item: product.code, decimals: String(product.decimals) } }] : [];
};
`;

/**
 * For Release, behind `WORK_ORDER_BUTTONS`: `outsideFindings(operations, product)`, for its `refuseFindings`, and `suppliersNamed(operations)`, the names of the suppliers as
 * they are now, for `writeNumbers`.
 */
export const OUTSIDE_FINDINGS = `${SERVICE_FINDINGS}
const outsideFindings = async (operations, product) => {
  const outside = operations.filter(({ service }) => service);
  const services = await byId('erp_item', outside.map(({ service }) => service));
  const suppliers = await byId('erp_supplier', outside.map(({ supplier }) => supplier), ['code', 'active']);
  return outside.flatMap((one) => {
    const operation = titleOf(one);
    const supplier = suppliers.get(one.supplier);
    return [
      ...serviceFindings(operation, services.get(one.service), product),
      ...(!supplier ? [{ reason: 'supplier_missing', params: { operation } }] : supplier.active === false ? [{ reason: 'supplier_inactive', params: { operation, supplier: supplier.code } }] : []),
    ];
  });
};
const suppliersNamed = async (operations) => {
  const suppliers = await byId('erp_supplier', operations.filter(({ service }) => service).map(({ supplier }) => supplier), ['name']);
  return operations.flatMap(({ id, supplier, supplier_name }) => {
    const now = suppliers.get(supplier);
    return now && now.name !== supplier_name ? [{ id, supplier_name: now.name }] : [];
  });
};
`;

/** For FILL_ORDER: `suppliersNow(operations)` has the supplier of each work center of an outside one, as `supplier` and `supplier_name`, as they are now. What was typed on another order is not copied. */
export const SUPPLIERS_NOW = `
const suppliersNow = async (operations) => {
  const rowsOf = async (object, ids) => {
    const [wanted, found] = [[...new Set(ids.filter(Boolean))], []];
    for (let i = 0; i < wanted.length; i += 100) found.push(...(await ctx.api.object(object).find({ where: { id: { $in: wanted.slice(i, i + 100) } }, limit: 100 })));
    return found;
  };
  const centers = await rowsOf('erp_work_center', operations.filter(({ service }) => service).map(({ work_center }) => work_center));
  const names = new Map((await rowsOf('erp_supplier', centers.map(({ supplier }) => supplier))).map(({ id, name }) => [id, name]));
  return new Map(centers.map(({ id, supplier }) => [id, { supplier: supplier || null, supplier_name: names.get(supplier) || null }]));
};
`;
