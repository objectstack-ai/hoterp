import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import type { AccountsOffice, runAccountsOffice } from '../accounts-office';

type Office = Pick<AccountsOffice, 'call' | 'idOf' | 'codeOf' | 'press' | 'rows'> | Awaited<ReturnType<typeof runAccountsOffice>>;
type Side = 'sales' | 'purchase';
/** An amount as a table of a dialog shows it. */
const amount = (said: string) => Number(said);
const well = (answer: Answer, what: string) => {
  if (!answer.ok) assert.fail(`${what}: ${answer.status} ${answer.code} ${answer.message}`);
  return answer;
};

/** What the tests of who owes what say on top of the accounts office, whether the app runs in the test or on PostgreSQL. */
export const credit = (office: Office) => {
  const acts = {
    async setCredit(customer: string, values: { credit_limit?: number | null; on_hold?: boolean }) {
      well(await office.call('accountsManager', 'PATCH', `/data/erp_customer/${office.idOf(customer)}`, values), 'credit');
    },
    approve: ({ id }: { id: string }, by: Role | User = 'accountsManager') => office.press('erp_sales_order', 'erp_approve_credit', id, by),
    takeBack: ({ id }: { id: string }, by: Role | User = 'accountsManager') => office.press('erp_sales_order', 'erp_take_approval_back', id, by),
    /** The rows of *Credit Limits* by the code of the customer. */
    async limits(by: Role | User = 'accounts'): Promise<Record<string, Record<string, string | null>>> {
      const { data } = well(await office.call(by, 'POST', '/actions/erp_customer/erp_credit_limits', { params: {} }), 'Credit Limits');
      return Object.fromEntries(data.customers.map(({ code, ...row }: { code: string }) => [code, row]));
    },
    /** What counts against a customer's limit now. The customer needs one, or is on hold. */
    counts: async (customer: string) => amount((await acts.limits())[customer].owed!),
    pressAgeing: (side: Side = 'sales', day?: string, by: Role | User = 'accounts') =>
      office.call(by, 'POST', side === 'sales' ? '/actions/erp_receivable/erp_ageing_of_receivables' : '/actions/erp_payable/erp_ageing_of_payables', { params: day ? { day } : {} }),
    /** *Ageing* without the columns that are zero, by customer or supplier and currency. The sums of each currency are under `sum`. */
    async ageing(side: Side = 'sales', day?: string): Promise<Record<string, Record<string, number>>> {
      const { data } = well(await acts.pressAgeing(side, day), 'Ageing');
      return Object.fromEntries(data.rows.map(({ code, party: _, currency, ...columns }: Record<string, string>) =>
        [`${code || 'sum'} ${currency}`, Object.fromEntries(Object.entries(columns).map(([column, said]) => [column, amount(said)]).filter(([, value]) => value !== 0))]));
    },
    pressStatement: (party: string, params: Record<string, unknown> = {}, side: Side = 'sales', by: Role | User = 'accounts') => {
      const who = side === 'sales' ? 'customer' : 'supplier';
      return office.press(`erp_${who}`, `erp_${who}_statement`, office.idOf(party), by, params);
    },
    /** *Statement*, and what it kept. */
    async statement(party: string, params: Record<string, unknown> = {}, side: Side = 'sales') {
      const { id } = well(await acts.pressStatement(party, params, side), 'Statement').data;
      const [head] = await office.rows('erp_statement', { id });
      const lines = (await office.rows('erp_statement_line', { statement: id })).sort((a, b) => a.line_number - b.line_number);
      // A bill of the period that is still open is one line for both parts.
      const of = (part: string, number: string) => lines.filter((line) => [part, 'both'].includes(line.part)).sort((a, b) => a[number] - b[number]);
      const [movedLines, openLines] = [of('moved', 'line_number'), of('open', 'open_number')];
      return {
        id: id as string, head, before: Number(head.balance_before), after: Number(head.balance_after), overdue: Number(head.overdue),
        moved: movedLines.map(({ kind, amount: changed, balance }) => [kind, Number(changed), Number(balance)]),
        open: openLines.map(({ kind, open_amount, days_overdue }) => [kind, Number(open_amount), days_overdue == null ? 0 : Number(days_overdue)]),
        lines, movedLines, openLines,
      };
    },
  };
  return acts;
};
