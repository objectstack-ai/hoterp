import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';
import { QUALITY_LOCKS } from '../quality/locks.js';
import { plansOfItem } from '../quality/plans.js';

/** Rule 201: the field offers only active plans, and an import or a call may name any. */
export const KeepPlansOfItem = defineHook({
  name: 'erp_item_inspection_plans',
  label: 'An item is inspected by an active plan',
  object: 'erp_item',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`(record.inspect_when_received != null && (previous == null || record.inspect_when_received != previous.inspect_when_received)) || (record.inspect_when_returned != null && (previous == null || record.inspect_when_returned != previous.inspect_when_returned)) || (record.inspect_when_made != null && (previous == null || record.inspect_when_made != previous.inspect_when_made))`,
  refusals: refusals('INSPECTION_PLAN_INACTIVE', 'DOCUMENT_BUSY'),
  runAs: 'system', // who keeps the items does not write a plan
  body: { language: 'js', source: QUALITY_LOCKS + plansOfItem, capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
});
