import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { openOrderroom, runOrderroom } from '../orders/orderroom';

/** What a line of a bill is, as the examples of docs/stages/03 write it. Other fields go to the record as they are. */
export interface BillLineOf {
  quantity?: number;
  price?: number;
  /** The name of a rate that `rate` made, or null for none. */
  tax?: string | null;
  [field: string]: unknown;
}

/** Bills, payments and what they wrote, each before what it names. */
export const MONEY_RECORDS = [
  'erp_receivable_entry', 'erp_payable_entry', 'erp_customer_payment_line', 'erp_supplier_payment_line', 'erp_customer_payment', 'erp_supplier_payment',
  'erp_sales_bill_tax', 'erp_purchase_bill_tax', 'erp_sales_bill_line', 'erp_purchase_bill_line', 'erp_sales_bill', 'erp_purchase_bill', 'erp_receivable', 'erp_payable',
];
const EMPTIED_LAST = ['erp_tax_rate', 'erp_payment_terms', 'erp_bill_category', 'erp_money_account', 'sys_exchange_rate'];

type Room = Pick<Awaited<ReturnType<typeof openOrderroom>>, 'create' | 'idOf' | 'know' | 'rows'>;
/** What every office does, whether the app runs in the test or on PostgreSQL: rates, terms, bills and payments by the names the examples use. */
export const accountsOffice = ({ create, idOf, know, rows }: Room) => {
  let openings = 930;
  const drafts = (object: 'erp_sales_bill' | 'erp_purchase_bill', party: 'customer' | 'supplier') => async (
    { with: code = party === 'customer' ? 'NORTH' : 'MILL', lines = [], ...others }: { with?: string; lines?: BillLineOf[]; [field: string]: unknown }, by: Role | User = 'accounts',
  ) => {
    // An opening has its number in the old system, and no other of the same party has it.
    const { id } = await create(by, object, { [party]: idOf(code), ...(others.kind === 'opening' && party === 'customer' ? { reference: `INV-${++openings}` } : {}), ...others });
    const ids: string[] = [];
    for (const { tax, ...line } of lines) {
      const values = { [object.slice(4)]: id, ...(tax === undefined ? {} : { tax_rate: tax && idOf(tax) }), ...(line.order_line || line.movement_line ? {} : { category: idOf('Freight') }), ...line };
      ids.push((await create(by, `${object}_line`, values)).id);
    }
    return { id: id as string, lines: ids };
  };
  return {
    draftSalesBill: drafts('erp_sales_bill', 'customer'),
    draftPurchaseBill: drafts('erp_purchase_bill', 'supplier'),
    /** A rate that is named by its percentage unless a name is given. */
    async rate(percentage: number, name = `${percentage} percent`, by: Role = 'accountsManager') {
      know(name, (await create(by, 'erp_tax_rate', { name, percentage })).id);
      return name;
    },
    async terms(name: string, days: number, from_end_of_month = false) {
      know(name, (await create('accountsManager', 'erp_payment_terms', { name, days, from_end_of_month })).id);
      return name;
    },
    /** One USD buys so much of the currency from a day on. */
    exchange: (currency: string, rate: number, effective_date: string, by: Role = 'accountsManager') => create(by, 'sys_exchange_rate', { currency, rate, effective_date }),
    /** What the page of a draft gives to *Approve*, when it has just been opened (rule 95). */
    asRead: async (object: string, id: string) => ({ updated_at: new Date((await rows(object, { id }))[0].updated_at as string).toISOString() }),
    /** What a document says, with its amounts as numbers. */
    async amounts(object: 'erp_sales_bill' | 'erp_purchase_bill', id: string) {
      const [{ net, tax, total, company_amount }] = await rows(object, { id });
      return { net: Number(net), tax: Number(tax), total: Number(total), company_amount: company_amount == null ? null : Number(company_amount) };
    },
  };
};

/** Without a currency of the company nothing can be billed. */
export const chooseDollars = async ({ stack }: Pick<Awaited<ReturnType<typeof openOrderroom>>, 'stack'>) => {
  const set = await stack.raw('/api/settings/localization', {
    method: 'PUT', headers: { authorization: `Bearer ${await stack.signIn()}`, 'content-type': 'application/json' }, body: JSON.stringify({ currency: 'USD' }),
  });
  assert.ok(set.ok, await set.text());
};

/** The company of stages 1 and 2, whose currency is USD, with what Accounts needs. */
export const openAccountsOffice = async (...app: Parameters<typeof openOrderroom>) => {
  const room = await openOrderroom(...app);
  await chooseDollars(room);
  const { idOf, know } = room;
  const engine = room.stack.kernel.getService<any>('objectql');

  return {
    ...room,
    ...accountsOffice(room),
    /** As an action of a later card leaves a record behind. */
    write: (object: string, values: Record<string, unknown>) => engine.update(object, values, { context: { isSystem: true } }),
    async empty() {
      const remove = async (objects: string[]) => {
        for (const object of objects) await engine.delete(object, { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
      };
      await remove(MONEY_RECORDS);
      await room.empty();
      for (const id of [idOf('NORTH'), idOf('SOUTH')]) await engine.update('erp_customer', { id, payment_terms: null, tax_rate: null }, { context: { isSystem: true } });
      for (const id of [idOf('MILL'), idOf('PAINTCO')]) await engine.update('erp_supplier', { id, payment_terms: null, tax_rate: null }, { context: { isSystem: true } });
      await engine.update('erp_item', { tax_rate: null }, { where: { id: { $in: Object.values(room.company.items) } }, multi: true, context: { isSystem: true } });
      await remove(EMPTIED_LAST);
      know('Freight', (await room.stack.seed('erp_bill_category', [{ name: 'Freight' }]))[0].id as string);
      know('Bank', (await room.stack.seed('erp_money_account', [{ name: 'Bank', kind: 'bank', currency: 'USD' }]))[0].id as string);
    },
  };
};
export type AccountsOffice = Awaited<ReturnType<typeof openAccountsOffice>>;

/** The same on PostgreSQL, for races and speed. The people of Accounts are in `users`. */
export const runAccountsOffice = async (...app: Parameters<typeof runOrderroom>) => {
  const room = await runOrderroom(...app);
  const set = await room.app.owner.call('PUT', '/../settings/localization', { currency: 'USD' }); // outside /api/v1
  assert.ok(set.ok, JSON.stringify(set));
  room.know('Freight', (await room.create('accountsManager', 'erp_bill_category', { name: 'Freight' })).id);
  room.know('Bank', (await room.create('accountsManager', 'erp_money_account', { name: 'Bank', kind: 'bank', currency: 'USD' })).id);
  return { ...room, ...accountsOffice(room) };
};
