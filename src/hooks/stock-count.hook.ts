import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * Rules 8 and 12: a count changed or deleted while someone posts it is either posted as changed or the change is refused, and
 * *Counted At* is not later than now.
 *
 * Not built yet: it lets every change through.
 */
export const KeepCountWithDraft = defineHook({
  name: 'erp_count_of_draft',
  label: 'A count changes only while it is a draft',
  object: 'erp_stock_count',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  refusals: refusals('JUST_POSTED', 'DATE_IN_FUTURE'),
  body: { language: 'js', source: 'return;', capabilities: ['api.read', 'api.write'], timeoutMs: 5_000 },
});
