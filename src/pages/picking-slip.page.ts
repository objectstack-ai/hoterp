import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, linesOf, onPaper } from './on-paper.js';

/** What to fetch from the warehouse for a draft delivery. ⛔ Never a price. Opened by *Print Picking Slip*. */
export const PickingSlip = definePage({
  name: 'erp_picking_slip',
  label: 'Picking Slip',
  type: 'record',
  object: 'erp_delivery',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        heading({ en: 'Picking Slip', 'zh-Hans': '拣货单' }),
      ],
    },
    {
      name: 'main',
      components: [
        details(['delivery_number', 'delivery_date', 'warehouse', 'customer']),
        linesOf('erp_delivery_line', 'delivery', ['line_number', 'item_code', 'item', 'batch', 'quantity', 'unit', 'order_line']),
      ],
    },
  ],
});
