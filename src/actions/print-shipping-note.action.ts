import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';

/** The page is src/pages/shipping-note.page.ts. */
export const PrintShippingNote = defineAction({
  name: 'erp_print_shipping_note',
  label: 'Print Shipping Note',
  objectName: 'erp_material_issue',
  icon: 'printer',
  type: 'url',
  order: 20,
  target: '/apps/erp_app/erp_material_issue/record/${ctx.recordId}/page/erp_shipping_note',
  locations: ['record'],
  visible: P`record.status == 'posted' && record.kind == 'issue' && has(record.work_order_operation) && record.work_order_operation != null`,
  description: 'What goes with the pieces and materials to the supplier.',
});
