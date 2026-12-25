import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { BY_PERSON, jobStays, UNFINISHED_JOB, unfinishedOnly } from '../maintenance/guards.js';
import { LOCKS } from '../maintenance/locks.js';
import { tellAssigned } from '../maintenance/notices.js';
import { jobOfPlan, linesOfPlan } from '../maintenance/plans.js';
import { jobOfStandingMachine } from '../maintenance/standstills.js';
import { refusals } from '../posting/refusals.js';

const capabilities: ('api.read' | 'api.write')[] = ['api.read', 'api.write'];

/**
 * A change that a person saves while someone finishes or cancels the job is either part of that or refused (EX-06-55). What stays as it was is told by the
 * fields themselves: the machine, and what comes from a plan.
 */
export const KeepUnfinishedMaintenanceJob = defineHook({
  name: 'erp_maintenance_job_unfinished',
  label: 'A job changes only while it is not finished, and is never deleted',
  object: 'erp_maintenance_job',
  events: ['beforeUpdate', 'beforeDelete'],
  refusals: refusals('JOB_STAYS', 'JOB_JUST_CLOSED', 'DOCUMENT_BUSY'),
  runAs: 'system', // the status is read-only for a person
  body: { language: 'js', source: BY_PERSON + jobStays + UNFINISHED_JOB + unfinishedOnly, capabilities, timeoutMs: 30_000 },
});

/**
 * Everything that belongs to a new job, whoever makes it: a person, Report a Fault, Make Job Now, Finish of another job or the maintenance check. These only insert
 * the job. The hooks run in the transaction of that insert, which the check has none of (objectstack-ai/objectstack#44521).
 *
 * ⛔ Cards write in the shared texts and not here: `jobOfPlan` and `linesOfPlan` are card 3's, `jobOfStandingMachine` card 5's, `tellAssigned` card 7's. A new
 * refusal is the one thing to add to this file.
 */
export const NewMaintenanceJob = defineHook({
  name: 'erp_maintenance_job_new',
  label: 'A new job takes over what its plan and its machine say',
  object: 'erp_maintenance_job',
  events: ['beforeInsert'],
  refusals: refusals('DOCUMENT_NOT_FOUND', 'MACHINE_INACTIVE', 'PLAN_INACTIVE', 'PLAN_HAS_JOB', 'PLAN_NOT_DUE', 'DOCUMENT_BUSY'),
  runAs: 'system',
  body: { language: 'js', source: LOCKS + jobOfPlan + jobOfStandingMachine, capabilities, timeoutMs: 30_000 },
});
export const LinesOfNewMaintenanceJob = defineHook({
  name: 'erp_maintenance_job_lines',
  label: 'A new job gets the steps and parts of its plan',
  object: 'erp_maintenance_job',
  events: ['afterInsert'],
  onError: 'abort', // without its steps there is no job
  runAs: 'system',
  body: { language: 'js', source: linesOfPlan, capabilities, timeoutMs: 30_000 },
});
export const TellWhoGetsMaintenanceJob = defineHook({
  name: 'erp_maintenance_job_given',
  label: 'Whoever is given a job is told',
  object: 'erp_maintenance_job',
  events: ['afterInsert', 'afterUpdate'],
  condition: P`record.assigned_to != null && (previous == null || record.assigned_to != previous.assigned_to)`,
  priority: 200, // after the lines
  onError: 'abort',
  runAs: 'system',
  body: { language: 'js', source: tellAssigned, capabilities, timeoutMs: 30_000 },
});
