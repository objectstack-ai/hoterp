import { expect } from 'vitest';
import { day } from '../../fixtures/stock-company';
import type { Billing } from './acts';

/** What the tests of the rules of bills to customers have in common. `office` is asked for each time: a test file opens it only when it starts. */
export const stepsOf = (office: () => Billing) => {
  /** An order of DESK of which so many were delivered. */
  const sold = async (quantity = 5, others: Record<string, unknown> = {}, on?: string) => {
    const order = await office().ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }], ...others });
    if (quantity) await office().delivered(order.lines[0], quantity, { ...(on ? { date: on } : {}), with: String(others.with ?? 'NORTH') });
    return order;
  };
  /** What a movement brought to a customer without an order. */
  const given = async (customer = 'NORTH', quantity = 3, date?: string) => {
    const on = date ? { date } : {};
    await office().receive('MAIN', [{ item: 'DESK', quantity }], on);
    return office().issue('MAIN', [{ item: 'DESK', quantity }], { customer: office().idOf(customer), ...on });
  };
  /** Enters the price of the one line. */
  const at = async (price: number, [draft]: { id: string }[]) => {
    const [line] = await office().billLines(draft);
    expect(await office().editBillLine(line.id, { price })).toMatchObject({ ok: true });
    return draft;
  };
  /** Posting is refused for this reason, and leaves a draft that nobody owes. */
  const refused = async (bill: { id: string }, reason: string | RegExp, by: 'accounts' | 'accountsManager' = 'accounts') => {
    const before = await office().rows('erp_receivable');
    const answer = await office().postBill(bill, by);
    expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
    if (typeof reason === 'string') expect(answer.message).toContain(reason);
    else expect(answer.message).toMatch(reason);
    expect((await office().head(bill)).status).toBe('draft');
    expect(await office().rows('erp_receivable')).toEqual(before);
  };

  return { sold, given, at, refused };
};
