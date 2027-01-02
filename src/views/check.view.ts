import { defineView } from '@objectstack/spec';

/** Rules 401 to 407 of docs/stages/07/design.md. */
const differences = { provider: 'object' as const, object: 'erp_difference' };
const columns = [
  { field: 'record_name', link: true, width: 260 }, { field: 'kind' }, { field: 'kept' }, { field: 'worked_out' }, { field: 'value_kept' }, { field: 'value_worked_out' }, { field: 'unit' }, { field: 'currency' }, { field: 'differs' }, { field: 'found_at' }, { field: 'whose' },
];
const userFilters = { element: 'dropdown' as const, fields: [{ field: 'whose' }, { field: 'kind' }, { field: 'item' }, { field: 'found_at', type: 'date-range' as const }] };
const sort = [{ field: 'found_at', order: 'desc' as const }];
export const DifferenceViews = defineView({
  list: {
    label: 'Open', type: 'grid', data: differences, columns, sort, userFilters, filter: [{ field: 'status', operator: 'equals', value: 'open' }],
    description: 'Numbers that are not what the ledger or the documents give. It is not your mistake. A mistake that is in the ledger too, as when somebody posted 10 for 1, is not here: only a count finds it.',
    bulkActionDefs: [{ name: 'erp_rebuild', operation: 'custom', execution: 'aggregate', label: 'Rebuild from the Ledger', icon: 'refresh-cw' }],
    emptyState: { title: 'No differences', message: 'Everything that is kept agrees with the ledgers and documents. It is checked every night.' },
  },
  listViews: {
    all: { label: 'All', type: 'grid', data: differences, sort, userFilters, columns: [...columns.slice(0, 6), { field: 'status' }, ...columns.slice(6), { field: 'rebuilt_by' }, { field: 'rebuilt_at' }, { field: 'note' }] },
  },
});
export const CheckViews = defineView({
  list: {
    label: 'Checks', type: 'grid', data: { provider: 'object', object: 'erp_check' }, sort: [{ field: 'asked_at', order: 'desc' }],
    columns: [{ field: 'check_number', link: true }, { field: 'status' }, { field: 'asked_at' }, { field: 'ended_at' }, { field: 'found' }, { field: 'looked' }, { field: 'all_lines' }, { field: 'why' }, { field: 'asked_by' }],
    userFilters: { element: 'dropdown', fields: [{ field: 'status' }, { field: 'why' }] },
    emptyState: { title: 'No checks yet', message: 'The first one runs at three at night. Press Check Now to have one at once.' },
  },
});
