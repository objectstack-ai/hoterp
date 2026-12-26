import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runSuppliersAtOnce } from '../money/bills/supplier-at-once';
import { beside, codes, ROUNDS, TIMEOUT } from '../money/credits/at-once';

// Rules 59 and 72 of docs/stages/03/design.md: nothing is credited twice, and what is billed and not here is right whatever comes first.
describe('Credits from suppliers that several people post at once, on PostgreSQL', () => {
  let at: Awaited<ReturnType<typeof runSuppliersAtOnce>>;
  beforeAll(async () => { at = await runSuppliersAtOnce(); }, 300_000);
  afterAll(() => at?.close());

  it('two credits for the same goods: one is posted', async () => {
    const { office, accounts } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const { receipt, bill, line } = await office.supplied(5);
      await office.back(receipt, 2);
      const credits = [await office.draftCredit(bill, [{ quantity: 2 }]), await office.draftCredit(bill, [{ quantity: 2 }])];
      expect(outcomes(await allAtOnce(accounts.slice(0, 2), (by, i) => office.postBill(credits[i], by))), `round ${round}`).toEqual({ ok: 1, BILL_NOT_POSTED: 1 });
      expect(await office.progress(line)).toEqual({ billed: 3, to_bill: 0, not_here: 0 });
    }
  }, TIMEOUT);

  it('a credit beside the receipt of its goods: it is first and they are to bill again, or it is refused', async () => {
    const { office, accounts, managers } = at;
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const { bill, line } = await office.supplied(5, { came: 3 });
      const credit = await office.draftCredit(bill, [{ quantity: 2 }]);
      const rest = await office.draftGoods('purchase', { with: 'MILL', lines: [{ for: line, quantity: 2 }] }, managers[0]);
      const answers = codes(await beside(round, () => office.postBill(credit, accounts[0]), () => office.postGoods('purchase', rest, managers[0])));
      expect(['ok ok', 'BILL_NOT_POSTED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await office.progress(line)).toEqual(answers === 'ok ok' ? { billed: 3, to_bill: 2, not_here: 0 } : { billed: 5, to_bill: 0, not_here: 0 });
      seen.add(answers);
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  }, TIMEOUT);

  it('a credit beside Reverse of its bill: only one of them', async () => {
    const { office, accounts } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const { bill, receipt, line } = await office.supplied(5);
      await office.back(receipt, 2);
      const credit = await office.draftCredit(bill, [{ quantity: 2 }]);
      const answers = codes(await beside(round, () => office.postBill(credit, accounts[0]), () => office.reverseBill(bill)));
      expect(['ok BILL_NOT_REVERSED', 'BILL_NOT_POSTED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await office.progress(line)).toEqual(answers.startsWith('ok') ? { billed: 3, to_bill: 0, not_here: 0 } : { billed: 0, to_bill: 3, not_here: 0 });
    }
  }, TIMEOUT);
});
