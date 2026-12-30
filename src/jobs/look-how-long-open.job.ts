import { defineJob } from '@objectstack/spec';
import { lookHowLongOpen } from '../logic/accounts/open-since.js';

/** Rule 411 of docs/stages/07/design.md. A closing and a change in Settings are seen at once (src/hooks/open-since.hook.ts). This is for a company that never closed. */
export const LookHowLongOpen = defineJob({
  name: 'erp_look_how_long_open',
  label: 'Look How Long Stock and Accounts Are Open',
  description: 'Keeps since which day stock and accounts are open, every hour, for the reminder to close.',
  schedule: { type: 'cron', expression: '25 * * * *' },
  timeoutMs: 300_000,
  handler: lookHowLongOpen,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
});
