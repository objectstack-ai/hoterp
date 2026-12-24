import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';

/** The pages are in src/pages. */
export const PrintJobSheet = defineAction({
  name: 'erp_print_job_sheet',
  label: 'Print Job Sheet',
  objectName: 'erp_work_order',
  icon: 'printer',
  type: 'url',
  order: 20,
  target: '/apps/erp_app/erp_work_order/record/${ctx.recordId}/page/erp_job_sheet',
  locations: ['record'],
  visible: P`record.status in ['released', 'finished']`,
  description: 'What to make, with the operations, their instructions and the materials.',
});

export const PrintMaterialList = defineAction({
  name: 'erp_print_material_list',
  label: 'Print Picking List',
  objectName: 'erp_work_order',
  icon: 'printer',
  type: 'url',
  order: 21,
  target: '/apps/erp_app/erp_work_order/record/${ctx.recordId}/page/erp_material_list',
  locations: ['record'],
  visible: P`record.status == 'released'`,
  description: 'The materials to fetch from the warehouse.',
});
