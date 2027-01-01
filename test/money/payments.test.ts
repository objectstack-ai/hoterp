import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';
import { billing } from './bills/acts';
import app from './objectstack.config';
import { till, type Till } from './till';

/** Rules 62, 63 and 67 of docs/stages/03/design.md, and Propose. */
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

    // Added up by hand: 300 - 30 - 50 + 100 + 12 = 332, so 18 of the 350 are left.
    it('the receipt has what was used below zero, and its lines add up to what the payment settled (rule 68)', async () => {
      const [bill, credit] = [await desk.owes({ amount: 300 }), await desk.owes({ amount: -30 })];
      const [before, back] = [await desk.paid({ amount: 50 }), await desk.paid({ amount: 12, kind: 'paid_back' })];
      const order = await billing(office).ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      const { id } = await desk.paid({
        amount: 350, lines: [{ for: bill, amount: 300 }, { for: credit, amount: 30 }, { for: before.id, amount: 50 }, { order: order.id, amount: 100 }, { for: back.id, amount: 12 }],
      });
      const lines = (await office.rows('erp_customer_payment_line', { customer_payment: id })).sort((a, b) => a.line_number - b.line_number);
      expect(lines.map(({ paper_amount }) => Number(paper_amount))).toEqual([300, -30, -50, 100, 12]);
      expect(await desk.open(id)).toEqual([-18, -100]);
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

    it('money that comes to an account in another currency asks for the amount there (rule 63)', async () => {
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

    it.each([['received', 'sales'], ['paid_back', 'sales'], ['paid', 'purchase'], ['received_back', 'purchase']] as const)(
      'money %s has no other amount when its account got the currency of the payment after it was saved (rule 63)', async (kind, side) => {
        const [counter, payment] = [till(office, side), side === 'sales' ? 'erp_customer_payment' : 'erp_supplier_payment'];
        await office.exchange('EUR', 0.8, day(-10));
        const { id: account } = await office.create('accountsManager', 'erp_money_account', { name: `Changed, ${kind}`, kind: 'bank', currency: 'USD' });
        const { id } = await counter.draftPayment({ kind, money_account: account, currency: 'EUR', amount: 30, account_amount: 37 });
        const change = async (currency: string) => expect(await office.call('accountsManager', 'PATCH', `/data/erp_money_account/${account}`, { currency })).toMatchObject({ ok: true });
        // A third currency: what was entered is in another one.
        await change('JPY');
        expect(await counter.postPayment(id)).toMatchObject({ code: 'PAYMENT_NOT_POSTED', message: 'Enter the amount in JPY, as the bank shows it.' });
        const now = async () => {
          const [{ status, amount, currency, account_amount, account_currency }] = await office.rows(payment, { id });
          return [status, Number(amount), currency, account_amount == null ? null : Number(account_amount), account_currency];
        };
        expect(await now()).toEqual(['draft', 30, 'EUR', 37, 'USD']);
        await change('EUR');
        expect(await counter.postPayment(id)).toMatchObject({ ok: true });
        expect(await now()).toEqual(['posted', 30, 'EUR', null, null]);
        expect(Math.abs(await counter.open(id) as number)).toBe(30);
        await counter.addsUp();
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

    it('an order in another currency is refused on a line', async () => {
      await office.exchange('EUR', 0.8, day(-10));
      const order = await office.draftOrder('sales', { with: 'NORTH', currency: 'EUR', lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
      expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
      const { id, number } = await desk.draftPayment({ currency: 'USD', amount: 10, lines: [{ order: order.id, amount: 10 }] });
      expect(await desk.postPayment(id)).toMatchObject({ code: 'PAYMENT_NOT_POSTED', message: `Line 1: ${order.number} is in EUR, and ${number} is in USD.` });
    });

    it('its lines are for another customer when it is, so that they offer what is open for that one', async () => {
      const { id } = await desk.draftPayment({ amount: 100, lines: [{ for: await desk.owes({ amount: 100 }), amount: 100 }] });
      expect(await office.call('accounts', 'PATCH', `/data/erp_customer_payment/${id}`, { customer: office.idOf('SOUTH') })).toMatchObject({ ok: true });
      expect(await office.rows('erp_customer_payment_line', { customer_payment: id })).toMatchObject([{ customer: office.idOf('SOUTH') }]);
      expect(await desk.postPayment(id)).toMatchObject({ code: 'PAYMENT_NOT_POSTED', message: expect.stringContaining('is of North, and') });
    });

    it('an amount with more decimals than its currency is refused as it is saved', async () => {
      const save = (values: Record<string, unknown>) => office.call('accounts', 'POST', '/data/erp_customer_payment', { customer: office.idOf('NORTH'), money_account: office.idOf('Bank'), ...values });
      expect(await save({ amount: 10.005 })).toMatchObject({ status: 400, message: '10.005 has more than the 2 decimals of USD.' });
      expect(await save({ amount: 100.5, currency: 'JPY' })).toMatchObject({ status: 400, message: '100.5 has decimals, and JPY has none.' });
      const { id: yen } = await office.create('accountsManager', 'erp_money_account', { name: 'Yen', kind: 'bank', currency: 'JPY' });
      expect(await save({ amount: 10, money_account: yen, account_amount: 1500.5 })).toMatchObject({ status: 400, message: '1500.5 has decimals, and JPY has none.' });

      const bill = await desk.owes({ amount: 100 });
      const { id, lines } = await desk.draftPayment({ amount: 50, lines: [{ for: bill, amount: 20.5, written_off: 0.5, write_off_reason: 'early_payment_discount' }] });
      const edit = (values: Record<string, unknown>) => office.call('accounts', 'PATCH', `/data/erp_customer_payment_line/${lines[0]}`, values);
      expect(await edit({ amount: 20.505 })).toMatchObject({ status: 400, message: '20.505 has more than the 2 decimals of USD.' });
      expect(await edit({ written_off: 0.125 })).toMatchObject({ status: 400, message: '0.125 has more than the 2 decimals of USD.' });
      // So nobody can get around it by another currency for the whole payment.
      expect(await office.call('accounts', 'PATCH', `/data/erp_customer_payment/${id}`, { currency: 'JPY' })).toMatchObject({ ok: false, message: expect.stringContaining('cannot change') });
    });

    it('takes the currency of its customer once its deleted lines are gone from the recycle bin (rule 94)', async () => {
      const LINE = 'erp_customer_payment_line';
      await office.exchange('JPY', 150, day(-1));
      const bill = await desk.owes({ amount: 3000, currency: 'JPY' });
      const { id, lines } = await desk.draftPayment({ amount: 3000, currency: 'JPY', account_amount: 20, lines: [{ for: bill, amount: 3000 }] });
      const chosen = async () => {
        expect(await office.call('accounts', 'PATCH', `/data/erp_customer_payment/${id}`, { customer: office.idOf('NORTH'), currency: 'USD' })).toMatchObject({ ok: true });
        return (await office.rows('erp_customer_payment', { id }))[0].currency;
      };
      expect(await chosen()).toBe('JPY');
      expect(await office.call('accounts', 'DELETE', `/data/${LINE}/${lines[0]}`)).toMatchObject({ ok: true });
      expect(await chosen()).toBe('JPY');
      await office.stack.kernel.getService<any>('objectql').empty(LINE, { context: { isSystem: true } });
      expect(await chosen()).toBe('USD');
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
    let acts: ReturnType<typeof billing>;
    beforeAll(() => {
      acts = billing(office);
    });
    const desks = (price: number, quantity = 1, tax?: string) => acts.ordered({ lines: [{ item: 'DESK', quantity, price, ...(tax ? { tax } : {}) }] });
    /** Delivers so much of each order and bills it, with `charges` added to the draft. */
    const billed = async (goods: [order: { id: string; lines: string[] }, quantity?: number][], { charges = [], ...values }: { charges?: Record<string, unknown>[]; use_deposits?: boolean } = {}) => {
      for (const [order, quantity = 1] of goods) await acts.delivered(order.lines[0], quantity);
      const [draft] = await acts.made(acts.bill(goods.map(([order]) => order)));
      for (const charge of charges) expect(await acts.addBillLine(draft, { category: office.idOf('Freight'), ...charge })).toMatchObject({ ok: true });
      if (Object.keys(values).length) expect(await acts.editBill(draft, values)).toMatchObject({ ok: true });
      return (await acts.posted(draft)).id;
    };

    it('EX-03-29 and EX-03-30: a deposit is used by the bills of its order in turn', async () => {
      const twenty = await office.rate(20);
      for (const [paid, firstOpen, depositLeft, secondOpen] of [[648, 216, 0, 1296], [1000, 0, -136, 1160]]) {
        const order = await desks(180, 10, twenty);
        const { id } = await desk.paid({ amount: paid, lines: [{ order: order.id, amount: paid }] });
        expect(await office.rows('erp_receivable', { source_record: id })).toMatchObject([{ kind: 'deposit', order: order.id, source_line_number: 1 }]);
        const first = await billed([[order, 4]]);
        expect([await desk.open(first), await desk.open(id)]).toEqual([firstOpen, depositLeft]);
        const second = await billed([[order, 6]]);
        expect([await desk.open(second), await desk.open(id)]).toEqual([secondOpen, 0]);
      }
      expect(await desk.balance('NORTH')).toBe(1512 + 1160);
    });

    it('a bill that shall not use deposits leaves them', async () => {
      const order = await desks(180);
      const { id } = await desk.paid({ amount: 100, lines: [{ order: order.id, amount: 100 }] });
      const bill = await billed([[order]], { use_deposits: false });
      expect([await desk.open(bill), await desk.open(id)]).toEqual([180, -100]);
    });

    it('EX-03-31: a deposit given back', async () => {
      const order = await desks(648);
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
      const [a, b] = [await desks(200, 1, ten), await desks(2000, 1, ten)];
      const { id } = await desk.paid({ amount: 1000, lines: [{ order: a.id, amount: 1000 }] });
      const bill = await billed([[a], [b]], { charges: [{ quantity: 1, price: 50 }] });
      expect([await desk.open(bill), await desk.open(id)]).toEqual([2250, -780]);
    });

    it('EX-03-106 and EX-03-149: a deposit and a deduction', async () => {
      for (const [ofA, leftOfA, leftOfB] of [[0, null, -230], [80, -10, -300]]) {
        const [a, b] = [await desks(100), await desks(220)];
        const forB = await desk.paid({ amount: 300, lines: [{ order: b.id, amount: 300 }] });
        const forA = ofA ? await desk.paid({ amount: ofA, lines: [{ order: a.id, amount: ofA }] }) : null;
        const bill = await billed([[a], [b]], { charges: [{ quantity: -1, price: 250 }] });
        expect([await desk.open(bill), forA && (await desk.open(forA.id)), await desk.open(forB.id)]).toEqual([0, leftOfA, leftOfB]);
      }
    });

    it('EX-03-168: a payment for a deposit and a bill comes back', async () => {
      const order = await desks(1000);
      const bill = await desk.owes({ amount: 300 });
      const { id } = await desk.paid({
        amount: 500, date: day(-9), lines: [{ order: order.id, amount: 200 }, { for: bill, amount: 290, written_off: 10, write_off_reason: 'early_payment_discount' }],
      });
      // By kind: the deposit, and the rest.
      const itemsOf = async (document: string) => new Map((await desk.itemsOf(document)).map(({ id: item, kind, amount, open_amount }) => [Number(amount), { id: item as string, kind, open: Number(open_amount) }]));
      const own = await itemsOf(id);
      expect([await desk.open(bill), own.get(-200), own.get(-300)]).toMatchObject([0, { kind: 'deposit', open: -200 }, { kind: 'payment', open: -10 }]);

      expect(await desk.reversePayment(id)).toMatchObject({ ok: true });
      const [reversal] = await office.rows('erp_customer_payment', { reverses: id });
      expect(reversal).toMatchObject({ status: 'reversal', kind: 'received', customer: office.idOf('NORTH') });
      expect([Number(reversal.amount), String(reversal.payment_date).slice(0, 10)]).toEqual([500, day()]);
      expect(await office.rows('erp_customer_payment_line', { customer_payment: reversal.id })).toEqual([]);
      const back = await itemsOf(reversal.id);
      expect([[...back.keys()].sort(), await desk.open(bill), await desk.balance('NORTH')]).toEqual([[200, 300], 300, 300]);
      // Each of the two is matched with its own.
      const matches = async (item: string) => (await office.rows('erp_receivable_entry', { receivable: item })).filter(({ kind }) => kind === 'matched').map(({ match_number }) => match_number);
      const after = await itemsOf(id);
      for (const amount of [200, 300]) {
        expect([after.get(-amount)!.open, back.get(amount)!.open]).toEqual([0, 0]);
        const [match] = await matches(back.get(amount)!.id);
        expect(await matches(after.get(-amount)!.id)).toContain(match);
      }
    });

    it('EX-03-148: a payment and its deposit are matched', async () => {
      const order = await desks(1000);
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

    it('has more to give out when a line uses a credit', async () => {
      const [credit, bill] = [await desk.owes({ amount: -30 }), await desk.owes({ amount: 200 })];
      const { id } = await desk.draftPayment({ amount: 100, lines: [{ for: credit, amount: 30 }] });
      expect(await desk.propose(id)).toMatchObject({ ok: true });
      expect(await linesOn(id)).toEqual([[await desk.itemOf(credit), 30], [await desk.itemOf(bill), 130]]);
      expect(await desk.postPayment(id)).toMatchObject({ ok: true });
      expect([await desk.open(credit), await desk.open(bill), await desk.open(id)]).toEqual([0, 70, 0]);
    });

    it('says when more is open than the 500 lines that are posted at once', async () => {
      const [{ id: posted_by }] = await office.rows('sys_user');
      const items = await office.stack.seed('erp_receivable', Array.from({ length: 501 }, (_, i) => ({
        customer: office.idOf('NORTH'), kind: 'bill', currency: 'USD', amount: 1, open_amount: 1, item_date: day(), source_object: 'erp_sales_bill', source_record: `bill-${i}`, source_document_number: `B-${1000 + i}`,
      })));
      await office.stack.seed('erp_receivable_entry', items.map(({ id, source_object, source_record, source_document_number }) => ({
        receivable: id, kind: 'posted', amount: 1, currency: 'USD', entry_date: day(), posted_by, posted_at: new Date().toISOString(), source_object, source_record, source_document_number,
      })));
      const { id } = await desk.draftPayment({ amount: 501 });
      for (let press = 1; press <= 2; press++) {
        expect(await desk.propose(id)).toMatchObject({ ok: true, data: { outcome: 'full' } });
        expect(await linesOn(id)).toHaveLength(500);
      }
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
