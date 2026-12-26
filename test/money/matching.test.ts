import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';
import app from './objectstack.config';
import { till, type Till } from './till';

const MANAGERS_ONLY = { ok: false, status: 403, code: 'MONEY_FOR_MANAGER' };

/** Rules 64 to 66 and 68 of docs/stages/03/design.md. Suppliers' bills are posted by a probe until their own card has landed. */
describe('What is open', () => {
  let office: AccountsOffice;
  let desk: Till;
  beforeAll(async () => {
    office = await openAccountsOffice(app);
    desk = till(office);
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(() => desk.addsUp());

  describe('Write off', () => {
    it('EX-03-27: a discount for early payment, and what will not be paid', async () => {
      const [first, second] = [await desk.owes({ amount: 1000, date: day(-9) }), await desk.owes({ amount: 80 })];
      const { id } = await desk.paid({ amount: 980, date: day(-3), lines: [{ for: first, amount: 980, written_off: 20, write_off_reason: 'early_payment_discount' }] });
      expect([await desk.open(first), await desk.open(id)]).toEqual([0, 0]);
      // Dated as the match.
      expect(await desk.openOn(first, day(-4))).toBe(1000);
      expect(await desk.openOn(first, day(-3))).toBe(0);
      expect(await desk.writeOff([second], 'will_not_be_paid')).toMatchObject(MANAGERS_ONLY);
      expect(await desk.open(second)).toBe(80);
      expect(await desk.writeOff([second], 'will_not_be_paid', 'accountsManager')).toMatchObject({ ok: true });
      expect(await desk.open(second)).toBe(0);
      expect(await desk.settledOn(second)).toMatchObject([{ kind: 'written_off', reason: 'will_not_be_paid' }]);
    });

    it('is refused on a line above what is open, without a reason, on an order, and with a reason of the manager', async () => {
      const bill = await desk.owes({ amount: 100 });
      const post = async (line: Record<string, unknown>, by: 'accounts' | 'accountsManager' = 'accounts') => {
        const { id } = await desk.draftPayment({ amount: 100, lines: [{ for: bill, amount: 90, ...line }] });
        return desk.postPayment(id, by);
      };
      expect(await post({ written_off: 11, write_off_reason: 'bank_charge' })).toMatchObject({ message: expect.stringMatching(/^Line 1: 90\.00 and 11\.00 written off are more than the 100\.00 that is open on SB-/) });
      expect(await post({ written_off: 10, write_off_reason: 'small_difference' })).toMatchObject(MANAGERS_ONLY);
      expect(await post({ written_off: 10, write_off_reason: 'small_difference' }, 'accountsManager')).toMatchObject({ ok: true });
      expect(await desk.open(bill)).toBe(0);
    });

    it('EX-03-150: who undoes a write-off', async () => {
      const [first, second] = [await desk.owes({ amount: 500 }), await desk.owes({ amount: 300 })];
      expect(await desk.writeOff([first], 'will_not_be_paid', 'accountsManager')).toMatchObject({ ok: true });
      await desk.paid({ amount: 290, lines: [{ for: second, amount: 290, written_off: 10, write_off_reason: 'bank_charge' }] });
      const entryOf = async (document: string, kind: string) => (await desk.settledOn(document)).find((entry) => entry.kind === kind)!.id as string;
      expect(await desk.undo(await entryOf(first, 'written_off'))).toMatchObject({ ...MANAGERS_ONLY, message: 'Only the accounts manager undoes a write-off with the reason Small Difference or Will Not Be Paid.' });
      expect(await desk.open(first)).toBe(0);
      expect(await desk.undo(await entryOf(second, 'written_off'))).toMatchObject({ ok: true });
      expect(await desk.open(second)).toBe(10);
      expect(await desk.undo(await entryOf(second, 'matched'))).toMatchObject({ ok: true });
      expect(await desk.open(second)).toBe(300);
      expect(await desk.undo(await entryOf(first, 'written_off'), 'accountsManager')).toMatchObject({ ok: true });
      expect(await desk.open(first)).toBe(500);
    });

    it('of one ticked item the amount that is typed, above zero also for what is owed to the customer (rule 64)', async () => {
      const bill = await desk.owes({ amount: 100 });
      const { id, number } = await desk.paid({ amount: 40 });
      const [{ bill_number }] = await office.rows('erp_sales_bill', { id: bill });
      const off = (documents: string[], amount?: number) => desk.writeOff(documents, 'bank_charge', 'accounts', amount);
      expect(await off([bill], 12.5)).toMatchObject({ ok: true });
      expect(await off([id], 15)).toMatchObject({ ok: true });
      expect([await desk.open(bill), await desk.open(id)]).toEqual([87.5, -25]);

      const refused = (reason: string) => ({ code: 'NOT_WRITTEN_OFF', message: reason });
      expect(await off([bill], 87.51)).toMatchObject(refused(`87.51 is more than the 87.50 open on ${bill_number}.`));
      expect(await off([id], 26)).toMatchObject(refused(`26.00 is more than the 25.00 open on ${number}.`));
      for (const amount of [0, -5]) expect(await off([bill], amount)).toMatchObject(refused('The amount must be above zero.'));
      expect(await off([bill], 1.005)).toMatchObject({ code: 'AMOUNT_DECIMALS', message: '1.005 has more than the 2 decimals of USD.' });
      expect(await off([bill, id], 5)).toMatchObject({ code: 'NOT_WRITTEN_OFF', message: expect.stringContaining('leave the amount empty') });
      expect([await desk.open(bill), await desk.open(id)]).toEqual([87.5, -25]);

      expect(await off([bill], 87.5)).toMatchObject({ ok: true });
      expect(await office.pressTicked('erp_receivable', 'erp_write_off_receivables', [await desk.itemOf(id)], 'accounts', { reason: 'bank_charge', amount: '' })).toMatchObject({ ok: true });
      expect([await desk.open(bill), await desk.open(id)]).toEqual([0, 0]);
    });

    it('of the line of a payment is dated as the last match of that line', async () => {
      const later = await desk.owes({ amount: 100, date: day(-1) });
      const { id } = await desk.paid({ amount: 95, date: day(-3), lines: [{ for: later, amount: 95, written_off: 5, write_off_reason: 'bank_charge' }] });
      expect((await desk.settledOn(later)).map(({ kind, entry_date }) => [kind, String(entry_date).slice(0, 10)]).sort()).toEqual([['matched', day(-1)], ['written_off', day(-1)]]);
      expect([await desk.open(later), await desk.open(id)]).toEqual([0, 0]);
    });

    it('is refused where nothing is open', async () => {
      const [paid, open] = [await desk.owes({ amount: 5 }), await desk.owes({ amount: 6 })];
      await desk.paid({ amount: 5, lines: [{ for: paid, amount: 5 }] });
      const [{ bill_number }] = await office.rows('erp_sales_bill', { id: paid });
      expect(await desk.writeOff([paid, open], 'bank_charge')).toMatchObject({ code: 'NOT_WRITTEN_OFF', message: `Nothing is open on ${bill_number} any more.` });
      expect(await desk.open(open)).toBe(6);
    });
  });

  describe('Match', () => {
    it('EX-03-32: the oldest due date first', async () => {
      const [b, a] = [await desk.owes({ amount: 200, date: day(-20), due: day(5) }), await desk.owes({ amount: 100, date: day(-20), due: day(-10) })];
      const money = await desk.paid({ amount: 150 });
      expect(await desk.match([b, money.id, a])).toMatchObject({ ok: true });
      expect([await desk.open(a), await desk.open(b), await desk.open(money.id)]).toEqual([0, 150, 0]);
    });

    it('EX-03-33: one currency and one party', async () => {
      await office.exchange('EUR', 0.8, day(-10));
      const [bill, euros, south] = [await desk.owes({ amount: 100 }), await desk.paid({ amount: 100, currency: 'EUR', account_amount: 125 }), await desk.paid({ with: 'SOUTH', amount: 100 })];
      expect(await desk.match([bill, euros.id])).toMatchObject({ code: 'NOT_MATCHED', message: 'Tick what is open in one currency only.' });
      expect(await desk.match([bill, south.id])).toMatchObject({ code: 'NOT_MATCHED', message: 'Tick what is open for one customer or one supplier only.' });
      expect(await desk.match([bill])).toMatchObject({ code: 'NOT_MATCHED', message: expect.stringContaining('There is nothing to set against each other') });
      expect([await desk.open(bill), await desk.open(euros.id), await desk.open(south.id)]).toEqual([100, -100, -100]);
    });

    it('takes a deposit after everything else, also after what is newer (rule 65)', async () => {
      const order = await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 500 }] });
      expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
      const deposit = await desk.paid({ amount: 60, date: day(-9), lines: [{ order: order.id, amount: 60 }] });
      const credit = await desk.owes({ amount: -50, date: day(-2) });
      const bill = await desk.owes({ amount: 80 });
      expect(await desk.match([bill, deposit.id, credit])).toMatchObject({ ok: true });
      expect([await desk.open(bill), await desk.open(credit), await desk.open(deposit.id)]).toEqual([0, 0, -30]);
    });

    it('EX-03-34: counts from the later of the two dates', async () => {
      const bill = await desk.owes({ amount: 100, date: day(-20) });
      const money = await desk.paid({ amount: 100, date: day(-12) });
      expect(await desk.match([bill, money.id])).toMatchObject({ ok: true });
      expect([await desk.openOn(bill, day(-13)), await desk.openOn(bill, day(-12))]).toEqual([100, 0]);
      expect((await desk.settledOn(money.id)).map(({ entry_date }) => String(entry_date).slice(0, 10))).toEqual([day(-12)]);
    });

    it('EX-03-82: the wrong payment', async () => {
      const bill = await desk.owes({ amount: 100, date: day(-20) });
      const first = await desk.paid({ amount: 100, date: day(-17), lines: [{ for: bill, amount: 100 }] });
      const second = await desk.paid({ amount: 100, date: day(-16) });
      const [match] = await desk.settledOn(bill);
      expect(await desk.undo(match.id)).toMatchObject({ ok: true });
      expect(await desk.match([bill, second.id])).toMatchObject({ ok: true });
      const open = async (date: string) => [await desk.openOn(bill, date), await desk.openOn(first.id, date), await desk.openOn(second.id, date)];
      expect(await open(day(-15))).toEqual([0, 0, -100]);
      expect(await open(day())).toEqual([0, -100, 0]);
      expect(await desk.undo(match.id)).toMatchObject({ code: 'NOT_UNDONE', message: 'This has been undone already.' });
      const undoing = (await desk.settledOn(bill)).find(({ reverses }) => reverses === match.id)!;
      expect(await desk.undo(undoing.id)).toMatchObject({ code: 'NOT_UNDONE', message: 'This entry undoes another one. Match or write off again instead.' });

      const reversal = await desk.reverseBill(bill);
      const [{ bill_number }] = await office.rows('erp_sales_bill', { id: bill });
      const [last] = await desk.settledOn(reversal);
      expect(await desk.undo(last.id)).toMatchObject({ code: 'NOT_UNDONE', message: `${bill_number} and its reversal stay matched.` });
      expect([await desk.open(bill), await desk.open(reversal), await desk.open(second.id)]).toEqual([0, 0, -100]);
      expect(await desk.match([bill, second.id])).toMatchObject({ code: 'NOT_MATCHED', message: expect.stringContaining(`${bill_number} has been reversed`) });
      const paying = await desk.draftPayment({ amount: 5, lines: [{ for: bill, amount: 5 }] });
      expect(await desk.postPayment(paying.id)).toMatchObject({ message: `Line 1: ${bill_number} has been reversed, or reverses another document. Delete the line.` });
      const [posted] = (await office.rows('erp_receivable_entry', { source_record: paying.id === '' ? '' : second.id })).filter(({ kind }) => kind === 'posted');
      expect(await desk.undo(posted.id)).toMatchObject({ code: 'NOT_UNDONE', message: `This entry is neither a match nor a write-off, so there is nothing to undo. Reverse ${second.number} instead.` });
    });
  });

  describe('Reverse', () => {
    it('EX-03-35: a cheque comes back', async () => {
      const bill = await desk.owes({ amount: 300 });
      const { id, number } = await desk.paid({ amount: 100, method: 'cheque', date: day(-2), lines: [{ for: bill, amount: 100 }] });
      expect(await desk.open(bill)).toBe(200);
      expect(await desk.reversePayment(id, { payment_date: day(-3) })).toMatchObject({ code: 'REVERSED_TOO_EARLY', message: `${number} is dated ${day(-2)}. Its reversal cannot be dated earlier.` });
      expect(await desk.reversePayment(id, { payment_date: day(1) })).toMatchObject({ code: 'DATE_IN_FUTURE' });
      const answer = await desk.reversePayment(id);
      expect(answer).toMatchObject({ ok: true });
      const [reversal] = await office.rows('erp_customer_payment', { reverses: id });
      expect(reversal).toMatchObject({ status: 'reversal', kind: 'received', method: 'cheque', customer: office.idOf('NORTH') });
      expect([await desk.open(bill), await desk.open(id), await desk.open(reversal.id)]).toEqual([300, 0, 0]);
      expect(await desk.reversePayment(id)).toMatchObject({ code: 'ALREADY_REVERSED' });
      expect(await desk.reversePayment(reversal.id)).toMatchObject({ code: 'IS_A_REVERSAL', message: expect.stringContaining('Enter the bill or the payment again') });
      const draft = await desk.draftPayment({ amount: 1 });
      expect(await desk.reversePayment(draft.id)).toMatchObject({ code: 'NOT_POSTED' });
    });

    it('EX-03-21 and EX-03-81: a bill that was paid, with a write-off too', async () => {
      const bill = await desk.owes({ amount: 1000 });
      const { id } = await desk.paid({ amount: 980, lines: [{ for: bill, amount: 980, written_off: 20, write_off_reason: 'early_payment_discount' }] });
      const reversal = await desk.reverseBill(bill);
      expect([await desk.open(bill), await desk.open(reversal), await desk.open(id), await desk.balance('NORTH')]).toEqual([0, 0, -980, -980]);
      // What the payment settled is undone already, so only its own item is left to be set off.
      expect(await desk.reversePayment(id)).toMatchObject({ ok: true });
      expect(await desk.balance('NORTH')).toBe(0);
    });
  });

  // Every organization counts its documents from 1, so the number of a match is there once in each.
  it('Undo and Reverse leave the matches of another organization alone that have the same number', async () => {
    const engine = office.stack.kernel.getService<any>('objectql');
    const system = { context: { isSystem: true } };
    const theirs = { organization_id: 'another', customer: office.idOf('NORTH'), currency: 'USD' };
    const pair = async () => {
      const bill = await desk.owes({ amount: 50 });
      const { id } = await desk.paid({ amount: 50, lines: [{ for: bill, amount: 50 }] });
      const [{ match_number, id: entry, posted_by }] = await desk.settledOn(bill);
      const added: string[] = [];
      for (const amount of [50, -50]) {
        const item = await engine.insert('erp_receivable', { ...theirs, kind: amount > 0 ? 'bill' : 'payment', amount, open_amount: 0, item_date: day(), source_object: 'erp_sales_bill', source_record: `theirs-${amount}`, source_document_number: 'SB-000001' }, system);
        for (const [kind, sum] of [['posted', amount], ['matched', -amount]] as const)
          await engine.insert('erp_receivable_entry', { organization_id: 'another', receivable: item.id, kind, amount: sum, currency: 'USD', entry_date: day(), posted_by, posted_at: new Date().toISOString(), match_number: kind === 'matched' ? match_number : null, source_object: 'erp_sales_bill', source_record: `theirs-${amount}`, source_document_number: 'SB-000001' }, system);
        added.push(item.id);
      }
      return { bill, id, entry: entry as string, added };
    };
    const left = async (added: string[]) => (await office.rows('erp_receivable')).filter(({ id }) => added.includes(id)).map(({ open_amount }) => Number(open_amount));
    const [first, second] = [await pair(), await pair()];
    expect(await desk.undo(first.entry)).toMatchObject({ ok: true });
    expect([await desk.open(first.bill), await desk.open(first.id)]).toEqual([50, -50]);
    expect(await desk.reversePayment(second.id)).toMatchObject({ ok: true });
    expect([await desk.open(second.bill), await desk.open(second.id)]).toEqual([50, 0]);
    expect([await left(first.added), await left(second.added)]).toEqual([[0, 0], [0, 0]]);
    for (const { id } of await office.rows('erp_receivable_entry', { organization_id: 'another' })) await engine.delete('erp_receivable_entry', { where: { id }, ...system });
    for (const id of [...first.added, ...second.added]) await engine.delete('erp_receivable', { where: { id }, ...system });
  });

  describe('of suppliers', () => {
    let paying: Till;
    beforeAll(() => { paying = till(office, 'purchase'); });
    afterEach(() => paying.addsUp());

    it('EX-03-102: paid from an account in another currency', async () => {
      const [{ id: holz }] = await office.stack.seed('erp_supplier', [{ code: 'HOLZ', name: 'Holz', currency: 'EUR' }]);
      office.know('HOLZ', holz as string);
      await office.exchange('EUR', 0.8, day(-10));
      const { id: bill } = await office.draftPurchaseBill({ with: 'HOLZ', currency: 'EUR', lines: [{ price: 1000 }] });
      expect(await office.press('erp_purchase_bill', 'probe_post_purchase_bill', bill, 'accountsManager')).toMatchObject({ ok: true });
      expect(await paying.open(bill)).toBe(1000);
      const { id } = await paying.draftPayment({ with: 'HOLZ', currency: 'EUR', amount: 1000, account_amount: 1262.5, lines: [{ for: bill, amount: 1000 }] });
      expect(await paying.postPayment(id)).toMatchObject({ ok: true });
      expect([await paying.open(bill), await paying.open(id)]).toEqual([0, 0]);
      const [paid] = await office.rows('erp_supplier_payment', { id });
      expect([Number(paid.amount), paid.currency, Number(paid.account_amount), paid.account_currency]).toEqual([1000, 'EUR', 1262.5, 'USD']);
    });

    it('is settled the same way, with the other sign', async () => {
      const [order, first, second] = [await office.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 1, price: 500 }] }), await paying.paid({ amount: 100 }), await paying.paid({ amount: 40 })];
      expect(await office.press('erp_purchase_order', 'erp_confirm_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });
      expect([await paying.open(first.id), await paying.open(second.id), await paying.balance('MILL')]).toEqual([-100, -40, -140]);

      // They send money back: it is received for what was paid before.
      const back = await paying.draftPayment({ kind: 'received_back', amount: 110 });
      expect(await paying.propose(back.id)).toMatchObject({ ok: true });
      expect((await office.rows('erp_supplier_payment_line', { supplier_payment: back.id })).map(({ amount }) => Number(amount)).sort()).toEqual([10, 100]);
      expect(await paying.postPayment(back.id)).toMatchObject({ ok: true });
      expect([await paying.open(first.id), await paying.open(second.id), await paying.open(back.id)]).toEqual([0, -30, 0]);

      const [match] = await paying.settledOn(first.id);
      expect(await paying.undo(match.id)).toMatchObject({ ok: true });
      expect([await paying.open(first.id), await paying.open(back.id)]).toEqual([-100, 100]);
      expect(await paying.match([first.id, second.id, back.id])).toMatchObject({ ok: true });
      expect([await paying.open(first.id), await paying.open(second.id), await paying.open(back.id)]).toEqual([0, -30, 0]);
      expect(await paying.writeOff([second.id], 'bank_charge')).toMatchObject({ ok: true });
      expect(await paying.balance('MILL')).toBe(0);
      const again = await paying.draftPayment({ kind: 'received_back', amount: 1 });
      expect(await paying.propose(again.id)).toMatchObject({ code: 'NOTHING_TO_PAY', message: 'Nothing of Mill is open in USD.' });

      const deposit = await paying.paid({ amount: 200, lines: [{ order: order.id, amount: 200 }] });
      expect(await office.rows('erp_payable', { source_record: deposit.id })).toMatchObject([{ kind: 'deposit', order: order.id }]);
      for (const { id } of [first, back, deposit]) expect(await paying.reversePayment(id)).toMatchObject({ ok: true });
      // The write-off of 30.00 on the second stands, and its match with what came back is undone.
      expect([await paying.open(first.id), await paying.open(second.id), await paying.open(back.id), await paying.open(deposit.id), await paying.balance('MILL')]).toEqual([0, -10, 0, 0, -10]);
    });
  });
});
