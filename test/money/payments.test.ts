import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';
import app from './objectstack.config';
import { till, type Till } from './till';

/** Rules 62, 63 and 67 of docs/stages/03/design.md, and Propose. Bills are posted by the probes until their own card has landed. */
describe('Payments', () => {
  let office: AccountsOffice;
  let desk: Till;
  beforeAll(async () => {
    office = await openAccountsOffice(app);
    desk = till(office);
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(() => desk.addsUp());

  describe('settle what their lines name', () => {
    it('EX-03-23: one payment for three bills', async () => {
      const bills = [await desk.owes({ amount: 100 }), await desk.owes({ amount: 250 }), await desk.owes({ amount: 75.5 })];
      const { id, number } = await desk.paid({ amount: 425.5, lines: [{ for: bills[0], amount: 100 }, { for: bills[1], amount: 250 }, { for: bills[2], amount: 75.5 }] });
      for (const document of [...bills, id]) expect(await desk.open(document)).toBe(0);
      expect((await office.rows('erp_customer_payment', { id }))[0]).toMatchObject({ status: 'posted', posted_at: expect.anything() });
      // The entries of both say which payment settled them.
      const [bill] = await office.rows('erp_sales_bill', { id: bills[0] });
      expect(await desk.settledOn(bills[0])).toMatchObject([{ kind: 'matched', match_number: `${bill.bill_number}/${number}`, source_record: id, source_document_number: number }]);
    });

    it('EX-03-24: a part, then too much', async () => {
      const bill = await desk.owes({ amount: 100 });
      await desk.paid({ amount: 60, lines: [{ for: bill, amount: 60 }] });
      expect(await desk.open(bill)).toBe(40);
      const second = await desk.paid({ amount: 50, lines: [{ for: bill, amount: 40 }] });
      expect([await desk.open(bill), await desk.open(second.id)]).toEqual([0, -10]);
    });

    it('EX-03-25: a credit used while paying', async () => {
      const [first, second, credit] = [await desk.owes({ amount: 500 }), await desk.owes({ amount: 300 }), await desk.owes({ amount: -120 })];
      const { id } = await desk.paid({ amount: 680, lines: [{ for: first, amount: 500 }, { for: second, amount: 300 }, { for: credit, amount: 120 }] });
      for (const document of [first, second, credit, id]) expect(await desk.open(document)).toBe(0);
      const by = async (document: string) => (await desk.settledOn(document)).map(({ amount }) => Number(amount)).sort((a, b) => b - a);
      expect([await by(first), await by(second), await by(credit)]).toEqual([[-120, -380], [-300], [120]]);
      // Reversed, it also gives back what the credit paid (rule 68).
      expect(await desk.reversePayment(id)).toMatchObject({ ok: true });
      expect([await desk.open(first), await desk.open(second), await desk.open(credit), await desk.open(id)]).toEqual([500, 300, -120, 0]);
    });

    it('EX-03-26: more than is open, and more than was paid', async () => {
      const bill = await desk.owes({ amount: 100 });
      const more = await desk.draftPayment({ amount: 200, lines: [{ for: bill, amount: 101 }] });
      const [{ bill_number }] = await office.rows('erp_sales_bill', { id: bill });
      expect(await desk.postPayment(more.id)).toMatchObject({ code: 'PAYMENT_NOT_POSTED', status: 409, message: `Line 1: 101.00 is more than the 100.00 that is open on ${bill_number}.` });
      const less = await desk.draftPayment({ amount: 90, lines: [{ for: bill, amount: 100 }] });
      expect(await desk.postPayment(less.id)).toMatchObject({ message: 'The lines come to 100.00, and the payment to only 90.00. Lower them, or correct the amount.' });
      expect(await desk.open(bill)).toBe(100);
      expect((await office.rows('erp_customer_payment')).map(({ status }) => status)).toEqual(['draft', 'draft']);
    });

    it('EX-03-83: money paid back', async () => {
      const [credit, bill] = [await desk.owes({ amount: -150 }), await desk.owes({ amount: 100 })];
      const lines = [{ for: credit, amount: 150 }, { for: bill, amount: 100 }];
      const other = await desk.draftPayment({ amount: 10, lines });
      expect(await desk.postPayment(other.id)).toMatchObject({ message: 'The credits and earlier payments on it come to 150.00, and what they pay to only 100.00. Lower them.' });
      const { id } = await desk.paid({ kind: 'paid_back', amount: 50, lines });
      for (const document of [credit, bill, id]) expect(await desk.open(document)).toBe(0);
    });

    it('EX-03-102: paid from an account in another currency', async () => {
      const { id: usd } = await office.create('accountsManager', 'erp_money_account', { name: 'Euros', kind: 'bank', currency: 'EUR' });
      await office.exchange('EUR', 0.8, day(-10));
      const draft = await desk.draftPayment({ money_account: usd, amount: 1000 });
      expect(await desk.postPayment(draft.id)).toMatchObject({ message: 'Enter the amount in EUR, as the bank shows it.' });
      expect(await office.call('accounts', 'PATCH', `/data/erp_customer_payment/${draft.id}`, { account_amount: 1262.5 })).toMatchObject({ ok: true });
      expect(await desk.postPayment(draft.id)).toMatchObject({ ok: true });
      const [paid] = await office.rows('erp_customer_payment', { id: draft.id });
      expect([Number(paid.amount), paid.currency, Number(paid.account_amount), paid.account_currency]).toEqual([1000, 'USD', 1262.5, 'EUR']);
      expect(await desk.open(draft.id)).toBe(-1000);
    });

    it('a payment is refused for everything that is wrong with it at once', async () => {
      const [north, south, order] = [await desk.owes({ amount: 100 }), await desk.owes({ with: 'SOUTH', amount: 100 }), await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1 }] })];
      const { id, number } = await desk.draftPayment({
        amount: 500, lines: [{ amount: 5 }, { for: north, amount: 1 }, { for: north, amount: 2 }, { for: south, amount: 3 }, { order: order.id, amount: 4 }],
      });
      const numberOf = async (bill: string) => (await office.rows('erp_sales_bill', { id: bill }))[0].bill_number;
      const { message } = await desk.postPayment(id);
      expect(message!.split('\n')).toEqual([
        'Line 1: choose what is paid: an open item or an order.',
        `Line 3: ${await numberOf(north)} is on another line already.`,
        `Line 4: ${await numberOf(south)} is of South, and ${number} is for North.`,
        `Line 5: ${order.number} has not been confirmed, or is cancelled, so no money is taken for it.`,
        `${number} was not posted.`,
      ]);
    });

    it('its lines are for another customer when it is, so that they offer what is open for that one', async () => {
      const { id } = await desk.draftPayment({ amount: 100, lines: [{ for: await desk.owes({ amount: 100 }), amount: 100 }] });
      expect(await office.call('accounts', 'PATCH', `/data/erp_customer_payment/${id}`, { customer: office.idOf('SOUTH') })).toMatchObject({ ok: true });
      expect(await office.rows('erp_customer_payment_line', { customer_payment: id })).toMatchObject([{ customer: office.idOf('SOUTH') }]);
      expect(await desk.postPayment(id)).toMatchObject({ code: 'PAYMENT_NOT_POSTED', message: expect.stringContaining('is of North, and') });
    });

    it('is dated today at the latest, is above zero, and is posted once', async () => {
      const late = await desk.draftPayment({ amount: 5, date: day(1) });
      expect(await desk.postPayment(late.id)).toMatchObject({ code: 'DATE_IN_FUTURE' });
      const nothing = await desk.draftPayment({ amount: 0 });
      expect(await desk.postPayment(nothing.id)).toMatchObject({ code: 'PAYMENT_NOT_POSTED', message: 'The amount must be above zero.' });
      const { id, number } = await desk.paid({ amount: 5 });
      expect(await desk.postPayment(id)).toMatchObject({ code: 'ALREADY_POSTED', message: `${number} is already posted.` });
    });
  });

  describe('for an order', () => {
    const confirmed = async (order: Parameters<AccountsOffice['draftOrder']>[1]) => {
      const { id, number, lines } = await office.draftOrder('sales', order);
      expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales')).toMatchObject({ ok: true });
      return { id, number, lines };
    };
    /** A posted bill of lines of orders. The probe that posts it does not look at what was delivered. */
    const billed = async (lines: { order?: { lines: string[] }; price: number; quantity?: number; tax?: string | null }[], others = {}) => {
      const { id } = await office.draftSalesBill({ ...others, lines: lines.map(({ order, ...line }) => ({ ...line, ...(order ? { order_line: order.lines[0] } : {}) })) });
      expect(await office.press('erp_sales_bill', 'probe_post_bill', id, 'accounts')).toMatchObject({ ok: true });
      return id;
    };
    const desks = (price: number, quantity = 1) => ({ with: 'NORTH', lines: [{ item: 'DESK', quantity, price }] });

    it('EX-03-29 and EX-03-30: a deposit is used by the bills of its order in turn', async () => {
      const twenty = await office.rate(20);
      for (const [paid, firstOpen, depositLeft, secondOpen] of [[648, 216, 0, 1296], [1000, 0, -136, 1160]]) {
        const order = await confirmed(desks(180, 10));
        const { id } = await desk.paid({ amount: paid, lines: [{ order: order.id, amount: paid }] });
        expect(await office.rows('erp_receivable', { source_record: id })).toMatchObject([{ kind: 'deposit', order: order.id, source_line_number: 1 }]);
        const first = await billed([{ order, price: 180, quantity: 4, tax: twenty }]);
        expect([await desk.open(first), await desk.open(id)]).toEqual([firstOpen, depositLeft]);
        const second = await billed([{ order, price: 180, quantity: 6, tax: twenty }]);
        expect([await desk.open(second), await desk.open(id)]).toEqual([secondOpen, 0]);
      }
      expect(await desk.balance('NORTH')).toBe(1512 + 1160);
    });

    it('a bill that shall not use deposits leaves them', async () => {
      const order = await confirmed(desks(180));
      const { id } = await desk.paid({ amount: 100, lines: [{ order: order.id, amount: 100 }] });
      const bill = await billed([{ order, price: 180 }], { use_deposits: false });
      expect([await desk.open(bill), await desk.open(id)]).toEqual([180, -100]);
    });

    it('EX-03-31: a deposit given back', async () => {
      const order = await confirmed(desks(648));
      const { id } = await desk.paid({ amount: 648, lines: [{ order: order.id, amount: 648 }] });
      expect(await office.press('erp_sales_order', 'erp_cancel_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
      const again = await desk.draftPayment({ amount: 1, lines: [{ order: order.id, amount: 1 }] });
      expect(await desk.postPayment(again.id)).toMatchObject({ message: `Line 1: ${order.number} has not been confirmed, or is cancelled, so no money is taken for it.` });
      const inAdvance = await desk.draftPayment({ kind: 'paid_back', amount: 1, lines: [{ order: order.id, amount: 1 }] });
      expect(await desk.postPayment(inAdvance.id)).toMatchObject({ message: expect.stringContaining('money is paid in advance for an order, not given back for one') });
      const back = await desk.paid({ kind: 'paid_back', amount: 648, lines: [{ for: id, amount: 648 }] });
      expect([await desk.open(id), await desk.open(back.id)]).toEqual([0, 0]);
    });

    it('EX-03-94: one bill for two orders, and delivery without tax', async () => {
      const ten = await office.rate(10);
      const [a, b] = [await confirmed(desks(200)), await confirmed(desks(2000))];
      const { id } = await desk.paid({ amount: 1000, lines: [{ order: a.id, amount: 1000 }] });
      const bill = await billed([{ order: a, price: 200, tax: ten }, { order: b, price: 2000, tax: ten }, { price: 50, tax: null }]);
      expect([await desk.open(bill), await desk.open(id)]).toEqual([2250, -780]);
    });

    it('EX-03-106 and EX-03-149: a deposit and a deduction', async () => {
      for (const [ofA, leftOfA, leftOfB] of [[0, null, -230], [80, -10, -300]]) {
        const [a, b] = [await confirmed(desks(100)), await confirmed(desks(220))];
        const forB = await desk.paid({ amount: 300, lines: [{ order: b.id, amount: 300 }] });
        const forA = ofA ? await desk.paid({ amount: ofA, lines: [{ order: a.id, amount: ofA }] }) : null;
        const bill = await billed([{ order: a, price: 100 }, { order: b, price: 220 }, { price: 250, quantity: -1 }]);
        expect([await desk.open(bill), forA && (await desk.open(forA.id)), await desk.open(forB.id)]).toEqual([0, leftOfA, leftOfB]);
      }
    });

    it('EX-03-148: a payment and its deposit are matched', async () => {
      const order = await confirmed(desks(1000));
      const bill = await desk.owes({ amount: 500 });
      const { id } = await desk.paid({ amount: 1000, lines: [{ order: order.id, amount: 600 }] });
      expect(await desk.open(id)).toEqual([-400, -600]);
      const items = (await desk.itemsOf(id)).map((item) => item.id as string);
      expect(await desk.match([bill, ...items])).toMatchObject({ ok: true });
      expect([await desk.open(bill), await desk.open(id)]).toEqual([0, [0, -500]]);
      const twice = await desk.draftPayment({ amount: 1000, lines: [{ order: order.id, amount: 300 }, { order: order.id, amount: 300 }] });
      expect(await desk.postPayment(twice.id)).toMatchObject({ message: `Line 2: ${order.number} is on another line already.` });
      // Reversed, whatever became of its two items is undone, each on its own (rule 68).
      expect(await desk.reversePayment(id)).toMatchObject({ ok: true });
      expect([await desk.open(bill), await desk.open(id)]).toEqual([500, [0, 0]]);
      const [reversal] = await office.rows('erp_customer_payment', { reverses: id });
      expect(await desk.open(reversal.id)).toEqual([0, 0]);
    });
  });

  describe('Propose', () => {
    const linesOn = async (id: string) =>
      (await office.rows('erp_customer_payment_line', { customer_payment: id })).sort((a, b) => a.line_number - b.line_number).map(({ receivable, amount }) => [receivable, Number(amount)]);

    it('fills the lines by due date until the amount is used', async () => {
      const later = await desk.owes({ amount: 200, date: day(-20), due: day(5) });
      const [first, credit] = [await desk.owes({ amount: 100, date: day(-20), due: day(-10) }), await desk.owes({ amount: -30 })];
      const { id } = await desk.draftPayment({ amount: 150 });
      expect(await desk.propose(id)).toMatchObject({ ok: true });
      expect(await linesOn(id)).toEqual([[await desk.itemOf(first), 100], [await desk.itemOf(later), 50]]);
      expect(await desk.propose(id)).toMatchObject({ ok: true, data: expect.anything() });
      expect(await linesOn(id)).toHaveLength(2);
      expect(await desk.postPayment(id)).toMatchObject({ ok: true });
      expect([await desk.open(first), await desk.open(later), await desk.open(credit)]).toEqual([0, 150, -30]);
      // Money that goes back is for what is below zero.
      const back = await desk.draftPayment({ kind: 'paid_back', amount: 30 });
      expect(await desk.propose(back.id)).toMatchObject({ ok: true });
      expect(await linesOn(back.id)).toEqual([[await desk.itemOf(credit), 30]]);
    });

    it('goes on after the lines that are there, and leaves out what other drafts pay', async () => {
      const [first, second] = [await desk.owes({ amount: 100 }), await desk.owes({ amount: 60 })];
      const one = await desk.draftPayment({ amount: 130, lines: [{ for: second, amount: 10 }] });
      expect(await desk.propose(one.id)).toMatchObject({ ok: true });
      expect(await linesOn(one.id)).toEqual([[await desk.itemOf(second), 10], [await desk.itemOf(first), 100]]);
      const other = await desk.draftPayment({ amount: 100 });
      expect(await desk.propose(other.id)).toMatchObject({ ok: true });
      expect(await linesOn(other.id)).toEqual([[await desk.itemOf(second), 50]]);
      const third = await desk.draftPayment({ amount: 100 });
      expect(await desk.propose(third.id)).toMatchObject({ code: 'NOTHING_TO_PAY', message: `Already on these drafts: ${one.number}, ${other.number}.\nNothing of North is open in USD.` });
      const south = await desk.draftPayment({ with: 'SOUTH', amount: 100 });
      expect(await desk.propose(south.id)).toMatchObject({ code: 'NOTHING_TO_PAY', message: 'Nothing of South is open in USD.' });
    });
  });
});
