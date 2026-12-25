/**
 * Draft work orders that a button makes: rule 128 of docs/stages/04/design.md. ⛔ Never copy these texts by hand.
 */
interface Bill {
  id: string;
  item: string;
  makes: number;
  may_exceed_percent: number | null;
}
export interface OrdersToMake {
  /** The active bill of each of these items that has one, by item. */
  activeBills(items: string[]): Promise<Map<string, Bill>>;
  /**
   * One draft for each, with the materials and operations of the bill. The materials come from the warehouse that the product goes to, until somebody changes that.
   * `quantity` is a whole number (src/posting/quantities.ts), and `more` what else is on the order: when it is due, and what it is for. It is rounded up to the
   * decimals of the product, because nobody can release an order for 7.5 desks.
   */
  makeWorkOrders(
    wanted: { item: Record<string, unknown>; warehouse: string; quantity: number; more?: Record<string, unknown> }[], bills: Map<string, Bill>,
  ): Promise<{ id: string; order: string; item: string; quantity: number }[]>;
}

/** Needs `inChunks`. */
export const ACTIVE_BILLS = `
const activeBills = async (items) => {
  const bills = new Map();
  for (const some of inChunks([...new Set(items)], 100))
    for (const bill of await ctx.api.object('erp_bill_of_materials').find({ where: { item: { $in: some }, status: 'active' }, limit: 100 })) bills.set(bill.item, bill);
  return bills;
};
`;

/** Behind `ACTIVE_BILLS`, `ORDER_NUMBERS` and `FILL_ORDER`. */
export const ORDERS_TO_MAKE = `
const makeWorkOrders = async (wanted, bills) => {
  const lines = await linesOfBills([...new Set(wanted.map(({ item }) => bills.get(item.id).id))]);
  const orders = wanted.map(({ item, warehouse, quantity, more }) => {
    const smallest = 10 ** (5 - Number(item.decimals));
    const { id: bill, makes: bill_makes, may_exceed_percent } = bills.get(item.id);
    return {
      product: item.id, base_unit: item.base_unit, bill, bill_makes, may_exceed_percent: may_exceed_percent || 0, quantity: fromWhole(Math.ceil(quantity / smallest) * smallest), material_warehouse: warehouse, product_warehouse: warehouse,
      last_line_number: lines.get(bill).materials.length, ...more,
    };
  });
  const made = [];
  for (const some of inChunks(orders, 100)) made.push(...(await ctx.api.object('erp_work_order').insert(some)));
  await fillOrders(made.map((order, i) => ({ order: { ...orders[i], id: order.id }, ...lines.get(orders[i].bill) })));
  return made.map(({ id, order_number }, i) => ({ id, order: order_number, item: wanted[i].item.code, quantity: orders[i].quantity }));
};
`;
