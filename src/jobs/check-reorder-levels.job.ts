import { defineJob } from '@objectstack/spec';
import { NOT_BUILT_YET } from '../posting/refusals.js';

/**
 * Rule 24: works out for every reorder level of an active item and warehouse what can be used, whether that is low and how much
 * to order. The notice is a flow that starts when a level becomes low.
 *
 * Not built yet, and switched off: an hourly failure would fill the log.
 */
export const CheckReorderLevels = defineJob({
  name: 'erp_check_reorder_levels',
  label: 'Check Reorder Levels',
  description: 'Finds what runs low, every hour.',
  schedule: { type: 'cron', expression: '0 * * * *' },
  enabled: false,
  timeoutMs: 60_000,
  body: { language: 'js', source: NOT_BUILT_YET, capabilities: ['api.read', 'api.write'], memoryMb: 64 },
});
