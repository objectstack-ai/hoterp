import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { codes, ROUNDS, runAtOnce, TIMEOUT } from '../money/credits/at-once';

// Rules 57 to 59 of docs/stages/03/design.md: a credit, its bill and Reverse at once. Whatever comes first, what the customer owes adds up.
describe('Credits to customers beside Reverse, on PostgreSQL', () => {
  let at: Awaited<ReturnType<typeof runAtOnce>>;
  beforeAll(async () => { at = await runAtOnce(); }, 300_000);
  afterAll(() => at?.close());

  it('beside Reverse of its bill: one of them is refused', async () => {
    const { office, accounts, chiefs, sold, beside, owedFor } = at;
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const { line, bill } = await sold();
      const credit = await office.draftCredit(bill, [{ price: 100 }]);
      const answers = codes(await beside(round, () => office.postBill(credit, accounts[0]), () => office.reverseBill(bill, undefined, chiefs[0])));
      expect(['ok BILL_NOT_REVERSED', 'BILL_NOT_POSTED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await office.progress(line)).toEqual(answers.startsWith('ok') ? { billed: 5, to_bill: 0 } : { billed: 0, to_bill: 5 });
      const reversals = await office.rows('erp_sales_bill', { reverses: bill.id }) as { id: string }[];
      expect(await owedFor([bill, credit, ...reversals])).toBe(answers.startsWith('ok') ? 400 : 0);
      seen.add(answers);
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  }, TIMEOUT);

  it('Reverse of a credit beside a second bill of the same goods: one of them is refused', async () => {
    const { office, accounts, managers, chiefs, sold, beside } = at;
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const { order, line, returned } = await sold({ back: 2 });
      const credit = await office.credited(order);
      expect(await office.reverseGoods('sales', returned!, {}, managers[0])).toMatchObject({ ok: true });
      const [again] = await office.made(office.bill(order));
      const answers = codes(await beside(round, () => office.reverseBill(credit, undefined, chiefs[0]), () => office.postBill(again, accounts[0])));
      expect(['ok BILL_NOT_POSTED', 'BILL_NOT_REVERSED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await office.progress(line)).toEqual({ billed: 5, to_bill: 0 });
      seen.add(answers);
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  }, TIMEOUT);

  it('two reverse one credit: once', async () => {
    const { office, chiefs, sold, owedFor } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const { order, line, bill } = await sold({ back: 2 });
      const credit = await office.credited(order);
      const answers = await allAtOnce(chiefs, (by) => office.reverseBill(credit, undefined, by));
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, ALREADY_REVERSED: 1 });
      expect(await office.progress(line)).toEqual({ billed: 5, to_bill: 0 });
      expect(await owedFor([bill, credit, ...await office.rows('erp_sales_bill', { reverses: credit.id }) as { id: string }[]])).toBe(500);
    }
  }, TIMEOUT);
});
