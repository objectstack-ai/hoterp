import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';

/** The pages are in src/pages. */
export const PrintPickingSlip = defineAction({
  name: 'erp_print_picking_slip',
  label: 'Print Picking Slip',
  objectName: 'erp_delivery',
  icon: 'printer',
  type: 'url',
  order: 20,
  target: '/apps/erp_app/erp_delivery/record/${ctx.recordId}/page/erp_picking_slip',
  locations: ['record'],
  visible: P`record.status == 'draft' && record.kind == 'delivery'`,
  description: 'What to fetch from the warehouse.',
});

export const PrintDeliveryNote = defineAction({
  name: 'erp_print_delivery_note',
  label: 'Print Delivery Note',
  objectName: 'erp_delivery',
  icon: 'printer',
  type: 'url',
  order: 21,
  target: '/apps/erp_app/erp_delivery/record/${ctx.recordId}/page/erp_delivery_note',
  locations: ['record'],
  visible: P`record.status == 'posted'`,
  description: 'The note that goes with the goods.',
});
