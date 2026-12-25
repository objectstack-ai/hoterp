import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, onPaper, remark } from './on-paper.js';

/** The button is only for who sees prices. Whoever else knows the address of the page gets a paper that asks for nothing. */
const SEES_PRICES = "current_user.hasCapability('erp_see_sales_prices')";
/** Nor does an order that asks for no deposit have the button. */
const ASKS = `${SEES_PRICES} && record.deposit_amount != null`;

/** Rule 61 of docs/stages/03/design.md: it asks a customer for the deposit on an order, and nothing is owed because of it. Opened by *Print Deposit Request*. */
export const DepositRequest = definePage({
  name: 'erp_deposit_request',
  label: 'Deposit Request',
  type: 'record',
  object: 'erp_sales_order',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        heading({ en: 'Deposit Request for Order ${record.order_number}', 'zh-Hans': '定金请求（订单 ${record.order_number}）' }, "record.status == 'confirmed'"),
        // No button leads here. A print that is not in force must not pass for one that is.
        heading({ en: 'Draft Deposit Request for Order ${record.order_number}', 'zh-Hans': '定金请求草稿（订单 ${record.order_number}）' }, "record.status != 'confirmed'"),
        remark({ en: 'This order asks for no deposit.', 'zh-Hans': '这张订单不需要定金。' }, `${SEES_PRICES} && record.deposit_amount == null`),
      ],
    },
    {
      name: 'main',
      components: [
        details(['order_date', 'customer', 'customer_order_number', 'currency']),
        details(['total_with_tax', 'deposit_percent', 'deposit_amount'], ASKS),
        remark({
          en: 'Please pay the deposit amount and name the order ${record.order_number}. It is taken off the bills for this order.',
          'zh-Hans': '请支付上述定金金额，并注明订单号 ${record.order_number}。定金将从这张订单的账单中扣除。',
        }, ASKS),
      ],
    },
  ],
});
