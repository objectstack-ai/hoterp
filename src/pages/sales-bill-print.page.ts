import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, onPaper, remark, table } from './on-paper.js';

/** Rule 59: what takes a bill back prints as a credit. What takes a credit back prints as a bill. */
const TAKES_BACK = "record.status == 'reversal'";
const SENT = "record.status == 'posted'";
const REVERSED = "record.status == 'reversed'";
const A_BILL = "record.kind in ['bill', 'opening', 'settled_outside']";
const OF_THE_BILL = { relationshipField: 'sales_bill' };
const LINES = { childObject: 'erp_sales_bill_line', ...OF_THE_BILL, sort: ['line_number'] };
const LINE = ['line_number', 'item_code', 'item', 'category', 'description', 'quantity', 'unit', 'price', 'discount', 'tax_rate', 'paper_amount'];

/** A bill or a credit for the customer. Opened by *Print*. Its amounts are those for paper (`onPaperOf` in src/objects/money.ts): a reversal reads like the credit or the bill it stands for. */
export const SalesBillPrint = definePage({
  name: 'erp_sales_bill_print',
  label: 'Bill',
  type: 'record',
  object: 'erp_sales_bill',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        // docs/stages/03/design.md, *Screens*: whoever sends tax invoices with other software shows this line. It is off: set its condition to `true` where that one of the header is changed.
        { ...remark({ en: 'This is not a tax invoice.', 'zh-Hans': '本单据不是税务发票。' }, 'false'), id: 'erp_not_a_tax_invoice' },
        heading({ en: 'Bill ${record.bill_number}', 'zh-Hans': '账单 ${record.bill_number}' }, `(${SENT} && ${A_BILL}) || (${TAKES_BACK} && record.kind == 'credit')`),
        heading({ en: 'Credit ${record.bill_number}', 'zh-Hans': '贷项 ${record.bill_number}' }, `(${SENT} && record.kind == 'credit') || (${TAKES_BACK} && ${A_BILL})`),
        // Whoever has it in hand sees that it does not count any more, and below by what.
        heading({ en: 'Bill ${record.bill_number}, Reversed', 'zh-Hans': '账单 ${record.bill_number}（已冲销）' }, `${REVERSED} && ${A_BILL}`),
        heading({ en: 'Credit ${record.bill_number}, Reversed', 'zh-Hans': '贷项 ${record.bill_number}（已冲销）' }, `${REVERSED} && record.kind == 'credit'`),
        // No button leads here. A print of a draft must not pass for a bill.
        heading({ en: 'Draft ${record.bill_number}', 'zh-Hans': '草稿 ${record.bill_number}' }, "record.status == 'draft'"),
      ],
    },
    {
      name: 'main',
      components: [
        details(['billing_address', 'customer', 'bill_date', 'due_date', 'payment_terms', 'reference', 'currency'], "record.status != 'reversal' && record.kind != 'credit'"),
        // Nobody has to pay a credit by some day.
        details(['billing_address', 'customer', 'bill_date', 'reference', 'currency'], "record.status != 'reversal' && record.kind == 'credit'"),
        // Which one it takes back stands where the terms of payment do on a bill.
        details(['billing_address', 'customer', 'bill_date', 'reverses', 'reference', 'currency'], TAKES_BACK),
        details(['replaces'], '!isBlank(record.replaces)'),
        table('erp_reversed_by', { childObject: 'erp_sales_bill', relationshipField: 'reverses', title: 'Reversed By', sort: ['bill_number'] }, ['bill_number', 'bill_date', 'paper_total'], REVERSED),
        // A line without goods may be below zero, so no line is left off.
        table('erp_lines', { ...LINES, title: 'Lines' }, LINE, "record.kind != 'credit'"),
        // The customer sees which bill each line of a credit is for.
        table('erp_credit_lines', { ...LINES, title: 'Lines' }, ['line_number', 'credited_line', ...LINE.slice(1)], "record.kind == 'credit'"),
        {
          type: 'page:section' as const,
          id: 'erp_total_section',
          // In one block, so that no sheet ends between a tax and the total. Not in `responsiveStyles`: see on-paper.ts.
          style: { breakInside: 'avoid' },
          properties: {
            children: [
              table('erp_taxes', { childObject: 'erp_sales_bill_tax', ...OF_THE_BILL, title: 'Tax by Rate', sort: ['percentage'] }, ['tax_rate', 'percentage', 'paper_taxed_amount', 'paper_tax'], 'record.tax != 0'),
              details(['paper_net', 'paper_tax', 'paper_total']),
            ],
          },
        },
      ],
    },
  ],
});
