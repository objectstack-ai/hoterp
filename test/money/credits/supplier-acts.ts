import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import type { Saved } from '../bills/acts';
import { openBillingFromSuppliers, type BillingFromSuppliers } from '../bills/supplier-acts';

type Bill = { id: string };

/** What the tests of credits from suppliers say on top of what those of their bills say. */
export const creditingFromSuppliers = (
  office: Pick<BillingFromSuppliers, 'press' | 'pressTicked' | 'made' | 'posted' | 'billLines' | 'bill' | 'move' | 'bought' | 'came' | 'cameBack' | 'draftPurchaseBill' | 'withPaper' | 'rows' | 'idOf'>,
) => {
  const acts = {
    /** *Credit*, on an order, on ticked orders, or on ticked lines of orders. */
    credit: (on: Bill | Bill[] | string[], by: Role | User = 'accounts'): Promise<Answer> => {
      if (!Array.isArray(on)) return office.press('erp_purchase_order', 'erp_credit_purchase_orders', on.id, by);
      return typeof on[0] === 'string'
        ? office.pressTicked('erp_purchase_order_line', 'erp_credit_purchase_lines', on as string[], by)
        : office.pressTicked('erp_purchase_order', 'erp_credit_purchase_orders', (on as Bill[]).map(({ id }) => id), by);
    },
    /** *Credit* on a posted bill, and on goods that came without an order. */
    creditBill: ({ id }: Bill, price_only = false, by: Role | User = 'accounts') => office.press('erp_purchase_bill', 'erp_credit_purchase_bill', id, by, { price_only }),
    creditGoods: (lines: string[], by: Role | User = 'accounts') => office.pressTicked('erp_stock_movement_line', 'erp_credit_bought_lines', lines, by),
    /** *Credit*, the paper and *Post*, for what makes one draft. */
    async credited(on: Bill | Bill[] | string[], others: Record<string, unknown> = {}): Promise<Bill> {
      const drafts = await office.made(acts.credit(on));
      assert.equal(drafts.length, 1);
      return office.posted(drafts[0], others);
    },
    /** A draft credit that names lines of a bill by their number, with its paper. `price` alone is *price only*. */
    async draftCredit(
      bill: Bill, lines: { line?: number; quantity?: number; price?: number; amount?: number; unit?: string; for_goods_sent_back?: boolean }[], others: Record<string, unknown> = {},
    ): Promise<{ id: string; lines: string[] }> {
      const billed = await office.billLines(bill);
      const credit = await office.draftPurchaseBill({
        kind: 'credit', ...others,
        lines: lines.map(({ line = 1, price, ...more }) => ({ credited_line: billed.find(({ line_number }) => Number(line_number) === line)!.id, ...(price === undefined ? {} : { price_only: true, price }), quantity: 1, ...more })),
      });
      await office.withPaper(credit);
      return credit;
    },
    /** So much of a receipt with one line goes back. */
    back: (receipt: Saved, quantity: number, others: { replacement?: boolean; date?: string } = {}) => {
      const { replacement = false, ...more } = others;
      return office.cameBack('purchase', receipt, { lines: [{ of: receipt.lines[0], quantity, replacement }], ...more });
    },
    /** So many DESK go back with a stock movement, which names no receipt. */
    async sentBack(quantity: number) {
      const answer = await office.move({ type: 'issue', reason: 'returned_to_supplier', from: 'MAIN', supplier: office.idOf('MILL'), lines: [{ item: 'DESK', quantity }] });
      assert.ok(answer.ok, answer.message);
    },
    /** An order to MILL for DESK at 100.00 of which so many came, all unless the test says otherwise, and a bill of the whole order. */
    async supplied(quantity = 10, { came = quantity, price = 100, on, tax, discount, ...order }: { came?: number; price?: number; on?: string; tax?: string; discount?: number; with?: string; currency?: string } = {}) {
      const { id, lines: [line] } = await office.bought({ lines: [{ item: 'DESK', quantity, price, discount, tax }], ...order });
      const receipt = came ? await office.came(line, came, { ...(on ? { date: on } : {}), ...(order.with ? { with: order.with } : {}) }) : undefined;
      const bill = await office.draftPurchaseBill({ ...order, ...(on ? { bill_date: on } : {}), lines: [{ order_line: line, quantity, price, ...(discount ? { discount } : {}) }] });
      return { order: { id }, line, receipt: receipt!, bill: await office.posted(bill) };
    },
    toCredit: async (line: string) => Number((await office.rows('erp_purchase_order_line', { id: line }))[0].to_credit_quantity ?? 0),
  };
  return acts;
};

/** In this process, on an empty database. */
export const openCreditingFromSuppliers = async () => {
  const office = await openBillingFromSuppliers();
  return { ...office, ...creditingFromSuppliers(office) };
};
export type CreditingFromSuppliers = Awaited<ReturnType<typeof openCreditingFromSuppliers>>;
