import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, linesOf, onPaper } from './on-paper.js';

/** The note that goes with the goods. ⛔ Never a price. Opened by *Print Delivery Note*. */
export const DeliveryNote = definePage({
  name: 'erp_delivery_note',
  label: 'Delivery Note',
  type: 'record',
  object: 'erp_delivery',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        heading({ en: 'Delivery Note', 'zh-Hans': '送货单' }),
      ],
    },
    {
      name: 'main',
      components: [
        details(['delivery_number', 'delivery_date', 'customer', 'delivery_address', 'note']),
        linesOf('erp_delivery_line', 'delivery', ['line_number', 'item_code', 'item', 'batch', 'quantity', 'unit', 'order_line']),
      ],
    },
  ],
});
