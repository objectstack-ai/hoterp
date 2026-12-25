import { definePage } from '@objectstack/spec/ui';
import { FROM_BEFORE, HAS_TAX, TAX_ON_LINES } from '../money/tax-on-prints.js';
import { companyHeader, details, heading, linesOf, onPaper, totalOf } from './on-paper.js';

const OFFER = "record.status == 'draft' && isBlank(record.first_confirmed_at)";
const CONFIRMED = "record.status in ['confirmed', 'closed']";
/** The lines have no column that the reader may not see: the platform prints it empty, under the raw name of the field. */
const SEES_PRICES = "current_user.hasCapability('erp_see_sales_prices')";
const ITEM = ['line_number', 'item_code', 'item', 'description', 'quantity', 'unit'];

/** The order confirmation, or an offer while the order was never confirmed. Opened by *Print Confirmation*. */
export const SalesOrderPrint = definePage({
  name: 'erp_sales_order_print',
  label: 'Order Confirmation',
  type: 'record',
  object: 'erp_sales_order',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        heading({ en: 'Offer ${record.order_number}', 'zh-Hans': '报价单 ${record.order_number}' }, OFFER),
        heading({ en: 'Order Confirmation ${record.order_number}', 'zh-Hans': '订单确认书 ${record.order_number}' }, `${CONFIRMED} && record.revision < 2`),
        heading({ en: 'Order Confirmation ${record.order_number}, Revision ${record.revision}', 'zh-Hans': '订单确认书 ${record.order_number}（第 ${record.revision} 版）' }, `${CONFIRMED} && record.revision >= 2`),
        // No button leads here. A print that is not in force must not pass for one that is.
        heading({ en: 'Draft Order Confirmation ${record.order_number}', 'zh-Hans': '订单确认书草稿 ${record.order_number}' }, "record.status == 'draft' && !isBlank(record.first_confirmed_at)"),
        heading({ en: 'Cancelled Order ${record.order_number}', 'zh-Hans': '已取消的订单 ${record.order_number}' }, "record.status == 'cancelled'"),
      ],
    },
    {
      name: 'main',
      components: [
        details(['order_date', 'customer', 'customer_order_number', 'delivery_address', 'currency']),
        // Without them the bill takes those of the customer, which this paper does not know.
        details(['payment_terms'], '!isBlank(record.payment_terms)'),
        linesOf('erp_lines', 'erp_sales_order_line', 'sales_order', [...ITEM, 'price', 'discount', ...TAX_ON_LINES, 'amount', 'promised_on'], `${SEES_PRICES} && ${HAS_TAX}`),
        linesOf('erp_lines_before_tax', 'erp_sales_order_line', 'sales_order', [...ITEM, 'price', 'discount', 'amount', 'promised_on'], `${SEES_PRICES} && ${FROM_BEFORE}`),
        linesOf('erp_lines_plain', 'erp_sales_order_line', 'sales_order', [...ITEM, 'promised_on'], `!${SEES_PRICES}`),
        totalOf('erp_sales_order_line', 'sales_order', SEES_PRICES),
      ],
    },
  ],
});
