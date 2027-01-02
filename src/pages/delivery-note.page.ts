import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, linesOf, onPaper, openLinesOf } from './on-paper.js';

const DELIVERY = "record.kind == 'delivery'";
const REVERSED = "record.status in ['reversed', 'reversal']";

/** The note that goes with the goods, out or back. ⛔ Never a price. Opened by *Print Delivery Note*. */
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
        heading({ en: 'Delivery Note ${record.delivery_number}', 'zh-Hans': '送货单 ${record.delivery_number}' }, `record.status == 'posted' && ${DELIVERY}`),
        heading({ en: 'Return ${record.delivery_number}', 'zh-Hans': '退货单 ${record.delivery_number}' }, `record.status == 'posted' && !(${DELIVERY})`),
        // No button leads here. A print of goods that did not move must not pass for one of goods that did.
        heading({ en: 'Draft ${record.delivery_number}, Not Posted', 'zh-Hans': '草稿 ${record.delivery_number}（未过账）' }, "record.status == 'draft'"),
        heading({ en: 'Reversed Delivery Note ${record.delivery_number}', 'zh-Hans': '送货单 ${record.delivery_number}（已冲销）' }, `${REVERSED} && ${DELIVERY}`),
        heading({ en: 'Reversed Return ${record.delivery_number}', 'zh-Hans': '退货单 ${record.delivery_number}（已冲销）' }, `${REVERSED} && !(${DELIVERY})`),
      ],
    },
    {
      name: 'main',
      components: [
        details(['delivery_date', 'customer', 'delivery_address', 'note']),
        details(['replaces'], '!isBlank(record.replaces)'),
        linesOf('erp_lines', 'erp_delivery_line', 'delivery', ['order_line', 'item', 'batch', 'quantity', 'unit']),
        openLinesOf('${record.customer.id}', DELIVERY),
      ],
    },
  ],
});
