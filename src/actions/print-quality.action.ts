import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';

/** The pages are in src/pages. */
export const PrintInspection = defineAction({
  name: 'erp_print_inspection',
  label: 'Print Inspection Sheet',
  objectName: 'erp_inspection',
  icon: 'printer',
  type: 'url',
  order: 20,
  target: '/apps/erp_app/erp_inspection/record/${ctx.recordId}/page/erp_inspection_sheet',
  locations: ['record'],
  description: 'Empty to fill in on paper, or with its results.',
});

/** Only for pieces in the workshop: goods in stock have the slip of their receipt, which marks what waits. */
export const PrintWaitingLabel = defineAction({
  name: 'erp_print_inspection_label',
  label: 'Print Label',
  objectName: 'erp_inspection',
  icon: 'printer',
  type: 'url',
  order: 21,
  target: '/apps/erp_app/erp_inspection/record/${ctx.recordId}/page/erp_waiting_label',
  locations: ['record'],
  visible: P`has(record.operation) && record.operation != null && record.status in ['open', 'in_progress']`,
  description: 'For the pieces, so that nobody takes them on before they are inspected.',
});

export const PrintHeldLabel = defineAction({
  name: 'erp_print_held_label',
  label: 'Print Label',
  objectName: 'erp_hold',
  icon: 'printer',
  type: 'url',
  order: 20,
  target: '/apps/erp_app/erp_hold/record/${ctx.recordId}/page/erp_held_label',
  locations: ['record'],
  description: 'For the goods, so that everybody sees that they are held.',
});

export const PrintComplaint = defineAction({
  name: 'erp_print_complaint',
  label: 'Print Complaint',
  objectName: 'erp_hold',
  icon: 'file-text',
  type: 'url',
  order: 21,
  target: '/apps/erp_app/erp_hold/record/${ctx.recordId}/page/erp_complaint',
  locations: ['record'],
  visible: P`has(record.supplier) && record.supplier != null`,
  description: 'What is wrong, with the pictures, for the supplier.',
});
