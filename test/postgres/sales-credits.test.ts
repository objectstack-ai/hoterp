import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runCrediting } from '../money/credits/acts';

const ROUNDS = 20;
const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

const TIMEOUT = 240_000;

// Rules 57 to 59 of docs/stages/03/design.md with several people at once: whatever comes first, nothing is credited twice, and nothing that is with the customer.
describe('Credits to customers that several people post at once, on PostgreSQL', () => {
  let office: Awaited<ReturnType<typeof runCrediting>>;
  let accounts: User[];
  let [managers, chiefs]: User[][] = [];
  beforeAll(async () => {
    office = await runCrediting();
    [accounts, managers, chiefs] = [await office.app.users(5, 'erp_accounts'), await office.app.users(2, 'erp_stock_manager'), await office.app.users(2, 'erp_accounts_manager')];
  }, 300_000);
  afterAll(async () => {
    await office?.billsAddUp();
    await office?.ordersAddUp();
    await office?.close();
  });

  /** An order of DESK at 100.00 of which 5 were delivered and billed, and so many came back. */
  const sold = async ({ back = 0, ordered = 5 } = {}) => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: ordered, price: 100 }] });
    const delivery = await office.delivered(order.lines[0], 5);
    const bill = await office.billed(order);
    return { order, line: order.lines[0], delivery, bill, returned: back ? await office.back(delivery, back) : undefined };
  };
  const codes = (answers: Answer[]) => answers.map(({ ok, code }) => (ok ? 'ok' : code!)).join(' ');
  /** Two things at once. The first two rounds leave no doubt which comes first, also on a busy machine; in the others it is close. */
  const beside = async (round: number, one: () => Promise<Answer>, other: () => Promise<Answer>) => {
    const [first, second] = round < 2 ? [round * 1500, (1 - round) * 1500] : [(round % 3) * 15, (round % 4) * 10];
    return Promise.all([later(first).then(one), later(second).then(other)]);
  };
  /** What the customer owes for a bill and its credits, by their open items. */
  const owedFor = async (documents: { id: string }[]) => {
    const items = await Promise.all(documents.map(({ id }) => office.rows('erp_receivable', { source_record: id })));
    return items.flat().reduce((sum, { open_amount }) => sum + Number(open_amount), 0);
  };

  it('five press Credit for one return and post what they got: it is credited once', async () => {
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

  it('two credits that name the same two bills in another order wait for each other', async () => {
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

  it('two give back a price of one line without an order, where nothing else is held: no more than it has', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const bill = await office.posted(await office.draftSalesBill({ lines: [{ quantity: 1, price: 500 }] }));
      const credits = [await office.draftCredit(bill, [{ price: 300 }]), await office.draftCredit(bill, [{ price: 300 }])];
      const answers = await allAtOnce(accounts.slice(0, 2), (by, i) => office.postBill(credits[i], by));
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, BILL_NOT_POSTED: 1 });
      expect(await owedFor([bill, ...credits])).toBe(200);
    }
  }, TIMEOUT);

  it('beside a delivery of the same line: the credit is posted first, or refused', async () => {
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

  it('beside Reverse of its bill: one of them is refused', async () => {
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
