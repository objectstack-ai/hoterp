import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { fromWhole } from '../quantities.js';
import { inChunks } from '../records.js';
import { fillOrders, linesOfBills } from './orders-as-saved.js';

/**
 * Draft work orders that a button makes: rule 128 of docs/stages/04/design.md.
 */
export interface Bill {
  id: string;
  item: string;
  makes: number;
  may_exceed_percent: number | null;
}

/** The active bill of each of these items that has one, by item. */
export const activeBills = async (ctx: Ctx, items: string[]): Promise<Map<string, Bill>> => {
  const bills = new Map<string, Bill>();
  for (const some of inChunks([...new Set(items)], 100))
    for (const bill of await ctx.api.object('erp_bill_of_materials').find({ where: { item: { $in: some }, status: 'active' }, limit: 100 }) as Bill[]) bills.set(bill.item, bill);
  return bills;
};

/**
 * One draft for each, with the materials and operations of the bill. The materials come from the warehouse that the product goes to, until somebody changes that.
 * `quantity` is a whole number (src/logic/quantities.ts), and `more` what else is on the order: when it is due, and what it is for.
 */
export const makeWorkOrders = async (ctx: Ctx, wanted: { item: Pick<AppRecord<'erp_item'>, 'id' | 'code' | 'base_unit'>; warehouse: string; quantity: number; more?: AppRecordWrite<'erp_work_order'> }[], bills: Map<string, Bill>): Promise<{ id: string; order: string; item: string; quantity: number }[]> => {
  const lines = await linesOfBills(ctx, [...new Set(wanted.map(({ item }) => bills.get(item.id)!.id))]);
  const orders = wanted.map(({ item, warehouse, quantity, more }) => {
    const { id: bill, makes: bill_makes, may_exceed_percent } = bills.get(item.id)!;
    return {
      product: item.id, base_unit: item.base_unit, bill, bill_makes, may_exceed_percent: may_exceed_percent || 0, quantity: fromWhole(quantity), material_warehouse: warehouse, product_warehouse: warehouse,
      last_line_number: lines.get(bill)!.materials.length, ...more,
    };
  });
  const made: AppRecord<'erp_work_order'>[] = [];
  for (const some of inChunks(orders, 100)) made.push(...(await ctx.api.object('erp_work_order').insert(some)));
  await fillOrders(ctx, made.map((order, i) => ({ order: { ...orders[i], id: order.id }, ...lines.get(orders[i].bill!)! })));
  return made.map(({ id, order_number }, i) => ({ id, order: order_number!, item: wanted[i].item.code, quantity: orders[i].quantity }));
};
