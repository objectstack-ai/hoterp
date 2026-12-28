import assert from 'node:assert/strict';
import { day } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';
import { accountsOffice } from '../money/accounts-office';
import type { Costingroom } from './costing-room';
import type { Billed } from './suppliers-bills';

/** A line of a bill. The price of one for an order is the order's, and Post holds it to that. */
type Line = { order_line?: string; movement_line?: string; quantity?: number; price: number };
/** What is credited of a line of a bill: so many, or so much of the price only. */
type Credit = { credited_line: string } & ({ quantity: number } | { price: number });

/** Bills and credits to NORTH, dated so many days from today, in the room of costs: entered by Accounts and posted. */
export const billingCustomers = async (room: Pick<Costingroom, 'create' | 'know' | 'idOf' | 'rows' | 'press'>) => {
  const office = accountsOffice(room);
  room.know('Freight', (await room.create('accountsManager', 'erp_bill_category', { name: 'Freight' })).id);
  const well = (answer: Answer) => {
    assert.ok(answer.ok, `${answer.status} ${answer.code} ${answer.message}`);
    return answer.data;
  };
  const numbered = async (id: string, lines: string[]): Promise<Billed> => ({ id, number: (await room.rows('erp_sales_bill', { id }))[0].bill_number, lines });
  const drafted = async (on: number, lines: Line[]) => {
    const { id, lines: ids } = await office.draftSalesBill({ bill_date: day(on), lines });
    return numbered(id, ids);
  };
  /** Answers what Post answered. */
  const post = ({ id }: { id: string }) => room.press('erp_sales_bill', 'erp_post_sales_bill', id, 'accounts');
  const posted = async (bill: Billed) => {
    well(await post(bill));
    return bill;
  };
  return {
    drafted,
    post,
    billed: async (on: number, lines: Line[]) => posted(await drafted(on, lines)),
    async credited(on: number, credits: Credit[]) {
      const { id, lines } = await office.draftSalesBill({ kind: 'credit', bill_date: day(on), lines: credits.map((line) => ('price' in line ? { quantity: 1, price_only: true, ...line } : line)) });
      return posted(await numbered(id, lines));
    },
    async reversed(bill: { id: string }, on: number) {
      const { id } = well(await room.press('erp_sales_bill', 'erp_reverse_sales_bill', bill.id, 'accountsManager', { bill_date: day(on) }));
      return numbered(id, []);
    },
  };
};
