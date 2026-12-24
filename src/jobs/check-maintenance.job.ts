import { defineJob } from '@objectstack/spec';
import { tellOverdue } from '../maintenance/notices.js';
import { hoursSoFar } from '../maintenance/standstills.js';

/**
 * The maintenance check: rules 159, 160 and 171. First it makes the jobs of the plans that are due, then it writes what is overdue, both ways, and at last the hours of
 * what still stands still. ⛔ Card 3 writes the body here, switches it on and keeps the order; `tellOverdue` is card 7's and `hoursSoFar` card 5's.
 *
 * It only inserts a job, and the hooks of a new job do the rest, because this body has no transaction (objectstack-ai/objectstack#44521). It runs a quarter past the
 * hour, when the check of the reorder levels is done. What the skeleton measured: docs/stages/06-equipment/trials.md.
 */
export const CheckMaintenance = defineJob({
  name: 'erp_check_maintenance',
  label: 'Check Maintenance',
  description: 'Makes the maintenance jobs that are due and finds what is overdue, every hour.',
  enabled: false,
  schedule: { type: 'cron', expression: '15 * * * *' },
  timeoutMs: 600_000,
  body: {
    language: 'js',
    source: `
      ctx.log.info('This is not built yet.');
      ${tellOverdue}
      ${hoursSoFar}
    `,
    capabilities: ['log'],
  },
});
