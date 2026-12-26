import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runSuppliersAtOnce } from '../money/bills/supplier-at-once';
import { beside, codes, ROUNDS, TIMEOUT } from '../money/credits/at-once';

// Rules 52, 59, 69 and 70 of docs/stages/03/design.md with several people at once: no paper is posted twice, and what is billed is right whatever comes first.
describe('Bills from suppliers that several people post at once, on PostgreSQL', () => {
  let at: Awaited<ReturnType<typeof runSuppliersAtOnce>>;
  beforeAll(async () => { at = await runSuppliersAtOnce(); }, 300_000);
  afterAll(() => at?.close());

  it('the same paper that two people entered is posted once', async () => {
    const { office, accounts } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const bills = await Promise.all([1, 2].map(async () => office.withPaper(await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 50 }] }), { number: `TWICE-${round}` })));
      const posted = await allAtOnce(accounts.slice(0, 2), (by, i) => office.postBill(bills[i], by));
      expect(outcomes(posted), `round ${round}`).toEqual({ ok: 1, BILL_NOT_POSTED: 1 });
      expect(posted.find(({ ok }) => !ok)!.message).toContain(`TWICE-${round}`);
      expect((await office.rows('erp_payable')).filter(({ source_record }) => bills.some(({ id }) => id === source_record))).toHaveLength(1);
    }
  }, TIMEOUT);

  it('five post one bill: it is owed once', async () => {
    const { office, accounts, drafted } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const { bill, line } = await drafted();
      expect(outcomes(await allAtOnce(accounts.slice(0, 5), (by) => office.postBill(bill, by)))).toEqual({ ok: 1, ALREADY_POSTED: 4 });
      expect(await office.rows('erp_payable', { source_record: bill.id })).toHaveLength(1);
      expect(await office.progress(line)).toEqual({ billed: 5, to_bill: 0, not_here: 0 });
    }
  }, TIMEOUT);

  it('EX-03-46 ten bills of one order at once are all posted', async () => {
    const { office, accounts } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const { lines: [line] } = await office.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      await office.came(line, 10);
      const bills = await Promise.all(accounts.map(async () => office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: line, quantity: 1, price: 100 }] }))));
      expect(outcomes(await allAtOnce(accounts, (by, i) => office.postBill(bills[i], by))), `round ${round}`).toEqual({ ok: 10 });
      expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0, not_here: 0 });
    }
  }, TIMEOUT);

  it('beside another receipt of the same line: both are there', async () => {
    const { office, accounts, managers, drafted } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const { line, bill } = await drafted(8);
      const next = await office.draftGoods('purchase', { with: 'MILL', lines: [{ for: line, quantity: 3 }] }, managers[0]);
      expect(codes(await beside(round, () => office.postBill(bill, accounts[0]), () => office.postGoods('purchase', next, managers[0]))), `round ${round}`).toBe('ok ok');
      expect(await office.progress(line)).toEqual({ billed: 5, to_bill: 3, not_here: 0 });
    }
  }, TIMEOUT);
});
