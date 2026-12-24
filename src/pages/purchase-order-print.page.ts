import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, linesOf, onPaper } from './on-paper.js';

/** The order for the supplier. Opened by *Print Order*. */
export const PurchaseOrderPrint = definePage({
  name: 'erp_purchase_order_print',
  label: 'Purchase Order',
  type: 'record',
  object: 'erp_purchase_order',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        heading({ en: 'Purchase Order', 'zh-Hans': '采购订单' }, 'record.revision < 2'),
        heading({ en: 'Changed Purchase Order', 'zh-Hans': '采购订单（变更）' }, 'record.revision >= 2'),
      ],
    },
    {
      name: 'main',
      components: [
        details(['order_number', 'order_date', 'supplier', 'warehouse', 'currency']),
        details(['revision'], 'record.revision >= 2'),
        linesOf('erp_purchase_order_line', 'purchase_order', ['line_number', 'item_code', 'item', 'description', 'quantity', 'unit', 'price', 'discount', 'amount', 'expected_on']),
      ],
    },
  ],
});
