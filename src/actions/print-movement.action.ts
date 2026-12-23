import { defineAction } from '@objectstack/spec/ui';

export const PrintMovement = defineAction({
  name: 'erp_print_movement',
  label: 'Print Slip',
  objectName: 'erp_stock_movement',
  icon: 'printer',
  type: 'url',
  target: '/apps/erp_app/erp_stock_movement/record/${ctx.recordId}/page/erp_movement_slip',
  locations: ['record'],
  description: 'The slip that goes with the goods.',
});
