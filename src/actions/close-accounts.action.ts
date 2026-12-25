import { defineAction } from '@objectstack/spec/ui';
import { closeAccounts } from '../logic/accounts/closing.js';
import { refusals } from '../posting/refusals.js';

/** Rules 86 to 89 of docs/stages/03/design.md. Card 14 of stage 3 owns this file. */
export const CloseAccounts = defineAction({
  name: 'erp_close_accounts',
  label: 'Close Accounts',
  objectName: 'erp_accounts_closing',
  icon: 'lock',
  type: 'script',
  variant: 'primary',
  locations: ['list'],
  requiredPermissions: ['erp_manage_money'],
  description: 'No bill, payment or cost dated through this day is posted any more, and the figures of the month are kept as they are. To open days again, enter an earlier day.',
  submitText: 'Close Accounts',
  params: [
    { name: 'closed_through', label: 'Closed Through', type: 'date', required: true, helpText: 'Earlier than today, and a day that stock is closed through.' },
    { name: 'note', label: 'Note', type: 'text' },
  ],
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOT_BUILT_YET'),
  handler: closeAccounts,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});
