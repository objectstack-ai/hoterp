import { defineView } from '@objectstack/spec';
import { DELETE_TICKED } from './buttons-of-all.js';

/** The lists of blanket orders, and of their lines (docs/stages/07/design.md, part 7B, *Screens*). */
const ended = { field: 'valid_through', operator: 'less_than' as const, value: '{today}' };
const running = [{ field: 'status', operator: 'equals' as const, value: 'confirmed' }, { field: 'valid_from', operator: 'less_than_or_equal' as const, value: '{today}' }, { field: 'valid_through', operator: 'greater_than_or_equal' as const, value: '{today}' }];
const lists = (object: 'erp_blanket_sales_order' | 'erp_blanket_purchase_order', party: 'customer' | 'supplier', all: string) => {
  const data = { provider: 'object' as const, object };
  const columns = [{ field: 'order_number', link: true }, { field: party }, { field: 'valid_from' }, { field: 'valid_through' }, { field: 'status' }, { field: 'total' }];
  const list = { type: 'grid' as const, data, columns, sort: [{ field: 'order_number', order: 'desc' as const }] };
  const byEnd = [{ field: 'valid_through', order: 'asc' as const }];
  return defineView({
    list: { label: all, ...list },
    listViews: {
      running: { label: 'Running', ...list, filter: running, sort: byEnd },
      ending: { label: 'Ending within 30 Days', ...list, filter: [...running, { field: 'valid_through', operator: 'less_than_or_equal', value: '{30_days_from_now}' }], sort: byEnd },
      being_changed: { label: 'Being Changed', ...list, filter: [{ field: 'status', operator: 'equals', value: 'draft' }, { field: 'first_confirmed_at', operator: 'is_not_null' }] },
      ended: { label: 'Ended', ...list, filter: [{ field: 'status', operator: 'equals', value: 'confirmed' }, ended] },
    },
  });
};
export const BlanketSalesOrderViews = lists('erp_blanket_sales_order', 'customer', 'All Blanket Sales Orders');
export const BlanketPurchaseOrderViews = lists('erp_blanket_purchase_order', 'supplier', 'All Blanket Purchase Orders');

/** *What Is Left*: the lines of confirmed blanket orders. The ones that end first stand first. */
const lines = (object: 'erp_blanket_sales_order_line' | 'erp_blanket_purchase_order_line', document: string, party: 'customer' | 'supplier') => {
  const data = { provider: 'object' as const, object };
  const callOff = { name: `erp_call_off_${document}_lines`, operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: [party === 'customer' ? 'erp_keep_sales_orders' : 'erp_keep_purchase_orders'], label: 'Call Off', icon: 'shopping-cart' };
  return defineView({
    // No menu opens this one. The lines on the page of a blanket order take their order from it.
    list: {
      label: 'All Lines', type: 'grid', data, sort: [{ field: 'line_number', order: 'asc' }],
      columns: [{ field: document, link: true }, { field: party }, { field: 'item' }, { field: 'agreed_quantity' }, { field: 'taken_quantity' }, { field: 'left_quantity' }, { field: 'valid_through' }],
      bulkActionDefs: [callOff, DELETE_TICKED],
    },
    listViews: {
      what_is_left: {
        label: 'What Is Left', type: 'grid', data,
        columns: [{ field: document, link: true }, { field: party }, { field: 'item' }, { field: 'left_quantity' }, { field: 'agreed_quantity' }, { field: 'taken_quantity' }, { field: 'valid_from' }, { field: 'valid_through' }],
        filter: [{ field: 'document_status', operator: 'equals', value: 'confirmed' }],
        userFilters: { element: 'dropdown', fields: [{ field: party }, { field: 'item' }, { field: 'valid_through', type: 'date-range' }] },
        sort: [{ field: 'valid_through', order: 'asc' }],
        userActions: { editInline: false },
        bulkActionDefs: [callOff],
      },
    },
  });
};
export const BlanketSalesOrderLineViews = lines('erp_blanket_sales_order_line', 'blanket_sales_order', 'customer');
export const BlanketPurchaseOrderLineViews = lines('erp_blanket_purchase_order_line', 'blanket_purchase_order', 'supplier');
