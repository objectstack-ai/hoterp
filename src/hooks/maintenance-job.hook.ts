import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { jobKept } from '../logic/maintenance/guards.js';
import { tellAssigned } from '../logic/maintenance/notices.js';
import { jobGetsLines, jobMade } from '../logic/maintenance/plans.js';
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
  handler: jobKept,
  capabilities,
  timeoutMs: 30_000,
});

/**
 * Everything that belongs to a new job, whoever makes it: a person, Report a Fault, Make Job Now, Finish of another job or the maintenance check. These only insert
 * the job. The hooks run in the transaction of that insert.
 */
export const NewMaintenanceJob = defineHook({
  name: 'erp_maintenance_job_new',
  label: 'A new job takes over what its plan and its machine say',
  object: 'erp_maintenance_job',
  events: ['beforeInsert'],
  refusals: refusals('DOCUMENT_NOT_FOUND', 'MACHINE_INACTIVE', 'PLAN_INACTIVE', 'PLAN_HAS_JOB', 'PLAN_NOT_DUE', 'DOCUMENT_BUSY'),
  runAs: 'system',
  handler: jobMade,
  capabilities,
  timeoutMs: 30_000,
});
export const LinesOfNewMaintenanceJob = defineHook({
  name: 'erp_maintenance_job_lines',
  label: 'A new job gets the steps and parts of its plan, and whoever is given it is told',
  object: 'erp_maintenance_job',
  events: ['afterInsert'],
  onError: 'abort', // without its steps there is no job
  runAs: 'system',
  handler: jobGetsLines,
  capabilities,
  timeoutMs: 30_000,
});
export const TellWhoGetsMaintenanceJob = defineHook({
  name: 'erp_maintenance_job_given',
  label: 'Whoever is given a job is told',
  object: 'erp_maintenance_job',
  events: ['afterUpdate'],
  condition: P`record.assigned_to != null && record.assigned_to != previous.assigned_to`,
  onError: 'abort',
  runAs: 'system',
  handler: tellAssigned,
  capabilities,
  timeoutMs: 30_000,
});
