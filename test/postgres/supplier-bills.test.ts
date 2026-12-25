import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { billing } from '../money/bills/acts';
import { billingFromSuppliers, runBillingFromSuppliers } from '../money/bills/supplier-acts';
import { creditingFromSuppliers } from '../money/credits/supplier-acts';
import { goods } from '../orders/goods/acts';
import { returning } from '../orders/returns/acts';

const ROUNDS = 20;
const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

const TIMEOUT = 180_000;

// Rules 52, 59 and 69 to 72 of docs/stages/03/design.md with several people at once: no paper is posted twice, and what is billed and not here is right whatever comes first.
describe('Bills from suppliers that several people post at once, on PostgreSQL', () => {
  const start = async () => {
    const office = await runBillingFromSuppliers();
    const moving = goods(office);
    const acts = { ...office, ...moving, ...returning({ ...office, ...moving }), billsAddUp: billing(office).billsAddUp, ...billingFromSuppliers(office) };
    return { ...acts, ...creditingFromSuppliers(acts) };
  };
  let office: Awaited<ReturnType<typeof start>>;
  let accounts: User[];
  let managers: User[];
  beforeAll(async () => {
    office = await start();
    [accounts, managers] = [await office.app.users(10, 'erp_accounts'), await office.app.users(2, 'erp_stock_manager')];
  }, 300_000);
  afterAll(async () => {
    await office?.billsAddUp();
    await office?.ordersAddUp();
    await office?.close();
  });

  /** An order for so many DESK of which 5 came, and a bill of those 5 with its paper. */
  const drafted = async (quantity = 5) => {
    const order = await office.bought({ lines: [{ item: 'DESK', quantity, price: 100 }] });
    const [line] = order.lines;
    const receipt = await office.came(line, 5);
    return { order, line, receipt, bill: await office.withPaper((await office.made(office.bill(order)))[0]) };
  };
  const codes = (answers: Answer[]) => answers.map(({ ok, code }) => (ok ? 'ok' : code!)).join(' ');
  /** Two things at once. The first two rounds leave no doubt which comes first, also on a busy machine; in the others it is close. */
  const beside = async (round: number, one: () => Promise<Answer>, other: () => Promise<Answer>) => {
    const [first, second] = round < 2 ? [round * 1500, (1 - round) * 1500] : [(round % 3) * 15, (round % 4) * 10];
    return Promise.all([later(first).then(one), later(second).then(other)]);
  };

  it('the same paper that two people entered is posted once', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const bills = await Promise.all([1, 2].map(async () => office.withPaper(await office.draftPurchaseBill({ lines: [{ quantity: 1, price: 50 }] }), { number: `TWICE-${round}` })));
      const posted = await allAtOnce(accounts.slice(0, 2), (by, i) => office.postBill(bills[i], by));
      expect(outcomes(posted), `round ${round}`).toEqual({ ok: 1, BILL_NOT_POSTED: 1 });
      expect(posted.find(({ ok }) => !ok)!.message).toContain(`TWICE-${round}`);
      expect((await office.rows('erp_payable')).filter(({ source_record }) => bills.some(({ id }) => id === source_record))).toHaveLength(1);
    }
  }, TIMEOUT);

  it('five post one bill: it is owed once', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { bill, line } = await drafted();
      expect(outcomes(await allAtOnce(accounts.slice(0, 5), (by) => office.postBill(bill, by)))).toEqual({ ok: 1, ALREADY_POSTED: 4 });
      expect(await office.rows('erp_payable', { source_record: bill.id })).toHaveLength(1);
      expect(await office.progress(line)).toEqual({ billed: 5, to_bill: 0, not_here: 0 });
    }
  }, TIMEOUT);

  it('EX-03-46 ten bills of one order at once are all posted', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { lines: [line] } = await office.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      await office.came(line, 10);
      const bills = await Promise.all(accounts.map(async () => office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: line, quantity: 1, price: 100 }] }))));
      expect(outcomes(await allAtOnce(accounts, (by, i) => office.postBill(bills[i], by))), `round ${round}`).toEqual({ ok: 10 });
      expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0, not_here: 0 });
    }
  }, TIMEOUT);

  it('beside another receipt of the same line: both are there', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { line, bill } = await drafted(8);
      const next = await office.draftGoods('purchase', { with: 'MILL', lines: [{ for: line, quantity: 3 }] }, managers[0]);
      expect(codes(await beside(round, () => office.postBill(bill, accounts[0]), () => office.postGoods('purchase', next, managers[0]))), `round ${round}`).toBe('ok ok');
      expect(await office.progress(line)).toEqual({ billed: 5, to_bill: 3, not_here: 0 });
    }
  }, TIMEOUT);

  it('beside a return, and beside Reverse of the receipt: both are there, and the goods are billed and not here', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const one = await drafted();
      const back = await office.draftReturn('purchase', one.receipt, { lines: [{ of: one.receipt.lines[0], quantity: 2 }] });
      expect(codes(await beside(round, () => office.postBill(one.bill, accounts[0]), () => office.postGoods('purchase', back, managers[0]))), `round ${round}`).toBe('ok ok');
      expect(await office.progress(one.line)).toEqual({ billed: 5, to_bill: 0, not_here: 2 });

      const other = await drafted();
      expect(codes(await beside(round, () => office.postBill(other.bill, accounts[0]), () => office.reverseGoods('purchase', other.receipt, {}, managers[0]))), `round ${round}`).toBe('ok ok');
      expect(await office.progress(other.line)).toEqual({ billed: 5, to_bill: 0, not_here: 5 });
    }
  }, TIMEOUT);

  it('beside Reverse of a movement without an order: the bill is first and its goods are not here, or it is refused', async () => {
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
    for (let round = 0; round < ROUNDS; round++) {
      const { line, bill } = await drafted();
      expect(await office.postBill(bill)).toMatchObject({ ok: true });
      expect(outcomes(await Promise.all([office.reverseBill(bill), office.reverseBill(bill)])), `round ${round}`).toEqual({ ok: 1, ALREADY_REVERSED: 1 });
      expect(await office.progress(line)).toEqual({ billed: 0, to_bill: 5, not_here: 0 });
    }
  }, TIMEOUT);

  it('two credits for the same goods: one is posted', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { receipt, bill, line } = await office.supplied(5);
      await office.back(receipt, 2);
      const credits = [await office.draftCredit(bill, [{ quantity: 2 }]), await office.draftCredit(bill, [{ quantity: 2 }])];
      expect(outcomes(await allAtOnce(accounts.slice(0, 2), (by, i) => office.postBill(credits[i], by))), `round ${round}`).toEqual({ ok: 1, BILL_NOT_POSTED: 1 });
      expect(await office.progress(line)).toEqual({ billed: 3, to_bill: 0, not_here: 0 });
    }
  }, TIMEOUT);

  it('a credit beside the receipt of its goods: it is first and they are to bill again, or it is refused', async () => {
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
