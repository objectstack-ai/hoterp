import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { codes, ROUNDS, runAtOnce, TIMEOUT } from '../money/credits/at-once';

// Rules 57 to 59 of docs/stages/03/design.md: a credit beside what else changes the same lines. Whatever comes first, nothing is credited that is with the customer, and nobody waits in a circle.
describe('Credits to customers that wait for a delivery, a return or each other, on PostgreSQL', () => {
  let at: Awaited<ReturnType<typeof runAtOnce>>;
  beforeAll(async () => { at = await runAtOnce(); }, 300_000);
  afterAll(() => at?.close());

  it('two credits that name the same two bills in another order wait for each other', async () => {
    const { office, accounts, sold, owedFor } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const [one, two] = [await sold(), await sold()];
      const lineOf = async ({ bill }: typeof one) => (await office.billLines(bill))[0].id as string;
      const lines = [await lineOf(one), await lineOf(two)];
      const both = [lines, [...lines].reverse()];
      const credits = await Promise.all(both.map((some) => office.draftSalesBill({ kind: 'credit', lines: some.map((credited_line) => ({ credited_line, price_only: true, quantity: 1, price: 300 })) })));
      const answers = await allAtOnce(accounts.slice(0, 2), (by, i) => office.postBill(credits[i], by));
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, BILL_NOT_POSTED: 1 });
      expect(await owedFor([one.bill, two.bill, ...credits])).toBe(400);
    }
  }, TIMEOUT);

  it('beside a delivery of the same line: the credit is posted first, or refused', async () => {
    const { office, accounts, managers, sold, beside } = at;
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const { order, line } = await sold({ back: 2, ordered: 7 });
      const [credit] = await office.made(office.credit(order));
      await office.desks(2);
      const next = await office.draftGoods('sales', { with: 'NORTH', lines: [{ for: line, quantity: 2 }] }, managers[0]);
      const answers = codes(await beside(round, () => office.postBill(credit, accounts[0]), () => office.postGoods('sales', next, managers[0])));
      expect(['ok ok', 'BILL_NOT_POSTED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await office.progress(line)).toEqual(answers === 'ok ok' ? { billed: 3, to_bill: 2 } : { billed: 5, to_bill: 0 });
      expect(await office.toCredit(line)).toBe(0);
      seen.add(answers);
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  }, TIMEOUT);

  it('beside the return of its goods: the return is posted first, or the credit is refused', async () => {
    const { office, accounts, managers, sold, beside } = at;
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const { line, bill, delivery } = await sold();
      const credit = await office.draftCredit(bill, [{ quantity: 2 }]);
      const back = await office.draftReturn('sales', delivery, { lines: [{ of: delivery.lines[0], quantity: 2 }] });
      const answers = codes(await beside(round, () => office.postBill(credit, accounts[0]), () => office.postGoods('sales', back, managers[0])));
      expect(['ok ok', 'BILL_NOT_POSTED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await office.progress(line)).toEqual({ billed: answers === 'ok ok' ? 3 : 5, to_bill: 0 });
      expect(await office.toCredit(line)).toBe(answers === 'ok ok' ? 0 : 2);
      seen.add(answers);
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  }, TIMEOUT);
});
