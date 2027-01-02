import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, onPaper, remark, table } from './on-paper.js';

/** Rule 68 of docs/stages/03/design.md: there is no receipt for a reversal and none for a payment that is reversed. The button is only for money that came, and whoever knows the address of the page gets no more. */
const IN_FORCE = "record.status == 'posted' && record.kind == 'received'";

/** Says to a customer that the money has come, and what for. Opened by *Print Receipt*. What was written off, and why, is our own affair and is not on it. */
export const PaymentReceipt = definePage({
  name: 'erp_payment_receipt',
  label: 'Receipt',
  type: 'record',
  object: 'erp_customer_payment',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        heading({ en: 'Receipt for Payment ${record.payment_number}', 'zh-Hans': '收据：收款单 ${record.payment_number}' }, IN_FORCE),
        heading({ en: 'No Receipt for ${record.payment_number}', 'zh-Hans': '${record.payment_number} 没有收据' }, `!(${IN_FORCE})`),
        remark({ en: 'Only money that was received, and is not reversed, has a receipt.', 'zh-Hans': '只有已过账且未冲销的收款才有收据。' }, `!(${IN_FORCE})`),
      ],
    },
    {
      name: 'main',
      components: [
        details(['customer', 'payment_date', 'method', 'reference', 'currency', 'amount'], IN_FORCE),
        details(['replaces'], `${IN_FORCE} && !isBlank(record.replaces)`),
        table('erp_paid', { childObject: 'erp_customer_payment_line', relationshipField: 'customer_payment', sort: ['line_number'], title: 'What It Is For' }, ['paper_document', 'paper_amount'], IN_FORCE),
        remark({ en: 'A credit or an earlier payment that was used is below zero. What was paid beyond these stays open in your favour.', 'zh-Hans': '使用的贷项或以前的付款为负数。付款超出以上各项的部分，保留在贵方名下。' }, IN_FORCE),
      ],
    },
  ],
});
