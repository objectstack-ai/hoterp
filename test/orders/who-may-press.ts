import type { Role } from '../fixtures/stock-company';

const SALES: Role[] = ['sales'];
const PURCHASING: Role[] = ['purchasing'];
/** Makes what is low or missing: the role table of docs/stages/04/design.md. */
const PRODUCTION: Role[] = ['production'];
const RESERVES: Role[] = ['sales', 'manager'];
const DELIVERS: Role[] = ['sales', 'clerk', 'manager'];
const READS_ORDERS: Role[] = ['sales', 'purchasing', 'clerk', 'manager'];
/** Free and reserved stock is for the workshop too: the role table of docs/stages/04/design.md. */
const SEES_FREE: Role[] = [...READS_ORDERS, 'production', 'shopFloor', 'fetchesMaterials'];
const EVERYBODY: Role[] = ['employee', 'clerk', 'manager', 'masterData', 'seesCosts', 'sales', 'purchasing', 'production', 'shopFloor', 'fetchesMaterials', 'technician', 'maintenanceManager', 'inspector', 'qualityManager', 'accounts', 'accountsManager'];
const RECEIVES: Role[] = ['purchasing', 'clerk', 'manager'];

/**
 * Who may press which button of an order, a delivery or a receipt: the table *Who may do what* of docs/stages/02/design.md. The object it is
 * on, the state in which the test presses it, and what its dialog cannot do without. What a rule adds, such as that Sales posts a delivery of
 * services only, is tested with the rule.
 */
export const PRESSED: Record<string, { on: string; status: 'draft' | 'confirmed' | 'posted' | 'submitted'; may: Role[]; asks?: 'reason' | 'item' }> = {
  erp_confirm_sales_order: { on: 'erp_sales_order', status: 'draft', may: SALES },
  erp_confirm_sales_orders: { on: 'erp_sales_order', status: 'draft', may: SALES },
  erp_reopen_sales_order: { on: 'erp_sales_order', status: 'confirmed', may: SALES },
  erp_close_sales_order: { on: 'erp_sales_order', status: 'confirmed', may: SALES },
  erp_cancel_sales_order: { on: 'erp_sales_order', status: 'confirmed', may: SALES },
  erp_copy_sales_order: { on: 'erp_sales_order', status: 'confirmed', may: SALES },
  erp_change_sales_dates: { on: 'erp_sales_order_line', status: 'confirmed', may: SALES },
  erp_reserve_stock: { on: 'erp_sales_order', status: 'confirmed', may: RESERVES },
  erp_release_stock: { on: 'erp_sales_order', status: 'confirmed', may: RESERVES },
  erp_release_lines: { on: 'erp_sales_order_line', status: 'confirmed', may: RESERVES },
  erp_deliver: { on: 'erp_sales_order', status: 'confirmed', may: DELIVERS },
  erp_deliver_lines: { on: 'erp_sales_order_line', status: 'confirmed', may: DELIVERS },
  erp_fill_in_delivery_batches: { on: 'erp_delivery', status: 'draft', may: DELIVERS },
  erp_fill_in_delivery: { on: 'erp_delivery', status: 'draft', may: DELIVERS },
  erp_post_delivery: { on: 'erp_delivery', status: 'draft', may: DELIVERS },
  erp_reverse_delivery: { on: 'erp_delivery', status: 'posted', may: ['manager'] },
  erp_correct_delivery: { on: 'erp_delivery', status: 'posted', may: ['manager'] },
  erp_return_delivery: { on: 'erp_delivery', status: 'posted', may: DELIVERS },
  erp_confirm_purchase_order: { on: 'erp_purchase_order', status: 'draft', may: PURCHASING },
  erp_confirm_purchase_orders: { on: 'erp_purchase_order', status: 'draft', may: PURCHASING },
  erp_reopen_purchase_order: { on: 'erp_purchase_order', status: 'confirmed', may: PURCHASING },
  erp_close_purchase_order: { on: 'erp_purchase_order', status: 'confirmed', may: PURCHASING },
  erp_cancel_purchase_order: { on: 'erp_purchase_order', status: 'confirmed', may: PURCHASING },
  erp_copy_purchase_order: { on: 'erp_purchase_order', status: 'confirmed', may: PURCHASING },
  erp_change_purchase_dates: { on: 'erp_purchase_order_line', status: 'confirmed', may: PURCHASING },
  erp_receive: { on: 'erp_purchase_order', status: 'confirmed', may: RECEIVES },
  erp_receive_lines: { on: 'erp_purchase_order_line', status: 'confirmed', may: RECEIVES },
  erp_fill_in_return_to_supplier: { on: 'erp_purchase_receipt', status: 'draft', may: RECEIVES },
  erp_post_receipt: { on: 'erp_purchase_receipt', status: 'draft', may: ['clerk', 'manager'] },
  erp_reverse_receipt: { on: 'erp_purchase_receipt', status: 'posted', may: ['manager'] },
  erp_correct_purchase_receipt: { on: 'erp_purchase_receipt', status: 'posted', may: ['manager'] },
  erp_return_receipt: { on: 'erp_purchase_receipt', status: 'posted', may: RECEIVES },
  erp_stock_by_warehouse: { on: 'erp_item', status: 'draft', may: SEES_FREE },
  erp_reserved_beyond_stock: { on: 'erp_sales_order_line', status: 'confirmed', may: SEES_FREE },
  erp_item_reserved_beyond_stock: { on: 'erp_item', status: 'draft', may: SEES_FREE },
  erp_order_low_stock: { on: 'erp_reorder_level', status: 'draft', may: PURCHASING },
  erp_make_low_stock: { on: 'erp_reorder_level', status: 'draft', may: PRODUCTION },
  erp_request_low_stock: { on: 'erp_reorder_level', status: 'draft', may: EVERYBODY },
  erp_request_missing: { on: 'erp_sales_order', status: 'confirmed', may: SALES },
  erp_make_missing: { on: 'erp_sales_order', status: 'confirmed', may: PRODUCTION },
  erp_reject_request: { on: 'erp_purchase_request', status: 'submitted', may: PURCHASING, asks: 'reason' },
  erp_close_request: { on: 'erp_purchase_request', status: 'submitted', may: PURCHASING },
  erp_set_requested_item: { on: 'erp_purchase_request_line', status: 'submitted', may: PURCHASING, asks: 'item' },
  erp_order_requested: { on: 'erp_purchase_request_line', status: 'submitted', may: PURCHASING },
};
/** The buttons that work on ticked rows only, and the one that is in the menu of a row for the same. */
export const ONLY_TICKED: Record<string, string> = { erp_confirm_sales_orders: 'erp_confirm_sales_order', erp_confirm_purchase_orders: 'erp_confirm_purchase_order' };
/** A link to a page. Whoever may read the document may print it, and the page shows them what they may read. */
export const PRINTED = ['erp_print_sales_order', 'erp_print_deposit_request', 'erp_print_purchase_order', 'erp_print_picking_slip', 'erp_print_delivery_note'];
/** For nobody but the writer of a purchase request, whatever they hold: test/requests/skeleton.test.ts. */
export const WRITERS_ONLY = ['erp_submit_request', 'erp_withdraw_request', 'erp_delete_request', 'erp_delete_request_line'];
export const ORDER_BUTTONS = [...Object.keys(PRESSED), ...PRINTED, ...WRITERS_ONLY];
