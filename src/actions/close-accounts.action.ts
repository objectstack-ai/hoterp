import { defineAction } from '@objectstack/spec/ui';
import { closeAccounts } from '../logic/accounts/closing.js';
import { CLOSED_FIELDS } from '../money/closing.js';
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
  requiredPermissions: ['erp_manage_money', 'erp_see_costs'],
  description: 'No bill, payment or cost dated through this day is posted any more, and the figures of the month are kept as they are. To open days again, enter an earlier day.',
  submitText: 'Close Accounts',
  params: [
    { name: 'closed_through', label: 'Closed Through', type: 'date', required: true, helpText: 'Earlier than today, and a day that stock is closed through.' },
    { name: 'close_anyway', label: 'Close Anyway', type: 'boolean', helpText: 'Only when Close Accounts was refused for differences, for corrections that are not posted or for a check that was not done. It is kept that you closed all the same.' },
    { name: 'note', label: 'Note', type: 'text' },
  ],
  refreshAfter: true,
  resultDialog: { title: 'Accounts', description: 'A draft that is dated in a closed period can be posted only with a later date.', acknowledge: 'Close', fields: CLOSED_FIELDS },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ACCOUNTS_NOT_CLOSED', 'EXCHANGE_RATE_MISSING', 'COMPANY_CURRENCY_MISSING'),
  handler: closeAccounts,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
