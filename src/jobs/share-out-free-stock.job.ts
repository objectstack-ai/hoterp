import { defineJob } from '@objectstack/spec';

/**
 * Card 10: rule 43. Every ten minutes the lines that wait take what has become free, the line promised earliest first.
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
  timeoutMs: 60_000, // a run stops by itself after 20 seconds
  body: { language: 'js', source: `ctx.log.info('This is not built yet.');`, capabilities: ['log'] },
});
