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

    it('EX-03-198: one table with a sum for each currency; and a limit is reached with the last cent, not before', async () => {
      await office.setCredit('NORTH', { credit_limit: 1000 });
      await office.exchange('EUR', 0.8, day(-30));
      await desk.owes({ amount: 999.99 });
      await desk.owes({ with: 'SOUTH', amount: 400, currency: 'EUR' });
      const all = await office.ageing();
      expect(Object.fromEntries(Object.entries(all).filter(([who]) => who.startsWith('sum')).map(([who, { total }]) => [who, total]))).toEqual({ 'sum USD': 999.99, 'sum EUR': 400 });
      expect(await office.limits()).toMatchObject({ NORTH: { used: '99 %', left: '0.01' } });
      await desk.owes({ amount: 0.01 });
      expect(await office.limits()).toMatchObject({ NORTH: { used: '100 %', left: '0.00' } });
    });

    // Its bills are dated in a period that is closed for stock and accounts. Accounts can be closed with rule 86.
    it('EX-03-199: by the due dates of now, and on a later day as if nothing is paid until then', async () => {
      const first = await desk.owes({ amount: 300, date: day(-40), due: day(-20) });
      await desk.owes({ amount: 200, date: day(-20), due: day(10) });
      ok(await office.press('erp_sales_bill', 'erp_change_sales_bill_due_date', first, 'accounts', { due_date: day(5) }));
      for (const [on, columns, said] of [[-5, { not_due: 500 }, day(-5)], [0, { not_due: 500 }, day()], [15, { to_30: 500 }, `${day(15)}, if nothing is paid by then`]] as const) {
        expect((await office.ageing('sales', day(on)))['NORTH USD']).toEqual({ ...columns, total: 500 });
        expect((await office.pressAgeing('sales', day(on))).data.day).toBe(said);
      }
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
      const { before, after, moved, lines, openLines, open, overdue } = await office.statement('NORTH', { from_date: day(-30), to_date: day() });
      expect([before, after]).toEqual([500, 540]);
      expect(moved).toEqual([['payment', -200, 300], ['bill', 300, 600], ['credit', -50, 550], ['payment', -0.01, 549.99], ['written_off', -9.99, 540]]);
      expect(lines.slice(0, 2).map(({ reference }) => reference)).toEqual(['Transfer 9', null]);
      expect(open).toEqual([['bill', 300, 11], ['credit', -50, 0], ['bill', 290, 0]]);
      expect(overdue).toBe(300);
      // To store a line takes a thousandth of a second, so what stands in both parts is stored once.
      expect(lines.map(({ part }) => part)).toEqual(['moved', 'both', 'both', 'moved', 'moved', 'open']);
      expect(openLines.map(({ reference }) => reference)).toContain('PO 77');

      // One statement ends at the balance that the next begins with.
      const until = await office.statement('NORTH', { from_date: day(-60), to_date: day(-15) });
      const since = await office.statement('NORTH', { from_date: day(-14) });
      expect([until.before, until.after, since.before, since.after]).toEqual([0, 600, 600, 540]);
      // What was open that day, not what is left of it now.
      expect(until.open).toEqual([['bill', 300, 0], ['bill', 300, 0]]);
      // What is dated the first day is in the period, and not in the balance before it.
      const oneDay = await office.statement('NORTH', { from_date: day(-20), to_date: day(-20) });
      expect([oneDay.before, oneDay.moved, oneDay.after]).toEqual([300, [['bill', 300, 600]], 600]);
    });

    describe('EX-03-216: on one day', () => {
      const today = async (from = 0) => (await office.statement('NORTH', { from_date: day(from) })).moved;
      /** *Write Off* is of today. Only a payment brings one of an earlier day, and the example has none. */
      const writtenOff = async (bill: string, date?: string) => {
        ok(await desk.writeOff([bill], 'bank_charge', 'accountsManager', 10));
        const { id } = (await desk.settledOn(bill)).at(-1)!;
        if (date) await office.stack.kernel.getService<any>('objectql').update('erp_receivable_entry', { entry_date: date }, { where: { id }, context: { isSystem: true } });
        return id as string;
      };

      it('a bill stands before its payment, and a credit between the two', async () => {
        // The payment is entered first, so that nothing stands right by the order in which it was written.
        await desk.paid({ amount: 300, date: day(-3) });
        await desk.owes({ amount: 300, date: day(-3) });
        await desk.paid({ amount: 400, date: day(-2) });
        await desk.owes({ amount: -50, date: day(-2) });
        await desk.owes({ amount: 200, date: day(-2) });
        expect(await today(-3)).toEqual([['bill', 300, 300], ['payment', -300, 0], ['bill', 200, 200], ['credit', -50, 150], ['payment', -400, -250]]);
      });

      it('an Undo stands after its write-off', async () => {
        const bill = await desk.owes({ amount: 300, date: day(-1) });
        ok(await desk.undo(await writtenOff(bill)));
        expect(await today()).toEqual([['written_off', -10, 290], ['write_off_undone', 10, 300]]);
      });

      it('an opening item stands with the bills, by its number', async () => {
        await desk.paid({ amount: 20 });
        await desk.owes({ amount: -5 });
        const { id } = await office.draftSalesBill({ kind: 'opening', opening_amount: 100 }, 'accountsManager');
        ok(await office.press('erp_sales_bill', 'erp_post_sales_bill', id, 'accountsManager'));
        await desk.owes({ amount: 200 });
        expect(await today()).toEqual([['opening', 100, 100], ['bill', 200, 300], ['credit', -5, 295], ['payment', -20, 275]]);
      });

      it('an Undo of an earlier write-off stands after what was written off before it', async () => {
        const bill = await desk.owes({ amount: 300, date: day(-5) });
        const earlier = await writtenOff(bill, day(-2));
        await writtenOff(bill);
        ok(await desk.undo(earlier));
        expect(await today(-2)).toEqual([['written_off', -10, 290], ['written_off', -10, 280], ['write_off_undone', 10, 290]]);
      });

      it('the reversal of a payment stands last', async () => {
        await desk.owes({ amount: 300, date: day(-1) });
        const first = await desk.paid({ amount: 100 });
        ok(await desk.reversePayment(first.id));
        await desk.paid({ amount: 50 });
        expect(await today()).toEqual([['payment', -100, 200], ['payment', -50, 150], ['reversal', 100, 250]]);
      });

      it('the Undo that a reversal makes stands before it, whether the write-off is of the day or not', async () => {
        const earlier = await desk.owes({ amount: 300, date: day(-5) });
        await writtenOff(earlier, day(-2));
        await desk.reverseBill(earlier);
        expect(await today(-4)).toEqual([['written_off', -10, 290], ['write_off_undone', 10, 300], ['reversal', -300, 0]]);
      });

      it('and so when all is of one day', async () => {
        const bill = await desk.owes({ amount: 300, date: day(-5) });
        await writtenOff(bill);
        await desk.reverseBill(bill);
        expect(await today(-4)).toEqual([['written_off', -10, 290], ['write_off_undone', 10, 300], ['reversal', -300, 0]]);
      });

      it('a credit is reversed before its bill', async () => {
        const bill = await desk.owes({ amount: 300, date: day(-5) });
        const credit = await desk.owes({ amount: -50, date: day(-3) });
        ok(await desk.match([bill, credit]));
        await desk.reverseBill(credit);
        await desk.reverseBill(bill);
        expect(await today(-4)).toEqual([['credit', -50, 250], ['reversal', 50, 300], ['reversal', -300, 0]]);
      });

      it('several of a kind stand by their numbers, each reversal with what it undoes, and those of payments after those of bills', async () => {
        const [one, two] = [await desk.owes({ amount: 100, date: day(-5) }), await desk.owes({ amount: 200, date: day(-5) })];
        // The write-off of the second is undone by the reversal of the payment that brought it, and that of the first by hand.
        const paid = await desk.paid({ amount: 50, date: day(-4), lines: [{ for: two, amount: 50, written_off: 5, write_off_reason: 'bank_charge' }] });
        await writtenOff(two);
        const undone = await writtenOff(one);
        ok(await desk.reversePayment(paid.id));
        await writtenOff(one);
        ok(await desk.undo(undone));
        await desk.reverseBill(two);
        await desk.reverseBill(one);
        expect(await today()).toEqual([
          ['written_off', -10, 235], ['write_off_undone', 10, 245], ['written_off', -10, 235], ['written_off', -10, 225],
          ['write_off_undone', 10, 235], ['reversal', -200, 35], ['write_off_undone', 10, 45], ['reversal', -100, -55], ['write_off_undone', 5, -50], ['reversal', 50, 0],
        ]);
      });

      it('an Undo of another day than its write-off or its reversal stands with the write-offs', async () => {
        const reversed = await desk.owes({ amount: 40, date: day(-5) });
        const [first, second] = [await desk.owes({ amount: 100, date: day(-5) }), await desk.owes({ amount: 200, date: day(-5) })];
        const undone = await writtenOff(second, day(-2));
        await writtenOff(first);
        ok(await desk.undo(undone));
        await writtenOff(reversed, day(-3));
        ok(await office.press('erp_sales_bill', 'erp_reverse_sales_bill', reversed, 'accountsManager', { bill_date: day(-1) }));
        await desk.paid({ amount: 1 });
        expect(await today(-1)).toEqual([['reversal', -40, 280], ['payment', -1, 279], ['write_off_undone', 10, 289], ['written_off', -10, 279], ['write_off_undone', 10, 289]]);
      });
    });

    it('EX-03-82: what is open on a day follows the matches as they are now', async () => {
      const bill = await desk.owes({ amount: 100, date: day(-20) });
      const [one, two] = [await desk.paid({ amount: 100, date: day(-17) }), await desk.paid({ amount: 100, date: day(-16) })];
      ok(await desk.match([bill, one.id]));
      ok(await desk.undo((await desk.settledOn(bill))[0].id));
      ok(await desk.match([bill, two.id]));
      const open = async (to_date: string) => (await office.statement('NORTH', { from_date: day(-30), to_date })).openLines.map(({ document_number, open_amount }) => [document_number, Number(open_amount)]);
      expect(await open(day(-15))).toEqual([[two.number, -100]]);
      expect(await open(day())).toEqual([[one.number, -100]]);
    });

    it('a payment for two orders is one line, and a write-off that is undone is two', async () => {
      const orders = [await office.ordered({ lines: [{ item: 'DESK', quantity: 1, price: 100 }] }), await office.ordered({ lines: [{ item: 'DESK', quantity: 1, price: 200 }] })];
      await desk.paid({ amount: 300, lines: [{ order: orders[0].id, amount: 100 }, { order: orders[1].id, amount: 200 }] });
      const bill = await desk.owes({ amount: 10 });
      ok(await desk.writeOff([bill], 'bank_charge'));
      ok(await desk.undo((await desk.settledOn(bill))[0].id));
      const { moved, movedLines, open, openLines } = await office.statement('NORTH');
      expect(moved.map(([kind, changed]) => `${kind} ${changed}`).sort()).toEqual(['bill 10', 'payment -300', 'write_off_undone 10', 'written_off -10']);
      expect(open.map(([kind, amount]) => [kind, amount]).sort()).toEqual([['bill', 10], ['payment', -100], ['payment', -200]]);
      // Only the bill is one line for both parts. Each order has its own amount in what is open.
      const amounts = (lines: Record<string, any>[]) => lines.map(({ part, kind, amount }) => `${part}: ${kind} ${Number(amount)}`).sort();
      expect(amounts(movedLines)).toEqual(['both: bill 10', 'moved: payment -300', 'moved: write_off_undone 10', 'moved: written_off -10']);
      expect(amounts(openLines)).toEqual(['both: bill 10', 'open: payment -100', 'open: payment -200']);
    });

    it('what is open stands by its due date, also a bill from before the period and one of the period', async () => {
      await desk.owes({ amount: 100, date: day(-30), due: day(5) });
      await desk.owes({ amount: 200, date: day(-5), due: day(20) });
      await desk.owes({ amount: 300, date: day(-4), due: day(10) });
      const { moved, open, lines } = await office.statement('NORTH', { from_date: day(-10) });
      expect(moved).toEqual([['bill', 200, 300], ['bill', 300, 600]]);
      expect(open.map(([, amount]) => amount)).toEqual([100, 300, 200]);
      expect(lines.map(({ part, amount }) => [part, Number(amount)])).toEqual([['both', 200], ['both', 300], ['open', 100]]);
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

    it('EX-03-197: stays as it was when it was worked out, is there for whoever asked only, and goes after a month', async () => {
      await desk.owes({ amount: 500 });
      const { id, after, head, lines } = await office.statement('NORTH');
      expect([after, Math.abs(Date.parse(head.worked_out_at) - Date.now()) < 60_000]).toEqual([500, true]);
      await desk.paid({ amount: 200 });
      expect((await office.call('accounts', 'GET', `/data/erp_statement/${id}`)).data).toMatchObject({ record: { balance_after: 500, worked_out_at: head.worked_out_at } });
      expect(await office.call('accountsManager', 'GET', `/data/erp_statement/${id}`)).toMatchObject({ ok: false });
      const own = await office.pressStatement('NORTH', {}, 'sales', 'accountsManager');
      ok(own);
      expect(Number((await office.rows('erp_statement', { id: own.data.id }))[0].balance_after)).toBe(300);

      const written = (days: number) => ({ created_at: new Date(Date.now() - days * 86_400_000).toISOString() });
      const engine = office.stack.kernel.getService<any>('objectql');
      const as = (days: number) => Promise.all([['erp_statement', { id }], ['erp_statement_line', { id: { $in: lines.map((line) => line.id) } }]].map(([object, where]) =>
        engine.update(object, written(days), { where, multi: true, context: { isSystem: true, preserveAudit: true } })));
      const left = async () => [(await office.rows('erp_statement', { id })).length, (await office.rows('erp_statement_line', { statement: id })).length];
      for (const [days, there] of [[29, [1, lines.length]], [31, [0, 0]]] as const) {
        await as(days);
        await office.stack.kernel.getService<any>('lifecycle').sweep();
        expect(await left()).toEqual(there);
      }
    });

    it('EX-03-204: Purchasing makes none of a supplier', async () => {
      expect(await office.pressStatement('MILL', {}, 'purchase', 'purchasing')).toMatchObject({ ok: false, status: 403 });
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
