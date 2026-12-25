import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { makeExport, takeExportBack } from '../logic/accounts/export.js';
import { refusals } from '../posting/refusals.js';

/** Rules 90 to 92 of docs/stages/03/design.md. Card 15 of stage 3 owns this file. */
const what = 'every posted bill, credit and payment dated through a day, with matches and write-offs, that is in no export yet';

export const MakeAccountingExport = defineAction({
  name: 'erp_make_accounting_export',
  label: 'Export',
  objectName: 'erp_accounting_export',
  icon: 'file-output',
  type: 'script',
  variant: 'primary',
  locations: ['list'],
  requiredPermissions: ['erp_enter_money'],
  description: 'Collects every posted bill, credit and payment that is in no export yet, with matches and write-offs.',
  submitText: 'Export',
  params: [
    { name: 'through', label: 'Through', type: 'date', required: true, helpText: 'What is dated later waits for the next export.' },
    { name: 'note', label: 'Note', type: 'text' },
  ],
  refreshAfter: true,
  ai: { exposed: true, requiresConfirmation: true, description: `Makes an export for the accounting software of ${what}. The newest export can be taken back.` },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOT_BUILT_YET'),
  handler: makeExport,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});

export const TakeExportBack = defineAction({
  name: 'erp_take_export_back',
  label: 'Take Back',
  objectName: 'erp_accounting_export',
  icon: 'undo-2',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_manage_money'],
  visible: P`record.status == 'made'`,
  confirmText: 'Take {{ record.export_number }} back? What is in it goes into the next export again. Only the newest export can be taken back.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOT_BUILT_YET'),
  handler: takeExportBack,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});
