import { defineView } from '@objectstack/spec';

/** What goods cost. Card 12 of stage 3 owns the cost entries here, and card 13 the rest. */
const itemCosts = { provider: 'object' as const, object: 'erp_item_cost' };
const costColumns = [
  { field: 'item', link: true }, { field: 'average' }, { field: 'value' }, { field: 'quantity' }, { field: 'item_code' }, { field: 'cost_missing' }, { field: 'last_known' }, { field: 'valued_through' },
];
// ⛔ No list here is sorted by an amount: the page of an item takes the order of the first, and the platform refuses an order by a field that the reader may not see.
export const ItemCostViews = defineView({
  list: {
    label: 'All Items', type: 'grid', data: itemCosts, columns: costColumns, sort: [{ field: 'valued_through', order: 'desc' }],
    emptyState: { title: 'No costs yet', message: 'What an item costs is worked out by itself, once goods came in.' },
  },
  listViews: {
    missing: {
      label: 'Costs Missing', type: 'grid', data: itemCosts, columns: costColumns, sort: [{ field: 'valued_through', order: 'desc' }], filter: [{ field: 'cost_missing', operator: 'equals', value: true }],
      emptyState: { title: 'Nothing is missing', message: 'Items of which something came in without a cost are listed here.' },
    },
  },
});

/** On the page of an item cost: which goods a cost is missing of. */
export const GoodsWithoutCostViews = defineView({
  list: {
    label: 'Goods Without a Cost', type: 'grid', data: { provider: 'object', object: 'erp_goods_without_cost' }, sort: [{ field: 'ledger_date', order: 'desc' }],
    columns: [{ field: 'ledger_date' }, { field: 'item', link: true }, { field: 'source_document_number' }, { field: 'source_line_number' }, { field: 'quantity' }, { field: 'reason' }, { field: 'item_code' }],
    emptyState: { title: 'Nothing is missing', message: 'Goods that came in and have no cost yet are listed here.' },
  },
});

export const ValueLedgerViews = defineView({
  list: {
    label: 'All Value Rows', type: 'grid', data: { provider: 'object', object: 'erp_value_ledger' }, sort: [{ field: 'posted_at', order: 'desc' }],
    columns: [
      { field: 'value_date' }, { field: 'item', link: true }, { field: 'amount' }, { field: 'kind' }, { field: 'expected' }, { field: 'quantity' }, { field: 'source_document_number' }, { field: 'item_code' },
      { field: 'ledger_date' }, { field: 'posted_by' }, { field: 'posted_at' },
    ],
    userFilters: { element: 'dropdown', fields: [{ field: 'item' }, { field: 'kind' }, { field: 'expected' }, { field: 'value_date', type: 'date-range' }] },
    emptyState: { title: 'No value rows', message: 'They are written when goods come in, and as costs change.' },
  },
});

/** No menu opens it: a line of an order shows its own. */
export const PurchaseOrderCostViews = defineView({
  list: {
    label: 'All Expected Costs', type: 'grid', data: { provider: 'object', object: 'erp_purchase_order_cost' }, sort: [{ field: 'confirmed_at', order: 'desc' }],
    columns: [{ field: 'purchase_order_line', link: true }, { field: 'valid_from' }, { field: 'amount' }, { field: 'ordered_quantity' }, { field: 'unit' }, { field: 'exchange_rate' }, { field: 'confirmed_at' }],
  },
});

export const SalesMarginViews = defineView({
  list: {
    label: 'All Margins', type: 'grid', data: { provider: 'object', object: 'erp_sales_margin' }, sort: [{ field: 'margin_date', order: 'desc' }],
    columns: [
      // A card on a phone shows the line of the bill, the margin, and the next three.
      { field: 'sales_bill_line' }, { field: 'customer', link: true }, { field: 'item' }, { field: 'cost_missing' }, { field: 'margin_date' }, { field: 'margin' }, { field: 'amount' }, { field: 'cost' }, { field: 'quantity' },
      { field: 'item_code' }, { field: 'item_group' },
    ],
    userFilters: { element: 'dropdown', fields: [{ field: 'customer' }, { field: 'item' }, { field: 'item_group' }, { field: 'margin_date', type: 'date-range' }] },
    emptyState: { title: 'No margins yet', message: 'What was earned is worked out for every bill to a customer that is posted.' },
  },
});

const entries = { provider: 'object' as const, object: 'erp_cost_entry' };
const entryColumns = [
  { field: 'entry_number', link: true }, { field: 'kind' }, { field: 'amount' }, { field: 'status' }, { field: 'entry_date' }, { field: 'purchase_bill_line' }, { field: 'note' },
];
const newestFirst = [{ field: 'entry_number', order: 'desc' as const }];
export const CostEntryViews = defineView({
  list: { label: 'All Cost Entries', type: 'grid', data: entries, columns: entryColumns, sort: newestFirst },
  listViews: { drafts: { label: 'Drafts', type: 'grid', data: entries, columns: entryColumns, sort: newestFirst, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] } },
});
const entryLines = { provider: 'object' as const, object: 'erp_cost_entry_line' };
/** The lines on the page of an entry take their order from the first. */
export const CostEntryLineViews = defineView({
  list: {
    label: 'All Lines', type: 'grid', data: entryLines, sort: [{ field: 'line_number', order: 'asc' }],
    columns: [{ field: 'cost_entry', link: true }, { field: 'line_number' }, { field: 'item' }, { field: 'receipt_line' }, { field: 'movement_line' }, { field: 'count_line' }, { field: 'conversion_line' }, { field: 'unit_cost' }, { field: 'share' }, { field: 'item_code' }],
  },
  listViews: {
    // Rule 76: what Accounts decide about, such as asking the freight company or posting it as an expense.
    goods_gone: {
      label: 'Added to Goods That Are Gone', type: 'grid', data: entryLines, sort: [{ field: 'created_at', order: 'desc' }], filter: [{ field: 'goods_gone', operator: 'equals', value: true }],
      columns: [{ field: 'cost_entry', link: true }, { field: 'item' }, { field: 'share' }, { field: 'receipt_line' }, { field: 'movement_line' }, { field: 'conversion_line' }, { field: 'item_code' }],
      emptyState: { title: 'Nothing is gone', message: 'Goods to which a cost was added, and that were all sent back or reversed later, are listed here.' },
    },
  },
});
