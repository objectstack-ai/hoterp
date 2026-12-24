import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, linesOf, linesWithoutPrice, onPaper, remark } from './on-paper.js';

const CONFIRMED = "record.status in ['confirmed', 'closed']";
/** As on the print of a sales order. */
const SEES_PRICES = "current_user.hasCapability('erp_see_costs')";
const ITEM = ['line_number', 'item_code', 'supplier_code', 'item', 'description', 'quantity', 'unit', 'warehouse'];

/** The order has no address of its own: its warehouse has. A line for another warehouse names that one in its column. */
const TO = 'record.warehouse';
const DELIVER_TO = `\${[${TO}?.name, ${['street', 'city', 'state', 'postalCode', 'country'].map((part) => `${TO}?.address?.${part}`).join(', ')}].filter(part => part).join(', ')}`;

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
        heading({ en: 'Purchase Order ${record.order_number}', 'zh-Hans': '采购订单 ${record.order_number}' }, `${CONFIRMED} && record.revision < 2`),
        heading({ en: 'Purchase Order ${record.order_number}, Revision ${record.revision}', 'zh-Hans': '采购订单 ${record.order_number}（第 ${record.revision} 版）' }, `${CONFIRMED} && record.revision >= 2`),
        // No button leads here. A print that is not in force must not pass for one that is.
        heading({ en: 'Draft Purchase Order ${record.order_number}', 'zh-Hans': '采购订单草稿 ${record.order_number}' }, "record.status == 'draft'"),
        heading({ en: 'Cancelled Purchase Order ${record.order_number}', 'zh-Hans': '已取消的采购订单 ${record.order_number}' }, "record.status == 'cancelled'"),
      ],
    },
    {
      name: 'main',
      components: [
        details(['order_date', 'supplier', 'currency']),
        remark({ en: `Deliver to: ${DELIVER_TO}`, 'zh-Hans': `送货至：${DELIVER_TO}` }, '!isBlank(record.warehouse)'),
        linesOf('erp_lines', 'erp_purchase_order_line', 'purchase_order', [...ITEM, 'price', 'discount', 'amount', 'expected_on'], SEES_PRICES),
        linesOf('erp_lines_plain', 'erp_purchase_order_line', 'purchase_order', [...ITEM, 'expected_on'], `!${SEES_PRICES}`),
        details(['total'], SEES_PRICES),
        ...linesWithoutPrice('erp_purchase_order_line', 'purchase_order', SEES_PRICES),
        remark({ en: 'Prices are without tax.', 'zh-Hans': '价格不含税。' }, SEES_PRICES),
      ],
    },
  ],
});
