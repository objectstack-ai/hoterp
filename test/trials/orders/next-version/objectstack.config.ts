import { defineStack } from '@objectstack/spec';
import hoterp from '../../../../objectstack.config';

/** The app as a later version ships it: with another version number and another label on the print of a sales order. */
export default defineStack({
  ...hoterp,
  manifest: { ...hoterp.manifest!, version: '0.2.0' },
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  pages: hoterp.pages!.map((page) => (page.name === 'erp_sales_order_print' || page.name === 'erp_picking_slip' ? { ...page, label: `${page.label} of the next version` } : page)),
});
