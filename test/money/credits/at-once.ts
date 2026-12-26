import type { Answer } from '../../kit/app';
import { runCrediting } from './acts';

export const ROUNDS = 20;
export const TIMEOUT = 240_000;

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

export const codes = (answers: Answer[]) => answers.map(({ ok, code }) => (ok ? 'ok' : code!)).join(' ');

/** Two things at once. The first two rounds leave no doubt which comes first, also on a busy machine; in the others it is close. */
export const beside = async (round: number, one: () => Promise<Answer>, other: () => Promise<Answer>) => {
  const [first, second] = round < 2 ? [round * 1500, (1 - round) * 1500] : [(round % 3) * 15, (round % 4) * 10];
  return Promise.all([later(first).then(one), later(second).then(other)]);
};

/** Credits to customers with the people who post them at once, for the tests in `test/postgres`. */
export const runAtOnce = async () => {
  const office = await runCrediting();
  const [accounts, managers, chiefs] = [await office.app.users(5, 'erp_accounts'), await office.app.users(2, 'erp_stock_manager'), await office.app.users(2, 'erp_accounts_manager')];

  /** An order of DESK at 100.00 of which 5 were delivered and billed, and so many came back. */
  const sold = async ({ back = 0, ordered = 5 } = {}) => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: ordered, price: 100 }] });
    const delivery = await office.delivered(order.lines[0], 5);
    const bill = await office.billed(order);
    return { order, line: order.lines[0], delivery, bill, returned: back ? await office.back(delivery, back) : undefined };
  };
  /** What the customer owes for a bill and its credits, by their open items. */
  const owedFor = async (documents: { id: string }[]) => {
    const items = await Promise.all(documents.map(({ id }) => office.rows('erp_receivable', { source_record: id })));
    return items.flat().reduce((sum, { open_amount }) => sum + Number(open_amount), 0);
  };
  const close = async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
    await office.close();
  };
  return { office, accounts, managers, chiefs, sold, beside, owedFor, close };
};
