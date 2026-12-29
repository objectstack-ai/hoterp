import { defineAction } from '@objectstack/spec/ui';

/** The page of a margin has the line of the bill as its title, and a title leads nowhere. */
export const ShowLineOfBill = defineAction({
  name: 'erp_show_line_of_bill',
  label: 'Show the Line of the Bill',
  objectName: 'erp_sales_margin',
  icon: 'file-text',
  type: 'url',
  // On a page the record that a field names is there as a whole.
  target: '/apps/erp_app/erp_sales_bill_line/record/${record.sales_bill_line.id}',
  locations: ['record'],
  description: 'Opens the line of the bill that this margin is worked out for.',
});
