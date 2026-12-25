import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { reorderLevelSaved } from '../logic/stock/reorder-levels.js';
import { refusals } from '../posting/refusals.js';

/**
 * Gives a reorder level the code of its item, to sort by, and its base unit, so that its quantities are shown with it. A service has none (rule 50). When a level is moved to another item or
 * warehouse, what the last check found is no longer about it and is emptied; the next check may then send a notice.
 * The hourly check changes neither item nor warehouse, so its writes do not start this.
 */
export const FillInReorderLevel = defineHook({
  name: 'erp_reorder_level_unit',
  label: "A reorder level has the item's code and base unit",
  object: 'erp_reorder_level',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`previous == null || record.item != previous.item || record.warehouse != previous.warehouse`,
  refusals: refusals('SERVICE_NOT_IN_STOCK'),
  handler: reorderLevelSaved,
  capabilities: ['api.read'],
  timeoutMs: 5_000,
});
