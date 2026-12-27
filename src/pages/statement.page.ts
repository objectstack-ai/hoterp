import { definePage } from '@objectstack/spec/ui';
import { linesToRead } from './lines.js';
import { companyHeader, details, heading, onPaper, remark, table } from './on-paper.js';

const OF_THE_STATEMENT = { childObject: 'erp_statement_line', relationshipField: 'statement' };
/** A bill of the period that is still open is one line, and stands in both tables. */
const part = (value: 'moved' | 'open') => [{ field: 'part', operator: 'in' as const, value: [value, 'both'] }];
const AMONG_THE_OPEN = ['open_number', 'line_number'];
const lines = { objectName: 'erp_statement_line', relationshipField: 'statement' };
const MOVED = ['line_date', 'document_number', 'reference', 'kind', 'amount', 'balance'];
const OPEN = ['line_date', 'document_number', 'reference', 'kind', 'due_date', 'days_overdue', 'amount', 'open_amount'];

/** A statement on the screen: rule 84 of docs/stages/03/design.md. On a phone the balance and what is overdue come first. */
export const StatementPage = definePage({
  name: 'erp_statement', label: 'Statement', object: 'erp_statement', type: 'record', kind: 'slotted', isDefault: true,
  slots: {
    details: [
      { type: 'record:details', properties: { sections: [{ columns: 3, fields: ['party', 'from_date', 'to_date', 'balance_before', 'balance_after', 'overdue', 'currency', 'other_currencies', 'worked_out_at'] }] } },
      linesToRead({ ...lines, columns: MOVED, title: { en: 'In the Period', 'zh-Hans': '期间发生' }, filter: part('moved') }),
      linesToRead({ ...lines, columns: OPEN, title: { en: 'Open at the End', 'zh-Hans': '期末未结' }, filter: part('open'), sortBy: AMONG_THE_OPEN }),
    ],
  },
});

/** The same on paper. With what is overdue marked, it goes to a customer as a reminder too. Opened by *Print*. */
export const StatementPrint = definePage({
  name: 'erp_statement_print',
  label: 'Statement',
  type: 'record',
  object: 'erp_statement',
  ...onPaper,
  regions: [
    { name: 'header', components: [companyHeader, heading({ en: 'Statement for ${record.party}', 'zh-Hans': '对账单：${record.party}' })] },
    {
      name: 'main',
      components: [
        details(['billing_address', 'from_date', 'to_date', 'currency', 'balance_before', 'balance_after', 'overdue', 'worked_out_at']),
        table('erp_moved', { ...OF_THE_STATEMENT, title: 'In the Period', only: part('moved'), sort: ['line_number'] }, MOVED),
        table('erp_open', { ...OF_THE_STATEMENT, title: 'Open at the End', only: part('open'), sort: AMONG_THE_OPEN }, OPEN),
        remark({ en: 'Lines with days overdue should have been paid by now. If you have paid them in the meantime, please ignore this.', 'zh-Hans': '标有逾期天数的款项已经到期。如果您已付款，请不必理会。' }, 'record.overdue > 0 && record.customer != null'),
      ],
    },
  ],
});
