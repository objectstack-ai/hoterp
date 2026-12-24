import { defineAction } from '@objectstack/spec/ui';

/** The page is in src/pages. */
export const PrintMaintenanceJob = defineAction({
  name: 'erp_print_maintenance_job',
  label: 'Print Job Sheet',
  objectName: 'erp_maintenance_job',
  icon: 'printer',
  type: 'url',
  order: 20,
  target: '/apps/erp_app/erp_maintenance_job/record/${ctx.recordId}/page/erp_maintenance_job_sheet',
  locations: ['record'],
  description: 'Steps and parts, for whoever works on paper.',
});
