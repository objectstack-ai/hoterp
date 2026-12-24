import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, linesOf, onPaper } from './on-paper.js';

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
        heading('Offer', '报价单', 'isBlank(record.first_confirmed_at)'),
        heading('Order Confirmation', '订单确认书', '!isBlank(record.first_confirmed_at) && record.revision < 2'),
        heading('Changed Order Confirmation', '订单确认书（变更）', '!isBlank(record.first_confirmed_at) && record.revision >= 2'),
      ],
    },
    {
      name: 'main',
      components: [
        details(['order_number', 'order_date', 'customer', 'customer_order_number', 'delivery_address', 'currency']),
        details(['revision'], 'record.revision >= 2'),
        linesOf('erp_sales_order_line', 'sales_order', ['line_number', 'item_code', 'item', 'description', 'quantity', 'unit', 'price', 'discount', 'amount', 'promised_on']),
      ],
    },
  ],
});
