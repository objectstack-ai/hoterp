import { defineJob } from '@objectstack/spec';

/**
 * Card 10: rule 43. Every ten minutes the lines that wait take what has become free, the line promised earliest first.
 *
 * 5,000 waiting lines are to be served within 5 minutes (docs/stages/02/trials.md).
 *
 * It is switched off until that card has written it. A job body has no transaction yet, so the locks it needs hold nothing
 * (objectstack-ai/objectstack#44521): part 2A is not accepted before this job runs.
 */
export const ShareOutFreeStock = defineJob({
  name: 'erp_share_out_free_stock',
  label: 'Share Out Free Stock',
  description: 'Reserves what has become free for the orders that wait, every ten minutes.',
  enabled: false,
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 600_000, // the longest a job may run. A run goes on while it can serve, and stops by itself after eight minutes
  body: { language: 'js', source: `ctx.log.info('This is not built yet.');`, capabilities: ['log'] },
});
