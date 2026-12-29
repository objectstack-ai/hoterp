import { defineJob } from '@objectstack/spec';
import { clearExports } from '../logic/accounts/taking-back.js';

/** Rule 90 of docs/stages/03/design.md: what taking an export back has too much of for one button. Not in the job that finishes exports: a job may have 128 KB, and making one nearly fills it. */
export const ClearExports = defineJob({
  name: 'erp_clear_exports',
  label: 'Take Exports Back',
  description: 'Looks every minute for an export that is being taken back, and goes on with it.',
  schedule: { type: 'cron', expression: '* * * * *' },
  timeoutMs: 600_000,
  handler: clearExports,
  capabilities: ['api.read', 'api.write', 'api.transaction', 'log'],
});
