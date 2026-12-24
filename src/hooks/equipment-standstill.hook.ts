import { defineHook } from '@objectstack/spec/data';
import { BY_PERSON } from '../maintenance/guards.js';
import { machineShowsStandstill, standstillEntered } from '../maintenance/standstills.js';
import { refusals } from '../posting/refusals.js';

const capabilities: ('api.read' | 'api.write')[] = ['api.read', 'api.write'];

/** Rules 169 and 171. ⛔ Card 5 writes in the shared texts and not here; a new refusal is the one thing to add to this file. */
export const KeepEquipmentStandstill = defineHook({
  name: 'erp_equipment_standstill_entered',
  label: 'Two standstills of a machine never overlap',
  object: 'erp_equipment_standstill',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  refusals: refusals('MACHINE_INACTIVE', 'STANDSTILL_IN_FUTURE', 'STANDSTILL_WITHOUT_LENGTH', 'DOCUMENT_BUSY'),
  runAs: 'system', // the hours are read-only for a person
  body: { language: 'js', source: BY_PERSON + standstillEntered, capabilities, timeoutMs: 30_000 },
});
export const ShowEquipmentStandstill = defineHook({
  name: 'erp_equipment_standstill_shown',
  label: 'A machine shows since when it stands still',
  object: 'erp_equipment_standstill',
  events: ['afterInsert', 'afterUpdate', 'afterDelete'],
  refusals: refusals('STANDSTILL_OVERLAPS', 'DOCUMENT_BUSY'),
  onError: 'abort',
  runAs: 'system',
  body: { language: 'js', source: machineShowsStandstill, capabilities, timeoutMs: 30_000 },
});
