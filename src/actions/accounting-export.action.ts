import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { makeExport } from '../logic/accounts/export.js';
import { takeExportBack } from '../logic/accounts/taking-back.js';
import { refusals } from '../posting/refusals.js';

/** Rules 90 to 92 of docs/stages/03/design.md. Card 15 of stage 3 owns this file. */
const what = 'every posted bill, credit and payment dated through a day, with matches and write-offs, that is in no export yet';
const works = { capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const, 'log' as const], timeoutMs: 30_000 };

export const MakeAccountingExport = defineAction({
  name: 'erp_make_accounting_export',
  // Not *Export*: the button of the platform beside it, which saves the list itself, is called that.
  label: 'Make Export',
  objectName: 'erp_accounting_export',
  icon: 'file-output',
  type: 'script',
  variant: 'primary',
  locations: ['list'],
  requiredPermissions: ['erp_enter_money', 'erp_see_costs'], // the cost journal is worked out with it
  description: 'Collects every posted bill, credit and payment that is in no export yet, with matches and write-offs.',
  submitText: 'Make Export',
  params: [
    { name: 'through', label: 'Through', type: 'date', required: true, helpText: 'What is dated later waits for the next export.' },
    { name: 'note', label: 'Note', type: 'text' },
  ],
  successMessage: '{{ result.export_number }} is made.',
  outcomeMessages: {
    empty: '{{ result.export_number }} is empty: nothing dated through that day was left to export.',
    goes_on: '{{ result.export_number }} has a lot in it and is being made in the background. Its files can be downloaded when its status is Made.',
    stopped: '{{ result.export_number }} stopped with an error, and its page says which. HotERP tries again every minute. An accounts manager can take it back.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_accounting_export/record/${result.id}' },
  ai: {
    exposed: true, requiresConfirmation: true,
    description: `Makes an export for the accounting software of ${what}. A large one is finished some minutes later: its status says when. The newest export can be taken back.`,
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DATE_IN_FUTURE', 'EXPORT_BUSY'),
  handler: makeExport,
  ...works,
});

export const TakeExportBack = defineAction({
  name: 'erp_take_export_back',
  label: 'Take Back',
  objectName: 'erp_accounting_export',
  icon: 'undo-2',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_manage_money'],
  visible: P`record.status == 'made' || (record.status == 'making' && has(record.failure) && record.failure != null)`,
  confirmText: 'Take {{ record.export_number }} back? Its files are deleted, and what is in it goes into the next export again. Only the newest export can be taken back.',
  successMessage: '{{ result.export_number }} is taken back.',
  outcomeMessages: {
    goes_on: '{{ result.export_number }} is being taken back in the background. Its status says when it is done.',
    stopped: '{{ result.export_number }} is not taken back yet: it stopped with an error, and its page says which. HotERP tries again every minute.',
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'EXPORT_BUSY', 'EXPORT_NOT_MADE', 'EXPORT_NOT_NEWEST'),
  handler: takeExportBack,
  ...works,
});

/** Rule 90: only the files of an export that is made are downloaded. The platform writes a file from the rows of a list, with the headings in the language of the reader. The browser asks for it with the rights of whoever is signed in. */
const download = (format: 'csv' | 'xlsx', rows: string) =>
  `/api/v1/data/${rows}/export?format=${format}&fields=\${record.columns}&orderby=row_number:asc&limit=50000&filter={"export_file":"\${record.id}"}`;
const file = {
  objectName: 'erp_export_file', type: 'url' as const, icon: 'download', locations: ['record' as const, 'record_row' as const], requiredPermissions: ['erp_enter_money'],
};
const spreadsheet = { ...file, visible: P`record.export_status == 'made' && record.sheet != 'quickbooks_invoices' && (record.sheet != 'cost_journal' || current_user.hasCapability('erp_see_costs'))` };
const invoices = { ...file, visible: P`record.export_status == 'made' && record.sheet == 'quickbooks_invoices'` };
export const DownloadExcel = defineAction({ ...spreadsheet, name: 'erp_download_excel', label: 'For Excel', order: 1, target: download('xlsx', 'erp_export_row') });
export const DownloadCsv = defineAction({ ...spreadsheet, name: 'erp_download_csv', label: 'CSV', order: 2, target: download('csv', 'erp_export_row') });
/** Its headings are English in every language: src/translations/zh-Hans/objects/export-invoice-row.ts. */
export const DownloadInvoices = defineAction({ ...invoices, name: 'erp_download_invoices', label: 'CSV for QuickBooks Online', order: 1, target: download('csv', 'erp_export_invoice_row') });
