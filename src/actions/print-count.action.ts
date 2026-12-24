import { defineAction } from '@objectstack/spec/ui';

export const PrintCount = defineAction({
  name: 'erp_print_count',
  label: 'Print Counting Sheet',
  objectName: 'erp_stock_count',
  icon: 'printer',
  type: 'url',
  target: '/apps/erp_app/erp_stock_count/record/${ctx.recordId}/page/erp_counting_sheet',
  order: 4,
  locations: ['record'],
  description: 'A list to write the counted quantities on.',
});
