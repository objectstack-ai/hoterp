import { expect } from 'vitest';
import type { MonthInFigures } from '../../src/logic/accounts/month-in-figures';
import { MONTH_FIELDS, MONTH_TEXTS } from '../../src/money/closing';
import { zhHans } from '../../src/translations/zh-Hans.translation';
import { day, type Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { accountsOffice, MONEY_RECORDS } from '../money/accounts-office';
import { billing as billingCustomers } from '../money/bills/acts';
import { billingFromSuppliers } from '../money/bills/supplier-acts';
import { till } from '../money/till';
import { openCosting } from './costing-room';
import { billing } from './suppliers-bills';

/**
 * The window of the running month as its reader sees it: every table under its name, and in it every value under the name of its column. The sentences in the first column are answered in the language of the
 * company, which is English here, so for a Chinese reader each is looked up by its key.
 */
export const asRead = (data: Record<string, any>, language: 'en' | 'zh-Hans'): Record<string, unknown> => {
  const { resultDialog, texts } = zhHans.objects!.erp_accounts_closing!._actions!.erp_running_month! as { resultDialog: { fields: Record<string, string>; columns: Record<string, Record<string, string>> }; texts: Record<string, { message: string }> };
  const said = (value: unknown) => {
    const key = language === 'en' ? undefined : Object.keys(MONTH_TEXTS).find((some) => MONTH_TEXTS[some as keyof typeof MONTH_TEXTS].message === value);
    return key ? texts[key].message : value;
  };
  const names = language === 'en' ? undefined : resultDialog;
  return Object.fromEntries(MONTH_FIELDS.filter(({ path }) => Array.isArray(data[path])).map((field) => [
    names?.fields[field.path] ?? field.label,
    data[field.path].map((row: Record<string, unknown>) => Object.fromEntries(('columns' in field ? field.columns : []).map(({ path, label }) => [names?.columns[field.path][path] ?? label, said(row[path])]))),
  ]));
};

/** The room of costs, with bills to customers and what the closing of the accounts asks and answers. */
export const openClosing = async () => {
  const costing = await openCosting();
  await costing.currency('USD');
  const office = { ...costing, ...accountsOffice(costing) };
  const { billed, credited, reversed: billReversed } = await billing(costing);
  const room = { ...office, ...billingCustomers(office), billed, credited, billReversed, delivered: costing.delivered };
  const act = (action: string, params: Record<string, unknown> = {}, by: Role | User = 'accountsManager') => room.call(by, 'POST', `/actions/erp_accounts_closing/${action}`, { params });
  const accounts = {
    ...room,
    suppliers: billingFromSuppliers(office),
    /** Payments, and what is open. */
    customersTill: till(office),
    suppliersTill: till(office, 'purchase'),
    async start() {
      for (const object of ['erp_sales_margin', ...MONEY_RECORDS, 'erp_bill_category', 'erp_money_account']) await room.remove(object);
      await room.start();
      room.know('Freight', (await room.create('accountsManager', 'erp_bill_category', { name: 'Freight' })).id);
      room.know('Bank', (await room.create('accountsManager', 'erp_money_account', { name: 'Bank', kind: 'bank', currency: 'USD' })).id);
    },
    /** The job runs, some minutes after everything was posted. */
    async valued() {
      await room.earlier(5);
      expect(await room.run()).toBeUndefined();
    },
    closeAccounts: (closed_through: string, by?: Role | User) => act('erp_close_accounts', { closed_through }, by),
    /** Stock and then the accounts, after the job has run. Fails the test when one is refused. */
    async closedThrough(closed_through: string) {
      await accounts.valued();
      await room.closeThrough(closed_through);
      expect(await accounts.closeAccounts(closed_through)).toMatchObject({ ok: true, data: { closed: closed_through } });
    },
    /** Those of the closings, the oldest first. */
    async months(): Promise<MonthInFigures[]> {
      return (await room.rows('erp_accounts_closing')).filter(({ reopens }) => !reopens).sort((a, b) => Number(new Date(a.created_at)) - Number(new Date(b.created_at))).map(({ figures }) => figures);
    },
    async running(): Promise<MonthInFigures> {
      const answer = await act('erp_running_month', {}, 'accounts');
      expect(answer).toMatchObject({ ok: true });
      return answer.data.figures;
    },
    act,
    bought: async (quantity: number, price: number, on: number) => {
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity, price }] });
      const receipt = await room.received({ with: 'MILL', date: day(on), lines: [{ for: order.lines[0], quantity }] });
      return { ...order, line: order.lines[0], receipt };
    },
  };
  return accounts;
};
export type Closingroom = Awaited<ReturnType<typeof openClosing>>;
