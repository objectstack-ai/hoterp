import { defineJob } from '@objectstack/spec';
import { checkReorderLevels } from '../logic/stock/check-levels.js';

/**
 * Rule 24, with rule 48 of docs/stages/02/design.md: works out for every reorder level what can be used, what is projected once every order has
 * moved, whether that is low and how much to order. A level whose item or warehouse is inactive is not low and has none of these quantities. One whose item is
 * planned by need is not low either, and only says what can be used and what is held.
 *
 * It writes only the levels whose result has changed. On PostgreSQL a check of 10,000 levels beside 100,000 order lines and 10,000 work orders that finds nothing new takes
 * about 3 seconds, and one that changes many takes about 20 ms for each, or 50 ms where it also sends a notice. So a run may reach its limit when some ten
 * thousand change at once. The next one finishes it, because what this one has written is then unchanged.
 *
 * Rule 25: a level that is low gets one `erp_low_stock_notice` for the moment it became low, its hook writes the words, and a flow sends them. The rows are
 * compared with what the levels say in the database and not with what this run has written. So several servers may check at the same
 * time, each at the full hour, and the next check makes up for a server that stopped half way. The platform only keeps one server from
 * starting a check while its last is still at work, and `trigger()` of the job service not even that.
 *
 * Rule 42 of docs/stages/02/design.md: it also writes a notice for every place where more is reserved than can be used, with a level or without one.
 */
export const CheckReorderLevels = defineJob({
  name: 'erp_check_reorder_levels',
  label: 'Check Reorder Levels',
  description: 'Finds what runs low, every hour.',
  schedule: { type: 'cron', expression: '0 * * * *' },
  timeoutMs: 600_000,
  handler: checkReorderLevels,
  capabilities: ['api.read', 'api.write'],
});
