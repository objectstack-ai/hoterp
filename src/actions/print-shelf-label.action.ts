import { defineAction } from '@objectstack/spec/ui';

/** The page is src/pages/shelf-label.page.ts. */
export const PrintShelfLabel = defineAction({
  name: 'erp_print_shelf_label',
  label: 'Print Label',
  objectName: 'erp_shelf',
  icon: 'printer',
  type: 'url',
  order: 20,
  target: '/apps/erp_app/erp_shelf/record/${ctx.recordId}/page/erp_shelf_label',
  locations: ['record'],
  description: 'The code of the shelf as text and as a barcode.',
});
