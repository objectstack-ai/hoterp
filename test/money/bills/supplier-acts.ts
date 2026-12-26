import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import { confirming } from '../../orders/confirming/acts';
import { goods, type GoodsOf } from '../../orders/goods/acts';
import type { OrderOf, Orderroom } from '../../orders/orderroom';
import { returning } from '../../orders/returns/acts';
import { openAccountsOffice, runAccountsOffice, type AccountsOffice } from '../accounts-office';
import { billing, cents, well, type Rows, type Said, type Saved } from './acts';

/** What stands on the supplier's paper. Its total is that of the bill unless the example says another. */
interface Paper { number?: string | null; total?: number | null; [field: string]: unknown }

/** An order, ticked orders, or ticked lines of orders. */
type On = { id: string } | { id: string }[] | string[];

/** What the tests of bills from suppliers say on top of the office: orders that were received, and what the paper says of them. */
export const billingFromSuppliers = (office: Orderroom & Pick<AccountsOffice, 'draftPurchaseBill'>) => {
  const { confirmed } = confirming(office);
  const moving = goods(office);
  let papers = 0;
  const acts = {
    /** A confirmed purchase order. `tax` names the rate of a line. */
    bought: ({ with: party = 'MILL', lines, ...others }: Omit<OrderOf, 'with'> & { with?: string; lines: (OrderOf['lines'][number] & { tax?: string })[] }): Promise<Saved> =>
      confirmed('purchase', { with: party, lines: lines.map(({ tax, ...line }) => ({ ...line, ...(tax ? { tax_rate: office.idOf(tax) } : {}) })), ...others }),
    /** Receives so much of an order line. */
    came: (line: string, quantity: number, others: Partial<GoodsOf> = {}) => moving.received({ with: 'MILL', ...others, lines: [{ for: line, quantity }] }),
    /** *Bill*, on an order, on ticked orders, or on ticked lines of orders. */
    bill: (on: On, by: Role | User = 'accounts'): Promise<Answer> => {
      const [first] = Array.isArray(on) ? on : [];
      if (typeof first === 'string') return office.pressTicked('erp_purchase_order_line', 'erp_bill_purchase_lines', on as string[], by);
      return Array.isArray(on)
        ? office.pressTicked('erp_purchase_order', 'erp_bill_purchase_orders', (on as { id: string }[]).map(({ id }) => id), by)
        : office.press('erp_purchase_order', 'erp_bill_purchase_orders', on.id, by);
    },
    billReceipts: (receipts: { id: string }[], by: Role | User = 'accounts') =>
      receipts.length === 1
        ? office.press('erp_purchase_receipt', 'erp_bill_receipts', receipts[0].id, by)
        : office.pressTicked('erp_purchase_receipt', 'erp_bill_receipts', receipts.map(({ id }) => id), by),
    billGoods: (movement: { id: string }, by: Role | User = 'accounts') => office.press('erp_stock_movement', 'erp_bill_bought_goods', movement.id, by),
    settle: (lines: string[], object = 'erp_purchase_order_line', by: Role | User = 'accountsManager') =>
      office.pressTicked(object, object === 'erp_purchase_order_line' ? 'erp_settle_purchase_lines' : 'erp_settle_bought_lines', lines, by, { note: 'Billed in the old system.' }),
    /** The ids of the drafts that a button made. Fails the test when it was refused. */
    made: async (answer: Promise<Answer>): Promise<{ id: string }[]> => well(await answer, 'bill').data.drafts,
    editBill: ({ id }: { id: string }, values: Record<string, unknown>, by: Role | User = 'accounts') => office.call(by, 'PATCH', `/data/erp_purchase_bill/${id}`, values),
    editBillLine: (id: string, values: Record<string, unknown>, by: Role | User = 'accounts') => office.call(by, 'PATCH', `/data/erp_purchase_bill_line/${id}`, values),
    addBillLine: ({ id }: { id: string }, values: Record<string, unknown>, by: Role | User = 'accounts') =>
      office.call(by, 'POST', '/data/erp_purchase_bill_line', { purchase_bill: id, ...values }),
    /** Types the computed tax of the bill's only rate as the paper has it. */
    async typeTax({ id }: { id: string }, tax: number, by: Role | User = 'accounts'): Promise<Answer> {
      const rows = await office.rows('erp_purchase_bill_tax', { purchase_bill: id });
      assert.equal(rows.length, 1);
      return office.call(by, 'PATCH', `/data/erp_purchase_bill_tax/${rows[0].id}`, { tax });
    },
    /** Enters what stands on the paper, as the bookkeeper does before Post. */
    async withPaper(bill: { id: string }, { number, total, ...others }: Paper = {}): Promise<{ id: string }> {
      const values = {
        ...(number === null ? {} : { supplier_bill_number: number ?? `PAPER-${++papers}` }),
        ...(total === null ? {} : { total_on_paper: total ?? Number((await acts.head(bill)).total) }), ...others,
      };
      well(await acts.editBill(bill, values), 'paper');
      return bill;
    },
    postBill: ({ id }: { id: string }, by: Role | User = 'accounts') => office.press('erp_purchase_bill', 'erp_post_purchase_bill', id, by),
    accept: ({ id }: { id: string }, by: Role | User = 'purchasing') => office.press('erp_purchase_bill', 'erp_accept_difference', id, by),
    reverseBill: ({ id }: { id: string }, bill_date?: string, by: Role | User = 'accountsManager') =>
      office.press('erp_purchase_bill', 'erp_reverse_purchase_bill', id, by, bill_date ? { bill_date } : {}),
    /** Enters the paper and posts. */
    async posted(bill: { id: string }, paper: Paper = {}, by: Role | User = 'accounts'): Promise<{ id: string }> {
      await acts.withPaper(bill, paper);
      well(await acts.postBill(bill, by), 'post');
      return bill;
    },
    /** *Bill*, the paper and *Post*, for what makes one draft. */
    async billed(on: On, paper: Paper = {}): Promise<{ id: string }> {
      const drafts = await acts.made(acts.bill(on));
      assert.equal(drafts.length, 1);
      return acts.posted(drafts[0], paper);
    },
    async reversed(bill: { id: string }, bill_date?: string): Promise<{ id: string }> {
      return well(await acts.reverseBill(bill, bill_date), 'reverse').data;
    },
    head: async ({ id }: { id: string }): Promise<Rows[number]> => (await office.rows('erp_purchase_bill', { id }))[0],
    billLines: async ({ id }: { id: string }): Promise<Rows> => (await office.rows('erp_purchase_bill_line', { purchase_bill: id })).sort((a, b) => a.line_number - b.line_number),
    lines: async (bill: { id: string }): Promise<Said[]> =>
      (await acts.billLines(bill)).map(({ quantity, unit, price, amount }) => [Number(quantity), unit, price == null ? null : Number(price), Number(amount)]),
    /** Net, tax and total. */
    async sums(bill: { id: string }): Promise<number[]> {
      const { net, tax, total } = await acts.head(bill);
      return [net, tax, total].map(Number);
    },
    /** Of a line of an order or, for goods without one, of a movement. */
    async progress(line: string, object = 'erp_purchase_order_line') {
      const [{ billed_quantity, to_bill_quantity, not_here_quantity }] = await office.rows(object, { id: line });
      return { billed: Number(billed_quantity ?? 0), to_bill: Number(to_bill_quantity ?? 0), not_here: Number(not_here_quantity ?? 0) };
    },
    openItems: async (party = 'MILL'): Promise<Rows> =>
      (await office.rows('erp_payable', { supplier: office.idOf(party) })).sort((a, b) => (a.source_document_number < b.source_document_number ? -1 : 1)),
    /** What we owe a supplier. */
    owed: async (party = 'MILL'): Promise<number> => cents((await acts.openItems(party)).map((item) => Number(item.open_amount))),
    pay: (items: string[], by: Role | User = 'accounts') => office.pressTicked('erp_payable', 'erp_pay_payables', items, by, { money_account: office.idOf('Bank') }),
  };
  return acts;
};

/** In this process, on an empty database. */
export const openBillingFromSuppliers = async () => {
  const office = await openAccountsOffice();
  const moving = goods(office);
  const orders = confirming(office);
  const { billsAddUp } = billing(office);
  return {
    ...office, reversedGoods: moving.reversed, desks: moving.desks, ...returning({ ...office, ...moving }), did: orders.did, act: orders.act, editOrderLine: orders.edit, billsAddUp,
    ...billingFromSuppliers(office),
  };
};
export type BillingFromSuppliers = Awaited<ReturnType<typeof openBillingFromSuppliers>>;

export const runBillingFromSuppliers = runAccountsOffice;
