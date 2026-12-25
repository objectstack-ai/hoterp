import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { runsAgain, standsStill } from '../logic/maintenance/standstill-buttons.js';
import { refusals } from '../posting/refusals.js';

/** Rules 169 and 170, without a job. */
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
  handler: standsStill,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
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
  handler: runsAgain,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
