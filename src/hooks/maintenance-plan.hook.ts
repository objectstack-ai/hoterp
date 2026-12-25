import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { BY_PERSON, itemOfPart, lineOf, PLAN_PARTS, PLAN_STEPS, planLineWrittenByHand } from '../maintenance/guards.js';
import { machineNeedsMeter } from '../maintenance/meters.js';
import { partOfPlan } from '../maintenance/parts.js';
import { planSaved, roomOnPlan } from '../maintenance/plans.js';
import { refusals } from '../posting/refusals.js';

const events: ('beforeInsert' | 'beforeUpdate' | 'beforeDelete')[] = ['beforeInsert', 'beforeUpdate', 'beforeDelete'];
const capabilities: ('api.read' | 'api.write')[] = ['api.read', 'api.write'];

/** Rules 156 and 161 for the plan. ⛔ Card 3 writes in `planSaved` and not here; a new refusal is the one thing to add to this file. */
export const KeepMaintenancePlan = defineHook({
  name: 'erp_maintenance_plan_saved',
  label: 'A plan knows when it is next due',
  object: 'erp_maintenance_plan',
  events,
  refusals: refusals('PLAN_KEEPS_JOBS', 'MACHINE_WITHOUT_METER', 'FIRST_RUN_MISSING', 'DOCUMENT_BUSY'),
  runAs: 'system', // next due is read-only for a person
  body: { language: 'js', source: BY_PERSON + planSaved, capabilities, timeoutMs: 30_000 },
});

/** Whether a plan of the machine goes by its meter. Only when that may have changed: many plans go by time alone, and every Finish writes on the plan too. */
const byMeter = {
  object: 'erp_maintenance_plan',
  onError: 'abort' as const,
  runAs: 'system' as const,
  body: { language: 'js' as const, source: machineNeedsMeter, capabilities, timeoutMs: 30_000 },
};
export const DeletedPlanNeedsNoMeter = defineHook({
  ...byMeter, name: 'erp_maintenance_plan_by_meter_deleted', label: 'A machine knows that a plan by its meter is gone', events: ['afterDelete'],
});
export const MachineNeedsMeter = defineHook({
  ...byMeter,
  name: 'erp_maintenance_plan_by_meter',
  label: 'A machine knows whether a plan goes by its meter',
  events: ['afterInsert', 'afterUpdate'],
  condition: P`previous == null ? has(record.every_run) && record.every_run != null : record.active != previous.active || (has(record.every_run) ? record.every_run : null) != (has(previous.every_run) ? previous.every_run : null)`,
});

/** The places of a plan's steps and parts. ⛔ `partOfPlan` is card 6's. */
export const KeepMaintenancePlanStep = defineHook({
  name: 'erp_maintenance_plan_step_saved',
  label: 'A step has its place in its plan',
  object: 'erp_maintenance_plan_step',
  events,
  condition: planLineWrittenByHand,
  refusals: refusals('LINE_STAYS', 'DOCUMENT_BUSY'),
  runAs: 'system',
  body: { language: 'js', source: BY_PERSON + lineOf(PLAN_STEPS), capabilities, timeoutMs: 30_000 },
});
export const KeepMaintenancePlanPart = defineHook({
  name: 'erp_maintenance_plan_part_saved',
  label: 'A part has its place in its plan',
  object: 'erp_maintenance_plan_part',
  events,
  condition: planLineWrittenByHand,
  refusals: refusals('LINE_STAYS', 'DOCUMENT_BUSY', 'QUANTITY_NOT_ABOVE_ZERO', 'TOO_MANY_DECIMALS', 'UNIT_NOT_OF_ITEM', 'SERVICE_NOT_IN_STOCK'),
  runAs: 'system',
  body: { language: 'js', source: BY_PERSON + lineOf(PLAN_PARTS) + itemOfPart + partOfPlan, capabilities, timeoutMs: 30_000 },
});

/** A plan has at most 100 steps and 50 parts. ⛔ `roomOnPlan` is card 3's. */
const room = { events: ['afterInsert'] as 'afterInsert'[], condition: planLineWrittenByHand, onError: 'abort' as const, refusals: refusals('PLAN_TOO_LONG'), runAs: 'system' as const };
export const RoomForMaintenancePlanStep = defineHook({
  name: 'erp_maintenance_plan_step_room',
  label: 'A plan has room for 100 steps',
  object: 'erp_maintenance_plan_step',
  ...room,
  body: { language: 'js', source: roomOnPlan('steps'), capabilities, timeoutMs: 30_000 },
});
export const RoomForMaintenancePlanPart = defineHook({
  name: 'erp_maintenance_plan_part_room',
  label: 'A plan has room for 50 parts',
  object: 'erp_maintenance_plan_part',
  ...room,
  body: { language: 'js', source: roomOnPlan('parts'), capabilities, timeoutMs: 30_000 },
});
