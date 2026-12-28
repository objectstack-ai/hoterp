import { defineJob } from '@objectstack/spec';
import { workOnExports } from '../logic/accounts/export.js';

/** Rule 90 of docs/stages/03/design.md: what an export has too much of for one button, and what a server left when it stopped. src/logic/accounts/export.ts says how two servers keep out of each other's way. */
export const WorkOnExports = defineJob({
  name: 'erp_work_on_exports',
  label: 'Finish Exports',
  description: 'Looks every minute for an export that is not finished, and goes on with it.',
  schedule: { type: 'cron', expression: '* * * * *' },
  timeoutMs: 600_000,
  handler: workOnExports,
  capabilities: ['api.read', 'api.write', 'api.transaction', 'log'],
});
