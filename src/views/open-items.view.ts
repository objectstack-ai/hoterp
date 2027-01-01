import { defineView } from '@objectstack/spec';

/** What customers and suppliers owe and are owed, and how it changed. Card 7 of stage 3 owns this file. */
const openItems = (object: 'erp_receivable' | 'erp_payable', party: string, label: string) => {
  const data = { provider: 'object' as const, object };
  const columns = [
    { field: 'source_document_number', link: true }, { field: 'reference' }, { field: party }, { field: 'open_amount' }, { field: 'due_date' }, ...(object === 'erp_payable' ? [{ field: 'supplier_held_because' }] : []), { field: 'kind' }, { field: 'item_date' }, { field: 'amount' }, { field: 'order' },
  ];
  const sort = [{ field: 'due_date', order: 'asc' as const }];
  const userFilters = { element: 'dropdown' as const, fields: [{ field: party }, { field: 'kind' }, { field: 'due_date', type: 'date-range' as const }] };
  const onTicked = (name: string, called: string, icon: string) => ({ name, operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_enter_money'], label: called, icon });
  const own = object === 'erp_receivable' ? 'receivables' : 'payables';
  const bulkActionDefs = [
    ...(object === 'erp_payable' ? [onTicked('erp_pay_payables', 'Pay', 'banknote')] : []),
    onTicked(`erp_match_${own}`, 'Match', 'link'), onTicked(`erp_write_off_${own}`, 'Write Off', 'eraser'),
  ];
  const open = { field: 'open_amount', operator: 'not_equals' as const, value: 0 };
  const hint = object === 'erp_payable' ? { description: 'Tick what is to be paid and press Pay. The list Billed, Not Here has what was billed and has not come.' } : {};
  return defineView({
    list: { label, type: 'grid', data, columns, sort: [{ field: 'item_date', order: 'desc' }], userFilters, bulkActionDefs },
    listViews: {
      open: { label: 'Open', ...hint, type: 'grid', data, columns, sort, userFilters, bulkActionDefs, filter: [open] },
      overdue: {
        label: 'Overdue', ...hint, type: 'grid', data, columns, sort, userFilters, bulkActionDefs,
        filter: [{ field: 'open_amount', operator: 'greater_than', value: 0 }, { field: 'due_date', operator: 'less_than', value: '{today}' }],
      },
      // Rule 67. The number on the overview of Accounts counts these. An order is one of them when it is closed or cancelled, or when all of it is delivered and all of it is billed: the two groups say that.
      deposits_left: {
        label: object === 'erp_receivable' ? 'Deposits to Give Back' : 'Deposits to Get Back', type: 'grid', data, columns, sort: [{ field: 'item_date', order: 'asc' }], bulkActionDefs,
        filter: [open, { field: 'kind', operator: 'equals', value: 'deposit' }, ...['order.delivered', 'order.billed'].map((progress) => ({
          or: [{ field: 'order.status', operator: 'in' as const, value: ['closed', 'cancelled'] }, { field: progress, operator: 'equals' as const, value: 'all' }],
        }))],
      },
      deposits: { label: 'Deposits', type: 'grid', data, columns: [...columns, { field: 'source_line_number' }], sort: [{ field: 'item_date', order: 'asc' }], bulkActionDefs, filter: [open, { field: 'kind', operator: 'equals', value: 'deposit' }] },
    },
  });
};
const entries = (object: 'erp_receivable_entry' | 'erp_payable_entry', item: string) => defineView({
  list: {
    label: 'All Entries', type: 'grid', data: { provider: 'object', object }, sort: [{ field: 'posted_at', order: 'desc' }],
    columns: [
      { field: 'entry_date' }, { field: item, link: true }, { field: 'kind' }, { field: 'amount' }, { field: 'reason' }, { field: 'match_number' }, { field: 'source_document_number' },
      { field: 'posted_by' }, { field: 'posted_at' }, { field: 'reverses' },
    ],
    bulkActionDefs: [{ name: `erp_undo_${item}_entry`, operation: 'custom', execution: 'aggregate', requiredPermissions: ['erp_enter_money'], label: 'Undo', icon: 'undo-2', confirmText: 'Undo the {{ count }} ticked ones? What was matched or written off is open again from today.' }],
  },
});

export const ReceivableViews = openItems('erp_receivable', 'customer', 'All Receivables');
export const ReceivableEntryViews = entries('erp_receivable_entry', 'receivable');
export const PayableViews = openItems('erp_payable', 'supplier', 'All Payables');
export const PayableEntryViews = entries('erp_payable_entry', 'payable');

/** No menu opens these. A statement opens by itself when it is made, and this is where the way back from it leads. */
export const StatementViews = defineView({
  list: {
    label: 'All Statements', type: 'grid', data: { provider: 'object', object: 'erp_statement' }, sort: [{ field: 'created_at', order: 'desc' }],
    columns: [{ field: 'party', link: true }, { field: 'balance_after' }, { field: 'overdue' }, { field: 'from_date' }, { field: 'to_date' }, { field: 'currency' }],
  },
});
export const StatementLineViews = defineView({
  list: {
    label: 'All Lines', type: 'grid', data: { provider: 'object', object: 'erp_statement_line' }, sort: [{ field: 'line_number', order: 'asc' }],
    columns: [{ field: 'line_date' }, { field: 'document_number' }, { field: 'reference' }, { field: 'kind' }, { field: 'amount' }, { field: 'balance' }, { field: 'open_amount' }],
  },
});
