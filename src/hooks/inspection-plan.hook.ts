import { defineHook } from '@objectstack/spec/data';
import { lineOf } from '../maintenance/guards.js';
import { refusals } from '../posting/refusals.js';
import { QUALITY_LOCKS } from '../quality/locks.js';
import { planSaved, roomForChecks } from '../quality/plans.js';

const capabilities: ('api.read' | 'api.write')[] = ['api.read', 'api.write'];
const BY_PERSON = `${QUALITY_LOCKS}
      const byPerson = Boolean(ctx.user && !ctx.session?.isSystem);
`;

/** Rule 201 for the plan. ⛔ Card 3 writes in `planSaved` and not here; a new refusal is the one thing to add to this file. */
export const KeepInspectionPlan = defineHook({
  name: 'erp_inspection_plan_saved',
  label: 'A plan that is used stays',
  object: 'erp_inspection_plan',
  events: ['beforeUpdate', 'beforeDelete'],
  refusals: refusals('INSPECTION_PLAN_IN_USE', 'INSPECTION_PLAN_KEPT', 'DOCUMENT_BUSY'),
  runAs: 'system',
  body: { language: 'js', source: QUALITY_LOCKS + planSaved, capabilities, timeoutMs: 30_000 },
});

/** The places of a plan's checks. */
export const KeepInspectionPlanCheck = defineHook({
  name: 'erp_inspection_plan_check_saved',
  label: 'A check has its place in its plan',
  object: 'erp_inspection_plan_check',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  refusals: refusals('LINE_STAYS', 'DOCUMENT_BUSY'),
  runAs: 'system',
  body: {
    language: 'js',
    source: BY_PERSON + lineOf({ object: 'erp_inspection_plan_check', field: 'inspection_plan', called: 'plan', taken: 'takeInspectionPlan', counter: 'last_check' }),
    capabilities,
    timeoutMs: 30_000,
  },
});

/** ⛔ `roomForChecks` is card 3's. */
export const RoomForInspectionPlanCheck = defineHook({
  name: 'erp_inspection_plan_check_room',
  label: 'A plan has room for 50 checks',
  object: 'erp_inspection_plan_check',
  events: ['afterInsert', 'afterUpdate'],
  onError: 'abort',
  refusals: refusals('INSPECTION_PLAN_FULL'),
  runAs: 'system',
  body: { language: 'js', source: roomForChecks, capabilities, timeoutMs: 30_000 },
});
