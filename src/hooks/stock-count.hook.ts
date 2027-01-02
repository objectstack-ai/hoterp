import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { countSaved } from '../logic/stock/count-as-saved.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rules 8, 12 and 20: a count changed or deleted while someone posts it is either posted as changed or the change is refused,
 * *Counted At* is not later than now, the warehouse stays once something was counted in it, and what the system held is worked out again
 * for another *Counted At*. Its shelf is one of its warehouse, and stays as the warehouse does.
 *
 * It writes to the count on condition that it is still a draft. That write waits for a posting under way, and because it is in one
 * transaction with the change, posting waits for the change. The write of an action passes: an action does this by itself.
 *
 * The line hook writes a new last line number for every line that joins. The `condition` spares those a sandbox. A person cannot skip
 * the hook that way: the number is read-only, and the platform takes it out of what a person writes before it evaluates the condition.
 */
export const KeepCountWithDraft = defineHook({
  name: 'erp_count_of_draft',
  label: 'A count changes only while it is a draft',
  object: 'erp_stock_count',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null || record.last_line_number == previous.last_line_number`,
  runAs: 'system', // the status is read-only for a person
  refusals: refusals('JUST_POSTED', 'DATE_IN_FUTURE', 'WAREHOUSE_STAYS', 'SHELF_NOT_POSSIBLE'),
  handler: countSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
