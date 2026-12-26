import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { codes, ROUNDS, runAtOnce, TIMEOUT } from '../money/credits/at-once';

// Rules 57 to 59 of docs/stages/03/design.md with several people at once: nothing is credited twice.
describe('Credits to customers that several people post at once, on PostgreSQL', () => {
  let at: Awaited<ReturnType<typeof runAtOnce>>;
  beforeAll(async () => { at = await runAtOnce(); }, 300_000);
  afterAll(() => at?.close());

  it('five press Credit for one return and post what they got: it is credited once', async () => {
    const { office, accounts, sold, owedFor } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const { order, line, bill } = await sold({ back: 2 });
      const pressed = await allAtOnce(accounts, (by) => office.credit(order, by));
      for (const { ok, code } of pressed) if (!ok) expect(code).toBe('NOTHING_TO_CREDIT');
      const drafts = pressed.flatMap(({ ok, data }) => (ok ? data.drafts : [])) as { id: string }[];
      expect(drafts.length).toBeGreaterThan(0);
      const posted = await allAtOnce(accounts.slice(0, drafts.length), (by, i) => office.postBill(drafts[i], by));
      expect(outcomes(posted), `round ${round}`).toEqual({ ok: 1, ...(drafts.length > 1 ? { BILL_NOT_POSTED: drafts.length - 1 } : {}) });
      expect(await office.progress(line)).toEqual({ billed: 3, to_bill: 0 });
      expect(await office.toCredit(line)).toBe(0);
      expect(await owedFor([bill, ...drafts])).toBe(300);
      for (const [i, { ok }] of posted.entries()) if (!ok) expect(await office.call('accounts', 'DELETE', `/data/erp_sales_bill/${drafts[i].id}`)).toMatchObject({ ok: true });
    }
  }, TIMEOUT);

  it('two people credit one line of a bill, one for goods and one for the price: no more than it has', async () => {
    const { office, accounts, sold, beside, owedFor } = at;
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const { bill, line } = await sold({ back: 5 });
      const goodsBack = await office.draftCredit(bill, [{ quantity: 5 }]);
      const price = await office.draftCredit(bill, [{ price: 200 }]);
      const answers = codes(await beside(round, () => office.postBill(goodsBack, accounts[0]), () => office.postBill(price, accounts[1])));
      // Goods that come after the price take what is left of it. Whatever comes after the goods finds nothing.
      expect(['ok BILL_NOT_POSTED', 'ok ok'], `round ${round}: ${answers}`).toContain(answers);
      expect((await office.sums(goodsBack))[2]).toBe(answers === 'ok ok' ? 300 : 500);
      expect(await office.progress(line)).toEqual({ billed: 0, to_bill: 0 });
      expect(await owedFor([bill, goodsBack, price])).toBe(0);
      seen.add(answers);
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  }, TIMEOUT);

  it('two give back a price of one line without an order, where nothing else is held: no more than it has', async () => {
    const { office, accounts, owedFor } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const bill = await office.posted(await office.draftSalesBill({ lines: [{ quantity: 1, price: 500 }] }));
      const credits = [await office.draftCredit(bill, [{ price: 300 }]), await office.draftCredit(bill, [{ price: 300 }])];
      const answers = await allAtOnce(accounts.slice(0, 2), (by, i) => office.postBill(credits[i], by));
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, BILL_NOT_POSTED: 1 });
      expect(await owedFor([bill, ...credits])).toBe(200);
    }
  }, TIMEOUT);
});
