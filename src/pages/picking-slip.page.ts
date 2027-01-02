import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, linesOf, onPaper, table } from './on-paper.js';

const TO_PICK = "record.status == 'draft' && record.kind == 'delivery'";

const COLUMNS = ['item_code', 'item', 'batch', 'quantity', 'unit', 'order_line'];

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
        heading({ en: 'Picking Slip ${record.delivery_number}', 'zh-Hans': '拣货单 ${record.delivery_number}' }, TO_PICK),
        // No button leads here. Goods that have left already must not be fetched once more.
        heading({ en: '${record.delivery_number}, Nothing to Pick', 'zh-Hans': '${record.delivery_number}：没有需要拣的货物' }, `!(${TO_PICK})`),
      ],
    },
    {
      name: 'main',
      components: [
        details(['delivery_date', 'warehouse', 'customer', 'delivery_address', 'note']),
        linesOf('erp_lines', 'erp_delivery_line', 'delivery', COLUMNS, `${TO_PICK} && record.on_shelves != true`),
        // As somebody walks past the shelves, what is on none first: rule 382 of docs/stages/07/design.md.
        table(
          'erp_lines_on_shelves',
          { childObject: 'erp_delivery_line', relationshipField: 'delivery', title: 'Lines', above: 'quantity', sort: ['shelf_place', 'line_number'] },
          ['shelf', ...COLUMNS],
          `${TO_PICK} && record.on_shelves == true`,
        ),
      ],
    },
  ],
});
