import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { LOCKS } from '../maintenance/locks.js';
import { meterKeepsUnit } from '../maintenance/meters.js';
import { machineRests } from '../maintenance/plans.js';
import { restingMachineRuns } from '../maintenance/standstills.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 151: a machine rests only when it has no unfinished job, and one that rests does not stand still any more.
 *
 * ⛔ Cards write in the shared texts and not here: `machineRests` is card 3's, `restingMachineRuns` card 5's. A new refusal is the one thing to add to this file.
 */
export const RestingEquipment = defineHook({
  name: 'erp_equipment_that_rests',
  label: 'A machine with an unfinished job stays active',
  object: 'erp_equipment',
  events: ['beforeUpdate'],
  condition: P`record.active != true && previous.active == true`,
  refusals: refusals('MACHINE_HAS_JOBS', 'DOCUMENT_BUSY'),
  runAs: 'system',
  body: {
    language: 'js',
    source: LOCKS + machineRests + restingMachineRuns,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 30_000,
  },
});

/**
 * A machine is deleted only while nothing names it. The platform looks for that (`deleteBehavior: 'restrict'`), after this hook and in the same transaction; the
 * hook only takes the machine first, as whatever makes a job, a plan or a standstill of it does. So one that is being made is waited for and then found.
 */
export const DeletedEquipment = defineHook({
  name: 'erp_equipment_deleted',
  label: 'A machine is not deleted under a job that is being made',
  object: 'erp_equipment',
  events: ['beforeDelete'],
  refusals: refusals('DOCUMENT_BUSY'),
  runAs: 'system',
  body: { language: 'js', source: `${LOCKS}await takeMachine(ctx.previous.id);`, capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
});

/** A machine has a meter when it has a unit, so an empty text, which only the API can send, is no unit. */
export const EmptyMeterUnit = defineHook({
  name: 'erp_equipment_meter_unit_empty',
  label: 'An empty unit is no unit',
  object: 'erp_equipment',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`has(record.meter_unit) && record.meter_unit != null && isBlank(record.meter_unit)`,
  body: { language: 'js', source: 'ctx.input.meter_unit = null;', capabilities: [], timeoutMs: 30_000 },
});

/** Rule 151: readings and plans by run are in the unit of the meter. */
export const KeepMeterUnit = defineHook({
  name: 'erp_equipment_meter_unit',
  label: 'The unit of a meter stays once it is used',
  object: 'erp_equipment',
  events: ['beforeUpdate'],
  condition: P`(has(record.meter_unit) ? record.meter_unit : null) != (has(previous.meter_unit) ? previous.meter_unit : null)`,
  refusals: refusals('METER_UNIT_STAYS', 'DOCUMENT_BUSY'),
  runAs: 'system',
  body: { language: 'js', source: meterKeepsUnit, capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
});
