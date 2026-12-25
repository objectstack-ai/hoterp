import { defineHook } from '@objectstack/spec/data';
import { jobPartSaved } from '../logic/maintenance/parts.js';
import { jobStepSaved } from '../logic/maintenance/steps.js';
import { jobLineWrittenByHand } from '../maintenance/written-by-hand.js';
import { refusals } from '../posting/refusals.js';

const events: ('beforeInsert' | 'beforeUpdate' | 'beforeDelete')[] = ['beforeInsert', 'beforeUpdate', 'beforeDelete'];
const capabilities: ('api.read' | 'api.write')[] = ['api.read', 'api.write'];

/** The steps and parts of a job change only while the job is not finished (EX-06-55). */
export const KeepMaintenanceJobStep = defineHook({
  name: 'erp_maintenance_job_step_saved',
  label: 'A step changes only while its job is not finished',
  object: 'erp_maintenance_job_step',
  events,
  condition: jobLineWrittenByHand('repair'),
  refusals: refusals('JOB_JUST_CLOSED', 'LINE_STAYS', 'STEP_STAYS', 'DOCUMENT_BUSY'),
  runAs: 'system', // the status of the job is read-only for a person
  handler: jobStepSaved,
  capabilities,
  timeoutMs: 30_000,
});
export const KeepMaintenanceJobPart = defineHook({
  name: 'erp_maintenance_job_part_saved',
  label: 'A part changes only while its job is not finished',
  object: 'erp_maintenance_job_part',
  events,
  condition: jobLineWrittenByHand('movement_line'),
  refusals: refusals(
    'JOB_JUST_CLOSED', 'LINE_STAYS', 'DOCUMENT_BUSY', 'PART_ASKED_FOR', 'QUANTITY_NOT_ABOVE_ZERO', 'TOO_MANY_DECIMALS', 'UNIT_NOT_OF_ITEM', 'SERVICE_NOT_IN_STOCK',
  ),
  runAs: 'system',
  handler: jobPartSaved,
  capabilities,
  timeoutMs: 30_000,
});
