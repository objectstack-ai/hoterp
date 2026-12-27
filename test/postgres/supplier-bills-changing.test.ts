import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { outcomes } from '../kit/concurrency';
import { runSuppliersAtOnce } from '../money/bills/supplier-at-once';
import { beside, codes, ROUNDS, TIMEOUT } from '../money/credits/at-once';

// Rules 59 and 69 to 71 of docs/stages/03/design.md: a bill beside what takes its goods away or changes it. What is billed and not here is right whatever comes first.
describe('Bills from suppliers beside a return, a change and Reverse, on PostgreSQL', () => {
  let at: Awaited<ReturnType<typeof runSuppliersAtOnce>>;
  beforeAll(async () => { at = await runSuppliersAtOnce(); }, 300_000);
  afterAll(() => at?.close());

  it('beside a return: the bill is first and what went back is not here, or somebody has to accept it', async () => {
    const { office, accounts, managers, drafted } = at;
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const one = await drafted();
      const back = await office.draftReturn('purchase', one.receipt, { lines: [{ of: one.receipt.lines[0], quantity: 2 }] });
      const answers = codes(await beside(round, () => office.postBill(one.bill, accounts[0]), () => office.postGoods('purchase', back, managers[0])));
      // What went back for good is neither here nor still to come (rule 71).
      expect(['ok ok', 'DIFFERENCE_NOT_ACCEPTED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await office.progress(one.line)).toEqual(answers === 'ok ok' ? { billed: 5, to_bill: 0, not_here: 2 } : { billed: 0, to_bill: 3, not_here: 0 });
      seen.add(answers);
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  }, TIMEOUT);

  it('beside Reverse of the receipt: both are there, because the goods are still to come, and they are billed and not here', async () => {
    const { office, accounts, managers, drafted } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const other = await drafted();
      expect(codes(await beside(round, () => office.postBill(other.bill, accounts[0]), () => office.reverseGoods('purchase', other.receipt, {}, managers[0]))), `round ${round}`).toBe('ok ok');
      expect(await office.progress(other.line)).toEqual({ billed: 5, to_bill: 0, not_here: 5 });
    }
  }, TIMEOUT);

  it('beside Reverse of a movement without an order: the bill is first and its goods are not here, or it is refused', async () => {
    const { office, accounts, managers } = at;
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 3, unit_cost: 10 }], { supplier: office.idOf('MILL') });
      const [draft] = await office.made(office.billGoods(movement));
      await office.withPaper(draft);
      const answers = codes(await beside(round, () => office.postBill(draft, accounts[0]), () => office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, managers[0])));
      expect(['ok ok', 'BILL_NOT_POSTED ok'], `round ${round}: ${answers}`).toContain(answers);
      const billed = answers === 'ok ok' ? 3 : 0;
      expect(await office.progress(movement.lines[0], 'erp_stock_movement_line')).toEqual({ billed, to_bill: 0, not_here: billed });
      seen.add(answers);
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  }, TIMEOUT);

  it('beside a change of its price: what nobody accepted is not posted', async () => {
    const { office, accounts, drafted } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const { bill } = await drafted();
      const [line] = await office.billLines(bill);
      const answers = await beside(round, () => office.editBillLine(line.id, { price: 120 }, accounts[0]), () => office.postBill(bill, accounts[1]));
      const [{ ok: changed }, { ok: posted }] = answers;
      expect(changed && posted, `round ${round}: ${codes(answers)}`).toBe(false);
      const { status, total } = await office.head(bill);
      expect([status, Number(total)]).toEqual(posted ? ['posted', 500] : ['draft', 600]);
    }
  }, TIMEOUT);

  it('two reverse one bill: once', async () => {
    const { office, drafted } = at;
    for (let round = 0; round < ROUNDS; round++) {
      const { line, bill } = await drafted();
      expect(await office.postBill(bill)).toMatchObject({ ok: true });
      expect(outcomes(await Promise.all([office.reverseBill(bill), office.reverseBill(bill)])), `round ${round}`).toEqual({ ok: 1, ALREADY_REVERSED: 1 });
      expect(await office.progress(line)).toEqual({ billed: 0, to_bill: 5, not_here: 0 });
    }
  }, TIMEOUT);
});
