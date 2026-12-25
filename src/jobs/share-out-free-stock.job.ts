import { defineJob } from '@objectstack/spec';
import { shareOutFreeStock } from '../logic/stock/share-out.js';

/**
 * Rule 43 of docs/stages/02/design.md: every ten minutes the lines that wait take what has become free, the line promised earliest first. The materials
 * of a work order wait with them, by the day on which it starts. With *reserve at most n days ahead* in the settings, what is due later waits for its day.
 *
 * A run serves the first 5,000 lines whose turn it is, then the next, as long as it can serve somebody. It stops by itself after eight minutes, and the next one goes
 * on where it ended: whoever was served does not wait any more. Several servers on one database may run it at the same moment: each line is read again when its
 * order and its goods are held, so what is free is given once.
 */
export const ShareOutFreeStock = defineJob({
  name: 'erp_share_out_free_stock',
  label: 'Share Out Free Stock',
  description: 'Reserves what has become free for the orders that wait and whose day is near enough, every ten minutes.',
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 600_000, // the longest a job may run
  handler: shareOutFreeStock,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
});
