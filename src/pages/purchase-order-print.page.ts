import { definePage } from '@objectstack/spec/ui';
import { FROM_BEFORE, HAS_TAX, TAX_ON_LINES } from '../money/tax-on-prints.js';
import { companyHeader, details, heading, linesOf, onPaper, remark, table, totalOf } from './on-paper.js';

const CONFIRMED = "record.status in ['confirmed', 'closed']";
/** As on the print of a sales order. */
const SEES_PRICES = "current_user.hasCapability('erp_see_costs')";
const ITEM = ['line_number', 'item_code', 'supplier_code', 'item', 'description', 'quantity', 'unit', 'warehouse'];

/**
 * Confirm writes the address of every warehouse the lines are for (`deliver_to`). An order that was confirmed before HotERP did so has none, nor has one for
 * services only: there it is that of the order's own warehouse, if it names one.
 */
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
        // Without them the bill takes those of the supplier, which this paper does not know.
        details(['payment_terms'], '!isBlank(record.payment_terms)'),
        details(['deliver_to'], '!isBlank(record.deliver_to)'),
        remark({ en: `Deliver to: ${DELIVER_TO}`, 'zh-Hans': `送货至：${DELIVER_TO}` }, 'isBlank(record.deliver_to) && !isBlank(record.warehouse)'),
        linesOf('erp_lines', 'erp_purchase_order_line', 'purchase_order', [...ITEM, 'price', 'discount', ...TAX_ON_LINES, 'amount', 'expected_on'], `${SEES_PRICES} && ${HAS_TAX}`),
        linesOf('erp_lines_before_tax', 'erp_purchase_order_line', 'purchase_order', [...ITEM, 'price', 'discount', 'amount', 'expected_on'], `${SEES_PRICES} && ${FROM_BEFORE}`),
        linesOf('erp_lines_plain', 'erp_purchase_order_line', 'purchase_order', [...ITEM, 'expected_on'], `!${SEES_PRICES}`),
        // For whoever does the work (docs/stages/05/design.md, *Screens*). A price is nothing for the shop of the supplier, so it stands in a table of its own.
        table(
          'erp_work_to_do',
          { childObject: 'erp_purchase_order_line', relationshipField: 'purchase_order', title: 'Outside Work', above: 'quantity', only: [{ field: 'work_to_do', operator: 'is_not_null' }], sort: ['line_number'] },
          ['line_number', 'quantity', 'unit', 'work_to_do'],
          'record.has_outside_work == true',
        ),
        totalOf('erp_purchase_order_line', 'purchase_order', SEES_PRICES),
      ],
    },
  ],
});
