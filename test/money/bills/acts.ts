import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import { confirming } from '../../orders/confirming/acts';
import { goods, type GoodsOf } from '../../orders/goods/acts';
import type { OrderOf, Orderroom } from '../../orders/orderroom';
import { wrongOnTabsOfOrders } from '../../orders/balance-of-orders';
import { returning } from '../../orders/returns/acts';
import { openAccountsOffice, runAccountsOffice, type AccountsOffice } from '../accounts-office';

export interface Saved { id: string; number: string; lines: string[] }
/** A line of a bill as the examples say it: quantity, unit, price, amount. */
export type Said = [quantity: number, unit: string, price: number | null, amount: number];

export const well = (answer: Answer, what: string) => {
  if (!answer.ok) assert.fail(`${what}: ${answer.status} ${answer.code} ${answer.message}`);
  return answer;
};
// The sum of decimals can end just below zero, and −0 is another number to a comparison.
export const cents = (amounts: number[]) => Math.round(amounts.reduce((sum, amount) => sum + amount, 0) * 100) / 100 + 0;

export type Rows = Record<string, any>[];
/** An order, ticked orders, or ticked lines of orders. */
type On = { id: string } | { id: string }[] | string[];

/** What the tests of bills to customers say on top of the office: orders that were delivered, and their bills. */
export const billing = (office: Orderroom & Pick<AccountsOffice, 'draftSalesBill'>) => {
  const { confirmed } = confirming(office);
  const moving = goods(office);
  const acts = {
    /** A confirmed sales order. `tax` names the rate of a line. */
    ordered: ({ with: party = 'NORTH', lines, ...others }: Omit<OrderOf, 'with'> & { with?: string; lines: (OrderOf['lines'][number] & { tax?: string })[] }): Promise<Saved> =>
      confirmed('sales', { with: party, lines: lines.map(({ tax, ...line }) => ({ ...line, ...(tax ? { tax_rate: office.idOf(tax) } : {}) })), ...others }),
    /** Delivers so much of an order line, from stock that is received for it. */
    async delivered(line: string, quantity: number, others: Partial<GoodsOf> = {}) {
      const [{ item }] = await office.rows('erp_sales_order_line', { id: line });
      const code = office.codeOf(item)!;
      if (code !== 'ASSEMBLY') await office.receive('MAIN', [{ item: code, quantity }], others.date ? { date: others.date } : {});
      return moving.delivered({ with: 'NORTH', ...others, lines: [{ for: line, quantity, ...(code === 'OIL' ? { unit: 'LTR' } : {}) }] });
    },
    /** *Bill*, on an order, on ticked orders, or on ticked lines of orders. */
    bill: (on: On, by: Role | User = 'accounts'): Promise<Answer> => {
      const [first] = Array.isArray(on) ? on : [];
      if (typeof first === 'string') return office.pressTicked('erp_sales_order_line', 'erp_bill_sales_lines', on as string[], by);
      return Array.isArray(on)
        ? office.pressTicked('erp_sales_order', 'erp_bill_sales_orders', (on as { id: string }[]).map(({ id }) => id), by)
        : office.press('erp_sales_order', 'erp_bill_sales_orders', on.id, by);
    },
    billGoods: (movement: { id: string }, by: Role | User = 'accounts') => office.press('erp_stock_movement', 'erp_bill_sold_goods', movement.id, by),
    settle: (lines: string[], note = 'Billed in the old system.', by: Role | User = 'accountsManager') => office.pressTicked('erp_sales_order_line', 'erp_settle_sales_lines', lines, by, { note }),
    /** The ids of the drafts that a button made. Fails the test when it was refused. */
    made: async (answer: Promise<Answer>): Promise<{ id: string }[]> => well(await answer, 'bill').data.drafts,
    postBill: ({ id }: { id: string }, by: Role | User = 'accounts') => office.press('erp_sales_bill', 'erp_post_sales_bill', id, by),
    reverseBill: ({ id }: { id: string }, bill_date?: string, by: Role | User = 'accountsManager') =>
      office.press('erp_sales_bill', 'erp_reverse_sales_bill', id, by, bill_date ? { bill_date } : {}),
    async posted(bill: { id: string }, by: Role | User = 'accounts'): Promise<{ id: string }> {
      well(await acts.postBill(bill, by), 'post');
      return bill;
    },
    /** *Bill* and *Post*, for what makes one draft. */
    async billed(on: On): Promise<{ id: string }> {
      const drafts = await acts.made(acts.bill(on));
      assert.equal(drafts.length, 1);
      return acts.posted(drafts[0]);
    },
    async reversed(bill: { id: string }, bill_date?: string): Promise<{ id: string }> {
      return well(await acts.reverseBill(bill, bill_date), 'reverse').data;
    },
    head: async ({ id }: { id: string }): Promise<Rows[number]> => (await office.rows('erp_sales_bill', { id }))[0],
    billLines: async ({ id }: { id: string }): Promise<Rows> => (await office.rows('erp_sales_bill_line', { sales_bill: id })).sort((a, b) => a.line_number - b.line_number),
    lines: async (bill: { id: string }): Promise<Said[]> =>
      (await acts.billLines(bill)).map(({ quantity, unit, price, amount }) => [Number(quantity), unit, price == null ? null : Number(price), Number(amount)]),
    /** Net, tax and total. */
    async sums(bill: { id: string }): Promise<number[]> {
      const { net, tax, total } = await acts.head(bill);
      return [net, tax, total].map(Number);
    },
    editBill: ({ id }: { id: string }, values: Record<string, unknown>, by: Role | User = 'accounts') => office.call(by, 'PATCH', `/data/erp_sales_bill/${id}`, values),
    editBillLine: (id: string, values: Record<string, unknown>, by: Role | User = 'accounts') => office.call(by, 'PATCH', `/data/erp_sales_bill_line/${id}`, values),
    addBillLine: ({ id }: { id: string }, values: Record<string, unknown>, by: Role | User = 'accounts') =>
      office.call(by, 'POST', '/data/erp_sales_bill_line', { sales_bill: id, ...values }),
    /** Billed and to bill, of a line of an order or, for goods without one, of a movement. */
    async progress(line: string, object = 'erp_sales_order_line') {
      const [{ billed_quantity, to_bill_quantity }] = await office.rows(object, { id: line });
      return { billed: Number(billed_quantity ?? 0), to_bill: Number(to_bill_quantity ?? 0) };
    },
    openItems: async (party = 'NORTH'): Promise<Rows> =>
      (await office.rows('erp_receivable', { customer: office.idOf(party) })).sort((a, b) => (a.source_document_number < b.source_document_number ? -1 : 1)),
    owes: async (party = 'NORTH'): Promise<number> => cents((await acts.openItems(party)).map((item) => Number(item.open_amount))),
    /** How far the order says that it is billed. */
    howFar: async ({ id }: { id: string }, object = 'erp_sales_order'): Promise<string> => (await office.rows(object, { id }))[0].billed,
    /** What is true after every example: an open item is what its entries add up to, *billed* is what the posted bills say, on the lines and on their orders, and the bills are on the tabs of their orders. */
    async billsAddUp() {
      assert.deepEqual(await wrongOnTabsOfOrders(office.rows, ['erp_sales_bill', 'erp_purchase_bill']), []);
      const all: Rows = [];
      for (const side of ['sales', 'purchase'] as const) {
        const item = side === 'sales' ? 'erp_receivable' : 'erp_payable';
        const entries = await office.rows(`${item}_entry`);
        for (const { id, open_amount } of await office.rows(item)) assert.equal(cents(entries.filter((entry) => entry[item.slice(4)] === id).map((entry) => Number(entry.amount))), Number(open_amount));
        const bills = new Map((await office.rows(`erp_${side}_bill`)).map((bill) => [bill.id, bill]));
        all.push(...(await office.rows(`erp_${side}_bill_line`)).map((line) => ({ ...line, order_side: side, bill: bills.get(line[`${side}_bill`]) })));
      }
      for (const [side, field, object] of [['sales', 'order_line', 'erp_sales_order_line'], ['purchase', 'order_line', 'erp_purchase_order_line'], ['', 'movement_line', 'erp_stock_movement_line']]) {
        for (const goodsLine of await office.rows(object)) {
          const billed = all.filter((line) => line[field] === goodsLine.id && !line.price_only && (!side || line.order_side === side)).reduce((sum, { bill: { status, kind, reverses }, base_quantity }) => {
            if (status === 'draft') return sum;
            return sum + (kind === 'credit' ? -1 : 1) * (reverses ? -1 : 1) * Number(base_quantity);
          }, 0);
          assert.equal(Math.round(billed * 1e5), Math.round(Number(goodsLine.billed_quantity ?? 0) * 1e5), `billed of ${object} ${goodsLine.id}`);
        }
      }
      // *Documents* in docs/stages/03/design.md. What is still missing on a line is what was kept, and what is to come, without a bill.
      for (const side of ['sales', 'purchase']) {
        const lines = await office.rows(`erp_${side}_order_line`);
        for (const { id, order_number, billed } of await office.rows(`erp_${side}_order`)) {
          const own = lines.filter((line) => line[`${side}_order`] === id);
          const units = (line: Rows[number], field: string) => Math.round(Number(line[field] ?? 0) * 1e5);
          const missing = own.some((line) => units(line, 'delivered_quantity') + units(line, 'open_quantity') > units(line, 'billed_quantity') + units(line, 'returned_quantity'));
          assert.equal(billed, !own.some((line) => units(line, 'billed_quantity')) ? 'nothing' : missing ? 'partly' : 'all', `billed of ${order_number}`);
        }
      }
    },
  };
  return acts;
};

/** In this process, on an empty database. */
export const openBilling = async () => {
  const office = await openAccountsOffice();
  const { delivered: _d, received: _r, moved: _m, deliver: _t, ...moving } = goods(office);
  const orders = confirming(office);
  const acts = billing(office);
  return { ...office, ...moving, ...returning({ ...office, ...moving }), confirmed: orders.confirmed, did: orders.did, act: orders.act, editOrderLine: orders.edit, ...acts };
};
export type Billing = Awaited<ReturnType<typeof openBilling>>;

export const runBilling = runAccountsOffice;
