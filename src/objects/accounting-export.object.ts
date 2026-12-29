import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { WRITTEN_BY_POSTING } from './costs.js';

/** What went to the accounting software in one go: rules 90 to 92 of docs/stages/03/design.md. A document or a match is in one export only, and taking back the newest one frees what is in it. */
export const AccountingExport = ObjectSchema.create({
  name: 'erp_accounting_export',
  label: 'Export',
  pluralLabel: 'Exports',
  description: 'Bills, payments and costs for the accounting software.',
  icon: 'file-output',
  color: 'purple',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  nameField: 'export_number',
  highlightFields: ['export_number', 'through', 'status', 'note', 'created_by', 'created_at'],
  searchableFields: ['export_number', 'note'],
  relatedLists: [
    { list: 'erp_export_file', label: 'Files', columns: ['sheet', 'part', 'rows'] },
    { list: 'erp_sales_bill', label: 'Bills to Customers' }, { list: 'erp_purchase_bill', label: "Suppliers' Bills" }, { list: 'erp_customer_payment', label: 'Payments Received' },
    { list: 'erp_supplier_payment', label: 'Payments Made' }, { list: 'erp_export_match', label: 'Matches and Write-Offs' },
  ],
  fields: {
    export_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'AE-{000000}' },
    through: { type: 'date', label: 'Through', required: true, inlineHelpText: 'Everything dated through this day that was in no export yet.' },
    status: {
      type: 'select', label: 'Status', required: true, defaultValue: 'making',
      options: [
        { value: 'making', label: 'Being Made', color: 'blue' }, { value: 'made', label: 'Made', color: 'green' }, { value: 'taking_back', label: 'Being Taken Back', color: 'yellow' },
        { value: 'taken_back', label: 'Taken Back', color: 'orange' },
      ],
    },
    // True while it is made or taken back, else empty. The index lets one export at a time be so (src/logic/accounts/export.ts).
    busy: { type: 'boolean', label: 'Busy', readonly: true, hidden: true },
    // True after it was taken back, while its files are still being deleted.
    clearing: { type: 'boolean', label: 'Files Being Deleted', readonly: true, hidden: true },
    // When everything that belongs in it was found. From then on its files are written, and nothing more comes in.
    collected_at: { type: 'datetime', label: 'Collected At', readonly: true, hidden: true },
    // The turn of the newest closing at that time. One that was made later waits for the next export.
    closing_turn: { type: 'number', label: 'Newest Closing', scale: 0, readonly: true, hidden: true },
    // The closings whose cost journals it holds, so that no other export makes them again (rule 91).
    closings: { type: 'lookup', label: 'Closings', reference: 'erp_accounts_closing', multiple: true, deleteBehavior: 'restrict' },
    // The last spreadsheet that had no row so far, and where it is read on: empty at its end. src/logic/accounts/files.ts.
    empty_sheet: { type: 'text', label: 'Sheet Without a Row', maxLength: 50, readonly: true, hidden: true },
    empty_next: { type: 'number', label: 'Read From', scale: 0, readonly: true, hidden: true },
    // Until a step after it is done: src/logic/accounts/export.ts.
    failure: { type: 'textarea', label: 'What Stopped It', readonly: true, maxLength: 1000, visibleWhen: P`has(record.failure) && record.failure != null`, inlineHelpText: 'HotERP tries again every minute.' },
    note: { type: 'text', label: 'Note', maxLength: 500 },
  },
  indexes: [{ fields: ['status', 'through'] }, { fields: ['busy'], unique: 'organization' }, { fields: ['clearing'] }],
});
