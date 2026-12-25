import { defineJob } from '@objectstack/spec';
import { checkMaintenance } from '../logic/maintenance/check.js';

/** Rules 159, 160 and 171. It runs a quarter past the hour, when the check of the reorder levels is done. */
export const CheckMaintenance = defineJob({
  name: 'erp_check_maintenance',
  label: 'Check Maintenance',
  description: 'Makes the maintenance jobs that are due and finds what is overdue, every hour.',
  schedule: { type: 'cron', expression: '15 * * * *' },
  handler: checkMaintenance,
  capabilities: ['api.read', 'api.write', 'log'],
  timeoutMs: 600_000,
});
