import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, linesOf, onPaper } from './on-paper.js';

const TO_PICK = "record.status == 'draft' && record.kind == 'delivery'";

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
        heading('Picking Slip ${record.delivery_number}', TO_PICK),
        // No button leads here. Goods that have left already must not be fetched once more.
        heading('${record.delivery_number}, Nothing to Pick', `!(${TO_PICK})`),
      ],
    },
    {
      name: 'main',
      components: [
        details(['delivery_date', 'warehouse', 'customer', 'delivery_address', 'note']),
        linesOf('erp_lines', 'erp_delivery_line', 'delivery', ['item_code', 'item', 'batch', 'quantity', 'unit', 'order_line'], TO_PICK),
      ],
    },
  ],
});
