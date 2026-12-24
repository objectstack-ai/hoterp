import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { LOCKS } from '../maintenance/locks.js';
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
