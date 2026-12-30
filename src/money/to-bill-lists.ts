/**
 * *To Bill* and *To Credit* of docs/stages/03/design.md, *Screens*: goods lines of orders, and of goods that moved without one. The views of those lines take them from here. Cards 3, 4 and 6
 * of stage 3 share this file.
 */
type LineObject = 'erp_sales_order_line' | 'erp_purchase_order_line' | 'erp_stock_movement_line';

const list = (object: LineObject, label: string, names: string[], filters: string[], quantity: string, buttons: { name: string; label: string; icon: string }[], more: { field: string }[] = []) => ({
  label,
  type: 'grid' as const,
  data: { provider: 'object' as const, object },
  // The document, whose it is and the item first: a phone shows those.
  columns: [{ field: names[0], link: true }, ...names.slice(1).map((field) => ({ field }))],
  filter: [{ field: quantity, operator: 'greater_than' as const, value: 0 }, ...more.map(({ field }) => ({ field, operator: 'is_not_null' as const }))],
  userFilters: { element: 'dropdown' as const, fields: filters.map((field) => ({ field })) },
  // What waits longest first. A link such as the order would sort by the id of its record.
  sort: [{ field: 'created_at', order: 'asc' as const }, { field: 'line_number', order: 'asc' as const }],
  userActions: { editInline: false },
  // Whoever has the entry *To Bill* has these lists. Of what a supplier billed and has not sent there is nothing to bill, and Purchasing looks there too.
  ...(quantity === 'not_here_quantity' ? {} : { requiredPermissions: ['erp_enter_money'] }),
  bulkActionDefs: buttons.map((button) => ({ ...button, operation: 'custom' as const, execution: 'aggregate' as const })),
});

/** The buttons of all these lists, for the list of all lines: without any, a second tick there takes the first away without a word. */
export const buttonsOf = <Button>(lists: Record<string, { bulkActionDefs?: Button[] }>) => Object.values(lists).flatMap(({ bulkActionDefs = [] }) => bulkActionDefs);

const bill = (name: string, label = 'Bill') => ({ name, label, icon: 'receipt' });
/** For the accounts manager: what was billed in the old system, or is given away (rule 60). */
const outside = (name: string) => ({ name, label: 'Settled Outside', icon: 'archive' });
const credit = (name: string) => ({ name, label: 'Credit', icon: 'receipt-text' });

/** On the lines of orders. */
export const orderLineLists = (side: 'sales' | 'purchase') => {
  const [object, order, party] = side === 'sales'
    ? ['erp_sales_order_line' as const, 'sales_order', 'customer'] : ['erp_purchase_order_line' as const, 'purchase_order', 'supplier'];
  const columns = (quantity: string) => [order, party, 'item', quantity, 'unit', 'delivered_quantity', 'returned_quantity', 'billed_quantity', 'price'];
  return {
    to_bill: list(object, 'To Bill', columns('to_bill_quantity'), [party, 'item'], 'to_bill_quantity', [bill(`erp_bill_${side}_lines`), outside(`erp_settle_${side}_lines`)]),
    to_credit: list(object, 'To Credit', columns('to_credit_quantity'), [party, 'item'], 'to_credit_quantity', [credit(`erp_credit_${side}_lines`)]),
    ...(side === 'purchase' ? { not_here: list(object, 'Billed, Not Here', [...columns('not_here_quantity'), 'open_quantity', 'expected_on'], [party, 'item'], 'not_here_quantity', []) } : {}),
  };
};

/** On the lines of stock movements. */
export const movementLineLists = {
  sold_to_bill: list(
    'erp_stock_movement_line', 'Sold Without an Order', ['stock_movement', 'customer', 'item', 'to_bill_quantity', 'base_quantity', 'billed_quantity'], ['customer', 'item'], 'to_bill_quantity',
    [bill('erp_bill_sold_lines', 'Bill Customer'), outside('erp_settle_sold_lines')], [{ field: 'customer' }],
  ),
  bought_to_bill: list(
    'erp_stock_movement_line', 'Bought Without an Order', ['stock_movement', 'supplier', 'item', 'to_bill_quantity', 'base_quantity', 'billed_quantity', 'unit_cost'], ['supplier', 'item'],
    'to_bill_quantity', [bill('erp_bill_bought_lines', "Enter Supplier's Bill"), outside('erp_settle_bought_lines')], [{ field: 'supplier' }],
  ),
  // Rule 70. An order says the same of its lines.
  bought_not_here: list('erp_stock_movement_line', 'Billed, Not Here', ['stock_movement', 'supplier', 'item', 'not_here_quantity', 'base_quantity', 'billed_quantity'], ['supplier', 'item'], 'not_here_quantity', [credit('erp_credit_bought_lines')]),
};
