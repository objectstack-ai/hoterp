import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import { goods } from '../../orders/goods/acts';
import { returning } from '../../orders/returns/acts';
import { billing, openBilling, runBilling, type Billing } from '../bills/acts';

type Bill = { id: string };
type Saved = { id: string; number: string; lines: string[] };

/** What the tests of credits to customers say on top of what those of bills say. */
export const crediting = (office: Pick<Billing, 'press' | 'pressTicked' | 'made' | 'posted' | 'billed' | 'billLines' | 'draftSalesBill' | 'cameBack' | 'ordered' | 'delivered' | 'rows' | 'editBill'>) => {
  const acts = {
    /** *Credit*, on an order, on ticked orders, or on ticked lines of orders. */
    credit: (on: Bill | Bill[] | string[], by: Role | User = 'accounts'): Promise<Answer> => {
      if (!Array.isArray(on)) return office.press('erp_sales_order', 'erp_credit_sales_orders', on.id, by);
      return typeof on[0] === 'string'
        ? office.pressTicked('erp_sales_order_line', 'erp_credit_sales_lines', on as string[], by)
        : office.pressTicked('erp_sales_order', 'erp_credit_sales_orders', (on as Bill[]).map(({ id }) => id), by);
    },
    /** *Credit* on a posted bill. */
    creditBill: ({ id }: Bill, price_only = false, by: Role | User = 'accounts') => office.press('erp_sales_bill', 'erp_credit_sales_bill', id, by, { price_only }),
    /** *Credit* and *Post*, for what makes one draft. */
    async credited(on: Bill | Bill[] | string[]): Promise<Bill> {
      const drafts = await office.made(acts.credit(on));
      assert.equal(drafts.length, 1);
      return office.posted(drafts[0]);
    },
    /** A draft credit that names lines of a bill by their number. `price` alone is *price only*. */
    async draftCredit(bill: Bill, lines: { line?: number; quantity?: number; price?: number; unit?: string }[], others: Record<string, unknown> = {}): Promise<Bill> {
      const billed = await office.billLines(bill);
      return office.draftSalesBill({
        kind: 'credit', ...others,
        lines: lines.map(({ line = 1, price, ...more }) => ({ credited_line: billed.find(({ line_number }) => Number(line_number) === line)!.id, ...(price === undefined ? {} : { price_only: true, price }), quantity: 1, ...more })),
      });
    },
    /** So much of a delivery with one line comes back. */
    back: (delivery: Saved, quantity: number, others: { replacement?: boolean; date?: string } = {}) => {
      const { replacement = false, ...more } = others;
      return office.cameBack('sales', delivery, { lines: [{ of: delivery.lines[0], quantity, replacement }], ...more });
    },
    /** An order for DESK that is delivered and billed. */
    async sold(quantity = 10, { price = 180, on, ...line }: { price?: number; on?: string; discount?: number; tax?: string } = {}) {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity, price, ...line }] });
      const delivery = await office.delivered(order.lines[0], quantity, on ? { date: on } : {});
      const [draft] = await office.made(office.press('erp_sales_order', 'erp_bill_sales_orders', order.id, 'accounts'));
      if (on) await acts.dated(draft, on);
      return { order, line: order.lines[0], delivery, bill: await office.posted(draft) };
    },
    async dated({ id }: Bill, bill_date: string) {
      const answer = await office.editBill({ id }, { bill_date });
      assert.ok(answer.ok, answer.message);
    },
    toCredit: async (line: string) => Number((await office.rows('erp_sales_order_line', { id: line }))[0].to_credit_quantity ?? 0),
  };
  return acts;
};

/** In this process, on an empty database. */
export const openCrediting = async () => {
  const office = await openBilling();
  return { ...office, ...crediting(office) };
};
/** The same on PostgreSQL, for several people at once and for the browser. */
export const runCrediting = async () => {
  const office = await runBilling();
  const { delivered: _, ...moving } = goods(office);
  const room = { ...office, ...moving, ...returning({ ...office, ...moving }), ...billing(office) };
  return { ...room, ...crediting(room) };
};
export type CreditOffice = Awaited<ReturnType<typeof openCrediting>>;
