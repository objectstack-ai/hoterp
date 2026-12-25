import { defineMapping } from '@objectstack/spec/data';
import { same, unit } from './prices.mapping.js';

// Orders that are still open when a company begins with HotERP, from two spreadsheets for each side: the orders, and then their lines. Each has the
// columns of a template in the manual (src/docs/erp_orders_import.md): keep the two the same. A line names its order by the number HotERP gave it.
//
// PLATFORM-CANDIDATE: one file that brings a document together with its lines is asked of the platform in objectstack-ai/objectstack#44963.

/** A sales order whose number of the customer is there already is changed, so that a corrected spreadsheet can be imported again. */
export const SalesOrderMapping = defineMapping({
  name: 'erp_sales_order_spreadsheet',
  label: 'Sales orders from a spreadsheet',
  targetObject: 'erp_sales_order',
  mode: 'upsert',
  upsertKey: ['customer', 'customer_order_number'],
  fieldMapping: same(
    ['Customer', 'customer'], ['Their Order Number', 'customer_order_number'], ['Order Date', 'order_date'], ['Deliver To', 'customer_address'],
    ['Currency', 'currency'], ['Warehouse', 'warehouse'], ['Reserve Stock', 'reserve_stock'], ['Note', 'note'],
  ),
});

/** Purchase orders have no number but ours, and lines have none at all: importing a file twice adds them twice. */
export const PurchaseOrderMapping = defineMapping({
  name: 'erp_purchase_order_spreadsheet',
  label: 'Purchase orders from a spreadsheet',
  targetObject: 'erp_purchase_order',
  mode: 'insert',
  fieldMapping: same(['Supplier', 'supplier'], ['Order Date', 'order_date'], ['Currency', 'currency'], ['Warehouse', 'warehouse'], ['Note', 'note']),
});

const line = (order: string, ...dates: [source: string, target: string][]) => [
  ...same(['Order', order], ['Item', 'item'], ['Description', 'description'], ['Quantity', 'quantity']),
  unit,
  ...same(['Price', 'price'], ['Discount', 'discount'], ...dates, ['Warehouse', 'warehouse']),
];
export const SalesOrderLineMapping = defineMapping({
  name: 'erp_sales_order_line_spreadsheet',
  label: 'Sales order lines from a spreadsheet',
  targetObject: 'erp_sales_order_line',
  mode: 'insert',
  fieldMapping: line('sales_order', ['Wanted On', 'wanted_on'], ['Promised On', 'promised_on']),
});
export const PurchaseOrderLineMapping = defineMapping({
  name: 'erp_purchase_order_line_spreadsheet',
  label: 'Purchase order lines from a spreadsheet',
  targetObject: 'erp_purchase_order_line',
  mode: 'insert',
  fieldMapping: line('purchase_order', ['Expected On', 'expected_on']),
});
