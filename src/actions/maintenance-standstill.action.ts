import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 5: rules 169 and 170, without a job. */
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
  ...notBuiltYet(['erp_work_on_maintenance']),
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
  ...notBuiltYet(['erp_work_on_maintenance']),
});
