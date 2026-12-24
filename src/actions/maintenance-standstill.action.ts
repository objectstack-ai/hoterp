import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { LOCKS } from '../maintenance/locks.js';
import { CLOCK, STANDSTILLS } from '../maintenance/standstills.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rules 169 and 170, without a job. The body has the system's rights, so it checks for the caller that they may see the machine, which the platform read as the caller
 * for `ctx.record`, and that they work on maintenance. What the times may be is checked by the hook of the standstill (src/maintenance/standstills.ts).
 */
const body = (source: string) => ({
  language: 'js' as const,
  capabilities: ['api.read', 'api.write', 'api.transaction'] as ('api.read' | 'api.write' | 'api.transaction')[],
  timeoutMs: 30_000,
  source: `${LOCKS}${CLOCK}${STANDSTILLS}
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('erp_work_on_maintenance')) throw { code: 'NOT_ALLOWED' };
return ctx.api.transaction(async () => {
  const machine = await takeMachine(ctx.recordId);
  if (!machine) throw { code: 'DOCUMENT_NOT_FOUND' };
  ${source}
}, { require: true });
`,
});
const TIMES = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'STANDSTILL_IN_FUTURE'] as const;

export const MaintenanceStandsStill = defineAction({
  name: 'erp_maintenance_stands_still',
  label: 'Stands Still',
  objectName: 'erp_equipment',
  icon: 'circle-pause',
  type: 'script',
  order: 3,
  locations: ['record'],
  requiredPermissions: ['erp_work_on_maintenance'],
  visible: P`record.active == true && record.standing_still_since == null`,
  description: 'From when {{ record.name }} cannot be used.',
  submitText: 'Save',
  params: [
    { field: 'cause', objectOverride: 'erp_equipment_standstill', required: true },
    { name: 'since', label: 'Since', type: 'datetime', helpText: 'Leave empty for now.' },
    { field: 'note', objectOverride: 'erp_equipment_standstill' },
  ],
  successMessage: '{{ record.name }} stands still.',
  refreshAfter: true,
  refusals: refusals(...TIMES, 'MACHINE_INACTIVE', 'STANDS_STILL_ALREADY', 'STANDSTILL_OVERLAPS'),
  body: body(`const { begun } = await beginStandstill(machine, { since: input.since, cause: input.cause, note: input.note });
  if (!begun) throw { code: 'STANDS_STILL_ALREADY', params: { machine: machineOf(machine), from: (await clockWhereTheCompanyIs())(machine.standing_still_since) } };`),
});

export const MaintenanceRunsAgain = defineAction({
  name: 'erp_maintenance_runs_again',
  label: 'Runs Again',
  objectName: 'erp_equipment',
  icon: 'circle-play',
  type: 'script',
  order: 3,
  locations: ['record'],
  requiredPermissions: ['erp_work_on_maintenance'],
  visible: P`record.standing_still_since != null`,
  description: 'Ends the standstill of {{ record.name }}.',
  submitText: 'Save',
  params: [{ name: 'since', label: 'Since', type: 'datetime', helpText: 'Leave empty for now.' }],
  successMessage: '{{ record.name }} runs again.',
  refreshAfter: true,
  refusals: refusals(...TIMES, 'RUNS_ALREADY', 'STANDSTILL_WITHOUT_LENGTH'),
  body: body(`if (!(await goingOn(machine))) throw { code: 'RUNS_ALREADY', params: { machine: machineOf(machine) } };
  await endStandstill(machine, input.since);`),
});
