import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, type Role } from '../../fixtures/stock-company';
import { openCredit, type CreditOffice } from './acts';

/** Rules 83 and 84 of docs/stages/03/design.md. */
describe('Ageing and statements', () => {
  let office: CreditOffice;
  let desk: CreditOffice['desk'];
  beforeAll(async () => {
    office = await openCredit();
    ({ desk } = office);
  });
  afterAll(() => office?.close());
  beforeEach(() => office.start());
  afterEach(() => desk.addsUp());
  const ok = (answer: { ok: boolean; message?: string }) => expect(answer, answer.message).toMatchObject({ ok: true });

  describe('Ageing', () => {
    it('EX-03-36: on today, and four days ago', async () => {
      const [first] = [await desk.owes({ amount: 100, date: day(-60), due: day(-45) }), await desk.owes({ amount: 200, date: day(-60), due: day(-5) }), await desk.owes({ amount: 300, date: day(-60), due: day(10) })];
      await desk.paid({ amount: 100, date: day(-3), lines: [{ for: first, amount: 100 }] });
      await desk.paid({ amount: 50, date: day(-2) });
      const today = { not_due: 300, to_30: 200, not_used: -50, total: 450 };
      expect(await office.ageing()).toEqual({ 'NORTH USD': today, 'sum USD': today });
      const then = { not_due: 300, to_30: 200, to_60: 100, total: 600 };
      expect(await office.ageing('sales', day(-4))).toEqual({ 'NORTH USD': then, 'sum USD': then });
    });

    it('EX-03-34: a match counts from the later of both dates', async () => {
      const bill = await desk.owes({ amount: 100, date: day(-20), due: day(-20) });
      const { id } = await desk.paid({ amount: 100, date: day(-12) });
      ok(await desk.match([bill, id]));
      expect((await office.ageing('sales', day(-13)))['NORTH USD']).toEqual({ to_30: 100, total: 100 });
      expect(await office.ageing('sales', day(-12))).toEqual({});
    });

    it('the days at which one column ends and the next begins, and each currency for itself', async () => {
      for (const [i, days] of [0, 1, 30, 31, 60, 61, 90, 91].entries()) await desk.owes({ amount: 2 ** i, date: day(-100), due: day(-days) });
      await office.exchange('EUR', 0.8, day(-200));
      await desk.owes({ with: 'SOUTH', amount: 7, currency: 'EUR', due: day(3) });
      await desk.owes({ with: 'SOUTH', amount: 5, due: day(3) });
      const north = { not_due: 1, to_30: 6, to_60: 24, to_90: 96, more: 128, total: 255 };
      expect(await office.ageing()).toEqual({
        'NORTH USD': north, 'SOUTH USD': { not_due: 5, total: 5 }, 'sum USD': { ...north, not_due: 6, total: 260 },
        'SOUTH EUR': { not_due: 7, total: 7 }, 'sum EUR': { not_due: 7, total: 7 },
      });
      // Tomorrow everything is a day older.
      expect((await office.ageing('sales', day(1)))['NORTH USD']).toEqual({ to_30: 3, to_60: 12, to_90: 48, more: 192, total: 255 });
    });

    it('of suppliers', async () => {
      await office.payables.paid({ amount: 75, date: day(-2) });
      expect(await office.ageing('purchase')).toEqual({ 'MILL USD': { not_used: -75, total: -75 }, 'sum USD': { not_used: -75, total: -75 } });
      expect(await office.ageing('purchase', day(-3))).toEqual({});
    });
  });

  it('what is open has the reference of its document, also when that is reversed, and is found by it', async () => {
    const bill = await desk.owes({ amount: 10, reference: 'PO 4711' });
    const back = await desk.reverseBill(bill);
    const plain = await desk.owes({ amount: 10 });
    const paid = await desk.paid({ amount: 10, reference: 'Transfer 12' });
    ok(await desk.reversePayment(paid.id));
    const [{ id: returned }] = await office.rows('erp_customer_payment', { reverses: paid.id });
    const referenceOf = async (document: string) => (await desk.itemsOf(document)).map(({ reference }) => reference ?? null);
    expect(await Promise.all([bill, back, plain, paid.id, returned].map(referenceOf))).toEqual([['PO 4711'], ['PO 4711'], [null], ['Transfer 12'], ['Transfer 12']]);
    const sent = await office.payables.paid({ amount: 10, reference: 'Transfer 13' });
    expect((await office.payables.itemsOf(sent.id)).map(({ reference }) => reference)).toEqual(['Transfer 13']);
    const { data } = await office.call('accounts', 'GET', '/data/erp_receivable?search=4711');
    expect(data.records.map(({ source_record }: { source_record: string }) => source_record).sort()).toEqual([bill, back].sort());
  });

  describe('A statement', () => {
    it('EX-03-37: the balance before, what moved with the balance after each, and what is open', async () => {
      const first = await desk.owes({ amount: 500, date: day(-40), due: day(-11), reference: 'PO 77' });
      await desk.paid({ amount: 200, date: day(-25), reference: 'Transfer 9', lines: [{ for: first, amount: 200 }] });
      const second = await desk.owes({ amount: 300, date: day(-20), due: day(10) });
      await desk.owes({ amount: -50, date: day(-10) });
      // A write-off is dated as the payment that brings it, or today.
      await desk.paid({ amount: 0.01, date: day(-5), lines: [{ for: second, amount: 0.01, written_off: 9.99, write_off_reason: 'bank_charge' }] });
      const { before, after, moved, lines, open, overdue } = await office.statement('NORTH', { from_date: day(-30), to_date: day() });
      expect([before, after]).toEqual([500, 540]);
      expect(moved).toEqual([['payment', -200, 300], ['bill', 300, 600], ['credit', -50, 550], ['payment', -0.01, 549.99], ['written_off', -9.99, 540]]);
      expect(lines.slice(0, 2).map(({ reference }) => reference)).toEqual(['Transfer 9', null]);
      expect(open).toEqual([['bill', 300, 11], ['credit', -50, 0], ['bill', 290, 0]]);
      expect(overdue).toBe(300);
      expect(lines.filter(({ part }) => part === 'open').map(({ reference }) => reference)).toContain('PO 77');

      // One statement ends at the balance that the next begins with.
      const until = await office.statement('NORTH', { from_date: day(-60), to_date: day(-15) });
      const since = await office.statement('NORTH', { from_date: day(-14) });
      expect([until.before, until.after, since.before, since.after]).toEqual([0, 600, 600, 540]);
      // What was open that day, not what is left of it now.
      expect(until.open).toEqual([['bill', 300, 0], ['bill', 300, 0]]);
    });

    it('EX-03-82: what is open on a day follows the matches as they are now', async () => {
      const bill = await desk.owes({ amount: 100, date: day(-20) });
      const [one, two] = [await desk.paid({ amount: 100, date: day(-17) }), await desk.paid({ amount: 100, date: day(-16) })];
      ok(await desk.match([bill, one.id]));
      ok(await desk.undo((await desk.settledOn(bill))[0].id));
      ok(await desk.match([bill, two.id]));
      const open = async (to_date: string) => (await office.statement('NORTH', { from_date: day(-30), to_date })).lines.filter(({ part }) => part === 'open').map(({ document_number, open_amount }) => [document_number, Number(open_amount)]);
      expect(await open(day(-15))).toEqual([[two.number, -100]]);
      expect(await open(day())).toEqual([[one.number, -100]]);
    });

    it('a payment for two orders is one line, and a write-off that is undone is two', async () => {
      const orders = [await office.ordered({ lines: [{ item: 'DESK', quantity: 1, price: 100 }] }), await office.ordered({ lines: [{ item: 'DESK', quantity: 1, price: 200 }] })];
      await desk.paid({ amount: 300, lines: [{ order: orders[0].id, amount: 100 }, { order: orders[1].id, amount: 200 }] });
      const bill = await desk.owes({ amount: 10 });
      ok(await desk.writeOff([bill], 'bank_charge'));
      ok(await desk.undo((await desk.settledOn(bill))[0].id));
      const { moved, open } = await office.statement('NORTH');
      expect(moved.map(([kind, changed]) => `${kind} ${changed}`).sort()).toEqual(['bill 10', 'payment -300', 'write_off_undone 10', 'written_off -10']);
      expect(open.map(([kind, amount]) => [kind, amount]).sort()).toEqual([['bill', 10], ['payment', -100], ['payment', -200]]);
    });

    it('is for one currency, that of the customer unless another is asked for, and names the others', async () => {
      await office.exchange('EUR', 0.8, day(-30));
      await desk.owes({ amount: 100 });
      await desk.owes({ amount: 80, currency: 'EUR' });
      const usual = await office.statement('NORTH');
      expect([usual.head.currency, usual.after, usual.head.other_currencies]).toEqual(['USD', 100, 'EUR']);
      const euros = await office.statement('NORTH', { currency: 'eur' });
      expect([euros.head.currency, euros.after, euros.head.other_currencies]).toEqual(['EUR', 80, 'USD']);
    });

    it('of a supplier has the supplier\'s own bill numbers', async () => {
      const { id } = await office.draftPurchaseBill({ supplier_bill_number: 'INV-7', lines: [{ price: 120 }] });
      ok(await office.press('erp_purchase_bill', 'erp_post_purchase_bill', id, 'accountsManager').then(async (answer) => (answer.ok ? answer : office.press('erp_purchase_bill', 'probe_post_purchase_bill', id, 'accountsManager'))));
      await office.payables.paid({ amount: 20 });
      const { moved, after, lines } = await office.statement('MILL', {}, 'purchase');
      expect([moved.map(([kind, amount]) => [kind, amount]).sort(), after]).toEqual([[['bill', 120], ['payment', -20]], 100]);
      expect(lines.find(({ kind }) => kind === 'bill')!.reference).toBe('INV-7');
    });

    it('goes from the first day of the month before through today, and never backwards', async () => {
      const { head } = await office.statement('NORTH');
      const [year, month] = day().split('-').map(Number);
      expect([head.from_date, head.to_date].map((date) => String(date).slice(0, 10))).toEqual([`${month === 1 ? year - 1 : year}-${String(month === 1 ? 12 : month - 1).padStart(2, '0')}-01`, day()]);
      expect(await office.pressStatement('NORTH', { from_date: day(), to_date: day(-1) })).toMatchObject({ ok: false, code: 'PERIOD_BACKWARDS' });
    });

    it('is seen by whoever asked for it only, and changed by nobody', async () => {
      await desk.owes({ amount: 100 });
      const { id, lines: [line] } = await office.statement('NORTH');
      const reads = async (by: Role) => (await office.call(by, 'GET', `/data/erp_statement/${id}`)).ok || (await office.call(by, 'GET', `/data/erp_statement_line/${line.id}`)).ok;
      const readers: Role[] = [];
      for (const by of ['employee', 'clerk', 'sales', 'purchasing', 'accounts', 'accountsManager'] as const) if (await reads(by)) readers.push(by);
      expect(readers).toEqual(['accounts']);
      for (const [method, path, values] of [
        ['PATCH', `/erp_statement/${id}`, { balance_after: 1 }], ['DELETE', `/erp_statement/${id}`], ['PATCH', `/erp_statement_line/${line.id}`, { amount: 1 }], ['DELETE', `/erp_statement_line/${line.id}`],
        ['POST', '/erp_statement', { party: 'North', currency: 'USD', from_date: day(), to_date: day(), balance_before: 0, balance_after: 0, overdue: 0 }],
      ] as const) expect(await office.call('accounts', method, `/data${path}`, values), `${method} ${path}`).toMatchObject({ ok: false });
    });
  });
});
