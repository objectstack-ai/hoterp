import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, onPaper, table } from './on-paper.js';

const REVERSED = "record.status in ['reversed', 'reversal']";
const PIECES = '!isBlank(record.work_order_operation)';

/** What goes with pieces and materials to the supplier of outside work (rule 274). ⛔ Never a price. Opened by *Print Shipping Note*. */
export const ShippingNote = definePage({
  name: 'erp_shipping_note',
  label: 'Shipping Note',
  type: 'record',
  object: 'erp_material_issue',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        heading({ en: 'Shipping Note ${record.issue_number}', 'zh-Hans': '外协发料单 ${record.issue_number}' }, "record.status == 'posted' && record.kind == 'issue'"),
        // No button leads here. A print of what did not leave must not pass for one of what did.
        heading({ en: 'Return ${record.issue_number}', 'zh-Hans': '退料单 ${record.issue_number}' }, "record.status == 'posted' && record.kind == 'return'"),
        heading({ en: 'Draft ${record.issue_number}, Not Posted', 'zh-Hans': '草稿 ${record.issue_number}（未过账）' }, "record.status == 'draft'"),
        heading({ en: 'Reversed ${record.issue_number}', 'zh-Hans': '${record.issue_number}（已冲销）' }, REVERSED),
      ],
    },
    {
      name: 'main',
      components: [
        details(['issue_date', 'supplier_name', 'supplier_address', 'purchase_orders', 'warehouse']),
        details(['replaces'], '!isBlank(record.replaces)'),
        details(['note'], '!isBlank(record.note)'),
        details(['pieces_quantity'], `${PIECES} && record.pieces_quantity > 0`),
        table(
          'erp_operations',
          { childObject: 'erp_work_order_operation', relationshipField: 'id', parentId: '${record.work_order_operation.id}', title: 'Work to Do', sort: ['operation_number'] },
          ['work_order', 'product', 'operation_number', 'name', 'instructions'],
          PIECES,
        ),
        table(
          'erp_materials',
          { childObject: 'erp_material_issue_line', relationshipField: 'material_issue', title: 'Materials', sort: ['line_number'] },
          ['line_number', 'item_code', 'item', 'batch', 'quantity', 'unit'],
        ),
      ],
    },
  ],
});
