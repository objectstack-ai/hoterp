import { defineHook } from '@objectstack/spec/data';
import { checkSaved, planKept, roomForChecks } from '../logic/quality/plans.js';
import { refusals } from '../posting/refusals.js';

const capabilities: ('api.read' | 'api.write')[] = ['api.read', 'api.write'];

/** Rule 201 for the plan. */
export const KeepInspectionPlan = defineHook({
  name: 'erp_inspection_plan_saved',
  label: 'A plan that is used stays',
  object: 'erp_inspection_plan',
  events: ['beforeUpdate', 'beforeDelete'],
  refusals: refusals('INSPECTION_PLAN_IN_USE', 'INSPECTION_PLAN_OF_OPERATIONS', 'INSPECTION_PLAN_KEPT', 'DOCUMENT_BUSY'),
  runAs: 'system',
  handler: planKept,
  capabilities,
  timeoutMs: 30_000,
});

/** The places of a plan's checks. */
export const KeepInspectionPlanCheck = defineHook({
  name: 'erp_inspection_plan_check_saved',
  label: 'A check has its place in its plan',
  object: 'erp_inspection_plan_check',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  refusals: refusals('LINE_STAYS', 'DOCUMENT_BUSY'),
  runAs: 'system',
  handler: checkSaved,
  capabilities,
  timeoutMs: 30_000,
});

/** Rule 201 for all checks of a plan together. */
export const RoomForInspectionPlanCheck = defineHook({
  name: 'erp_inspection_plan_check_room',
  label: 'A plan has room for 50 checks',
  object: 'erp_inspection_plan_check',
  events: ['afterInsert', 'afterUpdate'],
  onError: 'abort',
  refusals: refusals('INSPECTION_PLAN_FULL'),
  runAs: 'system',
  handler: roomForChecks,
  capabilities,
  timeoutMs: 30_000,
});
