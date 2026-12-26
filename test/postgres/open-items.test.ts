import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runAccountsOffice } from '../money/accounts-office';
import { till, type Till } from '../money/till';

// "Two people never give the same open amount away": *How it is posted* in docs/stages/03/design.md.
describe('Open items that many people settle at the same moment, on PostgreSQL', () => {
  let office: Awaited<ReturnType<typeof runAccountsOffice>>;
  let desk: Till;
  let people: User[];
  beforeAll(async () => {
    office = await runAccountsOffice();
    desk = till(office);
    people = await office.app.users(40, 'erp_accounts');
  }, 300_000);
  afterAll(() => office?.close());
  afterEach(() => desk.addsUp());
  const inParallel = <T, R>(list: T[], work: (one: T) => Promise<R>) => Promise.all(list.map(work));
  const times = (count: number) => Array.from({ length: count }, (_, i) => i);
  /** What happened, for the message of a test that fails. */
  const said = (answers: Answer[]) => [...new Set(answers.filter(({ ok }) => !ok).map(({ status, code, message }) => `${status} ${code} ${message}`))].join('\n');

  it('EX-03-28: forty payments of 3.00 for a bill of 50.00', async () => {
    for (let round = 1; round <= 3; round++) {
      const bill = await desk.owes({ amount: 50 });
      const drafts = await inParallel(people, (by) => desk.draftPayment({ amount: 3, lines: [{ for: bill, amount: 3 }] }, by));
      const answers = await allAtOnce(people, (by, i) => desk.postPayment(drafts[i].id, by));
      expect(outcomes(answers), `round ${round}\n${said(answers)}`).toEqual({ ok: 16, PAYMENT_NOT_POSTED: 24 });
      expect(await desk.open(bill)).toBe(2);
    }
  });

  it('EX-03-95: a payment and the reversal of the bill it pays', async () => {
    for (let round = 1; round <= 10; round++) {
      const bill = await desk.owes({ amount: 100 });
      const before = await desk.balance('NORTH');
      const { id } = await desk.draftPayment({ amount: 100, lines: [{ for: bill, amount: 100 }] });
      const [paid, reversed] = await Promise.all([desk.postPayment(id), office.press('erp_sales_bill', 'erp_reverse_sales_bill', bill, 'accountsManager')]);
      expect(reversed, `round ${round}`).toMatchObject({ ok: true });
      // The payment is posted first and then open again, or it is refused. The bill is settled by its reversal alone either way.
      if (!paid.ok) expect(paid).toMatchObject({ code: 'PAYMENT_NOT_POSTED', message: expect.stringContaining('has been reversed') });
      expect(await desk.open(bill)).toBe(0);
      if (paid.ok) expect(await desk.open(id)).toBe(-100);
      expect(await desk.balance('NORTH')).toBe(before - 100 - (paid.ok ? 100 : 0));
    }
  });

  it('Match, Undo, Write Off, Post and Reverse beside each other: nobody blocks anybody, and every item is what its entries say', async () => {
    const [bills, payments] = [await inParallel(times(12), (i) => desk.owes({ amount: 100 + i, due: day(i) })), await inParallel(times(12), (i) => desk.paid({ amount: 90 + 3 * i }))];
    const REFUSED = ['NOT_MATCHED', 'NOT_UNDONE', 'NOT_WRITTEN_OFF', 'PAYMENT_NOT_POSTED', 'ALREADY_REVERSED'];
    for (let round = 0; round < 20; round++) {
      // Every round brings a bill and a payment in place of the oldest. Without them all is settled or reversed in the end, and nobody has anything to do.
      const place = round % 12;
      if (round) [bills[place], payments[place]] = [await desk.owes({ amount: 100 + round, due: day(round) }), await desk.paid({ amount: 90 + 3 * round })];
      const open = [...bills, ...payments.map(({ id }) => id)];
      const some = (from: number, count: number) => times(count).map((i) => open[(from * 7 + round * 5 + i * 11) % open.length]);
      const entries = (await office.rows('erp_receivable_entry')).filter(({ kind, reverses }) => kind === 'matched' && !reverses);
      const drafts = await inParallel(times(6), (i) => desk.draftPayment({ amount: 5, lines: [{ for: bills[(round + i) % bills.length], amount: 5 }] }));
      const work = [
        ...times(12).map((i) => () => desk.match(some(i, 5), people[i])),
        ...(entries.length ? times(10).map((i) => () => desk.undo(entries[(i * 13 + round) % entries.length].id, people[12 + i])) : []),
        ...drafts.map(({ id }, i) => () => desk.postPayment(id, people[22 + i])),
        ...times(2).map((i) => () => desk.writeOff(some(i + 20, 2), 'bank_charge', people[28 + i])),
        () => desk.reversePayment(payments[(round + 5) % 12].id),
        ...(round % 2 ? [() => office.press('erp_sales_bill', 'erp_reverse_sales_bill', bills[(round + 5) % 12], 'accountsManager')] : []),
      ];
      const answers = await Promise.all(work.map((press) => press()));
      const other = answers.filter(({ ok, code }) => !ok && !REFUSED.includes(code!));
      expect(other.map(({ status, code, message }) => `${status} ${code} ${message}`), `round ${round}`).toEqual([]);
      expect(answers.filter(({ ok }) => ok).length, `round ${round}\n${said(answers)}`).toBeGreaterThan(0);
      await desk.addsUp();
    }
  }, 300_000);

  it('a payment for 100 bills is posted within 4 seconds, and reversed too', async () => {
    const bills: string[] = [];
    for (const some of times(10)) bills.push(...(await inParallel(times(10), (i) => desk.owes({ with: 'SOUTH', amount: 10 + some + i / 100 }))));
    const total = Math.round(bills.reduce((sum, _, i) => sum + 1000 + 100 * Math.floor(i / 10) + (i % 10), 0)) / 100;
    const { id } = await desk.draftPayment({ with: 'SOUTH', amount: total });
    const timed = async (what: string, press: () => Promise<Answer>) => {
      const start = performance.now();
      const answer = await press();
      const ms = Math.round(performance.now() - start);
      console.log(`100 bills, ${what}: ${ms} ms`);
      expect(answer, answer.message).toMatchObject({ ok: true });
      expect(ms, what).toBeLessThan(4000);
    };
    await timed('Propose', () => desk.propose(id));
    expect(await office.rows('erp_customer_payment_line', { customer_payment: id })).toHaveLength(100);
    await timed('Post', () => desk.postPayment(id));
    expect(await desk.balance('SOUTH')).toBe(0);
    await timed('Reverse', () => desk.reversePayment(id));
    expect(await desk.balance('SOUTH')).toBe(total);
  }, 120_000);
});
