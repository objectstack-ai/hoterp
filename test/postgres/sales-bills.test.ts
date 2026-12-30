import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { billing, runBilling } from '../money/bills/acts';
import { confirming } from '../orders/confirming/acts';
import { goods } from '../orders/goods/acts';
import { returning } from '../orders/returns/acts';

const ROUNDS = 20;
const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

const TIMEOUT = 180_000;

// Rules 52, 58 and 59 of docs/stages/03/design.md with several people at once: whatever comes first, nothing is billed twice, and nothing that was not delivered.
describe('Bills to customers that several people post at once, on PostgreSQL', () => {
  const start = async () => {
    const office = await runBilling();
    const { delivered: _, ...moving } = goods(office);
    return { ...office, ...moving, ...returning({ ...office, ...moving }), act: confirming(office).act, ...billing(office) };
  };
  let office: Awaited<ReturnType<typeof start>>;
  let accounts: User[];
  let managers: User[];
  beforeAll(async () => {
    office = await start();
    [accounts, managers] = [await office.app.users(5, 'erp_accounts'), await office.app.users(2, 'erp_stock_manager')];
  }, 300_000);
  afterAll(async () => {
    await office?.billsAddUp();
    await office?.ordersAddUp();
    await office?.close();
  });

  /** An order of DESK of which 5 were delivered. No more is ordered than a test needs, because what is open reserves the desks of the next round. */
  const sold = async (quantity = 5) => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity, price: 100 }] });
    const delivery = await office.delivered(order.lines[0], 5);
    return { order, line: order.lines[0], delivery };
  };
  /** The same, and a draft bill of those 5. */
  const drafted = async (quantity?: number) => {
    const one = await sold(quantity);
    return { ...one, bill: (await office.made(office.bill(one.order)))[0] };
  };
  const codes = (answers: Answer[]) => answers.map(({ ok, code }) => (ok ? 'ok' : code!)).join(' ');
  /** Two things at once. The first two rounds leave no doubt which comes first, also on a busy machine; in the others it is close. */
  const beside = async (round: number, one: () => Promise<Answer>, other: () => Promise<Answer>) => {
    const [first, second] = round < 2 ? [round * 1500, (1 - round) * 1500] : [(round % 3) * 15, (round % 4) * 10];
    return Promise.all([later(first).then(one), later(second).then(other)]);
  };

  it('five press Bill for one delivery and post what they got: it is billed once', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { order, line } = await sold();
      const pressed = await allAtOnce(accounts, (by) => office.bill(order, by));
      for (const { ok, code } of pressed) if (!ok) expect(code).toBe('NOTHING_TO_BILL');
      const drafts = pressed.flatMap(({ ok, data }) => (ok ? data.drafts : [])) as { id: string }[];
      expect(drafts.length).toBeGreaterThan(0);
      const posted = await allAtOnce(accounts.slice(0, drafts.length), (by, i) => office.postBill(drafts[i], by));
      expect(outcomes(posted), `round ${round}`).toEqual({ ok: 1, ...(drafts.length > 1 ? { BILL_NOT_POSTED: drafts.length - 1 } : {}) });
      expect(await office.progress(line)).toEqual({ billed: 5, to_bill: 0 });
      for (const [i, { ok }] of posted.entries()) if (!ok) expect(await office.call('accounts', 'DELETE', `/data/erp_sales_bill/${drafts[i].id}`)).toMatchObject({ ok: true });
    }
  }, TIMEOUT);

  it('two bills of the same goods that were entered by hand are not both posted', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { line } = await sold();
      const bills = await Promise.all([3, 4].map((quantity) => office.draftSalesBill({ lines: [{ order_line: line, quantity }] })));
      const posted = await allAtOnce(accounts.slice(0, 2), (by, i) => office.postBill(bills[i], by));
      expect(outcomes(posted), `round ${round}`).toEqual({ ok: 1, BILL_NOT_POSTED: 1 });
      const billed = posted[0].ok ? 3 : 4;
      expect(await office.progress(line)).toEqual({ billed, to_bill: 5 - billed });
    }
  }, TIMEOUT);

  it('five post one bill: it is owed once', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { bill, line } = await drafted();
      expect(outcomes(await allAtOnce(accounts, (by) => office.postBill(bill, by)))).toEqual({ ok: 1, ALREADY_POSTED: 4 });
      expect(await office.rows('erp_receivable', { source_record: bill.id })).toHaveLength(1);
      expect(await office.progress(line)).toEqual({ billed: 5, to_bill: 0 });
    }
  }, TIMEOUT);

  it('every line is posted at the rate of the bill, also when the rate is corrected meanwhile, and the reversal is the exact opposite (rules 55 and 59)', async () => {
    const { id } = await office.exchange('EUR', 0.5, day(-10));
    const correct = async (rate: number) => expect(await office.call('accountsManager', 'PATCH', `/data/sys_exchange_rate/${id}`, { rate })).toMatchObject({ ok: true });
    const amounts = async (document: { id: string }) => [await office.head(document), ...(await office.billLines(document))].map(({ exchange_rate, company_amount }) => [Number(exchange_rate), Number(company_amount)]);
    for (let round = 0; round < 3; round++) {
      await correct(0.5);
      const bill = await office.draftSalesBill({ currency: 'EUR', bill_date: day(-5), lines: Array.from({ length: 150 }, () => ({ quantity: 1, price: 33.33 })) });
      // Post has to write each line, because the draft still has the rate from before.
      await correct(0.6);
      let posting = true;
      const [posted] = await Promise.all([
        office.postBill(bill).finally(() => { posting = false; }),
        (async () => { for (let i = 0; posting && i < 8; i++) await later(100).then(() => correct(i % 2 ? 0.6 : 0.7)); })(),
      ]);
      expect(posted).toMatchObject({ ok: true });
      const [[rate, total], ...lines] = await amounts(bill);
      expect([0.6, 0.7]).toContain(rate);
      expect(total).toBeCloseTo((150 * 33.33) / rate, 1);
      expect(new Set(lines.map(String))).toEqual(new Set([String([rate, Math.round(3333 / rate) / 100])]));
      expect(await amounts(await office.reversed(bill))).toEqual([[rate, -total], ...lines.map(([, amount]) => [rate, -amount])]);
    }
  }, TIMEOUT);

  it('a draft that is deleted while others change or post it goes with all its lines and its tax, or stays whole', async () => {
    await office.rate(20);
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const line = { price: 10, tax: '20 percent' };
      const { id, lines } = await office.draftSalesBill({ lines: Array(10).fill(line) });
      const posts = round % 2 === 1;
      const changes: ((by: User) => Promise<Answer>)[] = [
        (by) => by.call('DELETE', `/data/erp_sales_bill/${id}`),
        (by) => office.addBillLine({ id }, { category: office.idOf('Freight'), price: 10, tax_rate: office.idOf('20 percent') }, by),
        (by) => office.editBillLine(lines[0], { price: 20 }, by),
        (by) => by.call('DELETE', `/data/erp_sales_bill_line/${lines[9]}`),
        (by) => (posts ? office.postBill({ id }, by) : office.editBill({ id }, { note: 'Later' }, by)),
      ];
      const answers = await allAtOnce(accounts, (by, i) => later(i ? 0 : (round % 5) * 25).then(() => changes[i](by)));
      for (const { ok, status, code, message } of answers) if (!ok) expect([400, 404, 409], `round ${round}: ${status} ${code} ${message}`).toContain(status);
      const [bill] = await office.rows('erp_sales_bill', { id });
      const rows = await office.rows('erp_sales_bill_line', { sales_bill: id });
      const tax = await office.rows('erp_sales_bill_tax', { sales_bill: id });
      expect(!bill, `round ${round}`).toBe(answers[0].ok);
      seen.add(bill ? 'stayed' : 'gone');
      if (!bill) expect([rows, tax], `round ${round}`).toEqual([[], []]);
      else {
        const net = rows.reduce((sum, { amount }) => sum + Number(amount), 0);
        expect([Number(bill.net), Number(bill.tax), Number(tax[0].taxed_amount)], `round ${round}`).toEqual([net, net / 5, net]);
      }
    }
    expect(seen).toContain('gone');
  }, TIMEOUT);

  it('beside another delivery of the same line: both are there', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { line, bill } = await drafted(8);
      await office.desks(3);
      const next = await office.draftGoods('sales', { with: 'NORTH', lines: [{ for: line, quantity: 3 }] }, managers[0]);
      expect(codes(await beside(round, () => office.postBill(bill, accounts[0]), () => office.postGoods('sales', next, managers[0]))), `round ${round}`).toBe('ok ok');
      expect(await office.progress(line)).toEqual({ billed: 5, to_bill: 3 });
    }
  }, TIMEOUT);

  it('beside a return: the bill is posted first, or refused', async () => {
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const { line, bill, delivery } = await drafted();
      const back = await office.draftReturn('sales', delivery, { lines: [{ of: delivery.lines[0], quantity: 2 }] });
      const answers = codes(await beside(round, () => office.postBill(bill, accounts[0]), () => office.postGoods('sales', back, managers[0])));
      expect(['ok ok', 'BILL_NOT_POSTED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await office.progress(line)).toEqual(answers === 'ok ok' ? { billed: 5, to_bill: 0 } : { billed: 0, to_bill: 3 });
      expect(Number((await office.rows('erp_sales_order_line', { id: line }))[0].to_credit_quantity ?? 0)).toBe(answers === 'ok ok' ? 2 : 0);
      seen.add(answers);
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  }, TIMEOUT);

  it('beside Reverse of the delivery: one of them is refused', async () => {
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      const { line, bill, delivery } = await drafted();
      const answers = codes(await beside(round, () => office.postBill(bill, accounts[0]), () => office.reverseGoods('sales', delivery, {}, managers[0])));
      expect(['ok GOODS_ARE_BILLED', 'BILL_NOT_POSTED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await office.progress(line)).toEqual({ billed: answers.startsWith('ok') ? 5 : 0, to_bill: 0 });
      seen.add(answers);
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  }, TIMEOUT);

  it('beside Reverse of a movement without an order: one of them is refused', async () => {
    const seen = new Set<string>();
    for (let round = 0; round < ROUNDS; round++) {
      await office.desks(3);
      const movement = await office.issue('MAIN', [{ item: 'DESK', quantity: 3 }], { customer: office.idOf('NORTH') });
      const bill = await office.draftSalesBill({ lines: [{ movement_line: movement.lines[0], quantity: 3, price: 10 }] });
      const answers = codes(await beside(round, () => office.postBill(bill, accounts[0]), () => office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, managers[0])));
      expect(['ok GOODS_ARE_BILLED', 'BILL_NOT_POSTED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect((await office.progress(movement.lines[0], 'erp_stock_movement_line')).billed).toBe(answers.startsWith('ok') ? 3 : 0);
      seen.add(answers);
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  }, TIMEOUT);

  it('EX-03-164 two post what was brought over twice: it is owed once', async () => {
    const people = await office.app.users(2, 'erp_accounts_manager');
    for (let round = 0; round < ROUNDS; round++) {
      const reference = `OLD-${round}`;
      const drafts = [reference, ` ${reference.toLowerCase()}`].map((written) => office.draftSalesBill({ kind: 'opening', opening_amount: 700, reference: written }, 'accountsManager'));
      const [one, other] = await Promise.all(drafts);
      const answers = codes(await beside(round, () => office.postBill(one, people[0]), () => office.postBill(other, people[1])));
      expect(['ok BILL_NOT_POSTED', 'BILL_NOT_POSTED ok'], `round ${round}: ${answers}`).toContain(answers);
    }
  }, TIMEOUT);

  it('two reverse one bill while its goods are billed again: once', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { order, line, bill } = await drafted();
      await office.posted(bill);
      const answers = await Promise.all([office.reverseBill(bill), office.reverseBill(bill)]);
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, ALREADY_REVERSED: 1 });
      expect(await office.progress(line)).toEqual({ billed: 0, to_bill: 5 });
      await office.billed(order);
      expect(await office.progress(line)).toEqual({ billed: 5, to_bill: 0 });
    }
  }, TIMEOUT);
});
