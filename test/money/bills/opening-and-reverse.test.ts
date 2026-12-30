import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { openBilling, type Billing } from './acts';
import { stepsOf } from './steps';

/** The part of `rules.test.ts` about what was owed before, the due date and Reverse: a file of its own, so that CI can run the two at the same time. */
describe('Opening bills, due dates and reversals of bills to customers, refused and allowed', () => {
  let office: Billing;
  beforeAll(async () => {
    office = await openBilling();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
  });

  const { sold, refused } = stepsOf(() => office);

  describe('Opening', () => {
    it('has an amount and no lines, and is posted by the accounts manager', async () => {
      const bill = await office.draftSalesBill({ kind: 'opening', opening_amount: 100, due_date: day(-20) });
      expect(await office.sums(bill)).toEqual([0, 0, 100]);
      expect(await office.postBill(bill)).toMatchObject({ status: 403, code: 'MONEY_FOR_MANAGER' });
      expect(await office.addBillLine(bill, { category: office.idOf('Freight'), quantity: 1, price: 1 })).toMatchObject({ ok: true });
      await refused(bill, 'no lines', 'accountsManager');
      const none = await office.draftSalesBill({ kind: 'opening', opening_amount: 0 });
      await refused(none, 'cannot be zero', 'accountsManager');
    });

    it('has the number of the old system', async () => {
      // The draft may wait for it, as one of a supplier does. Post asks for it.
      const { data } = await office.call('accountsManager', 'POST', '/data/erp_sales_bill', { customer: office.idOf('NORTH'), kind: 'opening', opening_amount: 100 });
      await refused(data, 'number', 'accountsManager');
      await office.editBill(data, { reference: 'INV-0931' }, 'accountsManager');
      expect(await office.postBill(data, 'accountsManager')).toMatchObject({ ok: true });
    });

    it('is due on its date when no other day is entered, and one that we owe has none', async () => {
      for (const [opening_amount, due] of [[100, day(-3)], [-100, null]] as const) {
        const bill = await office.posted(await office.draftSalesBill({ kind: 'opening', opening_amount, bill_date: day(-3) }), 'accountsManager');
        const [item] = await office.rows('erp_receivable', { source_record: bill.id });
        for (const { due_date } of [await office.head(bill), item]) expect(due_date ? String(due_date).slice(0, 10) : null).toBe(due);
      }
    });

    it('has no net amount, neither posted nor on its reversal', async () => {
      const bill = await office.posted(await office.draftSalesBill({ kind: 'opening', opening_amount: 100 }), 'accountsManager');
      expect(await office.sums(bill)).toEqual([0, 0, 100]);
      expect(await office.sums(await office.reversed(bill))).toEqual([0, 0, -100]);
    });

    it('has no more decimals than its currency', async () => {
      await office.exchange('JPY', 150, day(-9));
      await office.exchange('KWD', 0.3, day(-9));
      const enter = (opening_amount: number, currency: string) =>
        office.call('accountsManager', 'POST', '/data/erp_sales_bill', { customer: office.idOf('NORTH'), kind: 'opening', reference: 'INV-0931', currency, opening_amount });
      for (const amount of [10.504, 10.505, -10.504, 0.004])
        expect(await enter(amount, 'USD')).toMatchObject({ status: 400, message: `${amount} has more than the 2 decimals of USD.` });
      expect(await enter(100.4, 'JPY')).toMatchObject({ status: 400, message: '100.4 has decimals, and JPY has none.' });
      expect(await office.rows('erp_sales_bill')).toEqual([]);
      for (const [amount, currency] of [[0.29, 'USD'], [-1250.55, 'USD'], [100, 'JPY'], [1.005, 'KWD']] as const) expect(await enter(amount, currency)).toMatchObject({ ok: true });

      const [dollars] = await office.rows('erp_sales_bill', { currency: 'USD', opening_amount: 0.29 });
      expect(await office.editBill(dollars as { id: string }, { opening_amount: 0.291 })).toMatchObject({ status: 400, message: expect.stringContaining('decimals') });
      expect(await office.editBill(dollars as { id: string }, { currency: 'JPY' })).toMatchObject({ status: 400, message: expect.stringContaining('decimals') });
    });
  });

  describe('What is brought over from a spreadsheet', () => {
    const COLUMNS = 'Customer,Reference,Kind,Bill Date,Due Date,Currency,Opening Amount,Note';
    const load = async (csv: string) => {
      const answer = await office.call('accounts', 'POST', '/data/erp_sales_bill/import', { format: 'csv', csv, mappingName: 'erp_sales_bill_spreadsheet' });
      expect(answer).toMatchObject({ ok: true });
      const { created, updated, results } = answer.data;
      return { created, updated, refused: results.filter((row: any) => !row.ok).map((row: any) => [row.row, row.error]) };
    };

    it('is the template of the manual page, corrected and then posted from the list', async () => {
      const page = readFileSync(new URL('../../../src/docs/erp_money_billing.md', import.meta.url), 'utf8');
      const csv = page.match(/```csv\n([^`]*)```/)![1].replaceAll('P-1', 'NORTH');
      expect(await load(csv)).toEqual({ created: 3, updated: 0, refused: [] });
      expect(await load(csv.replace('1250.50', '1200'))).toMatchObject({ created: 0, refused: [] });
      const bills = await office.rows('erp_sales_bill');
      expect(bills.map(({ status, kind, reference, bill_date, due_date, total }) => [reference, status, kind, String(bill_date).slice(0, 10), due_date && String(due_date).slice(0, 10), Number(total)]).sort()).toEqual([
        ['CR-0088', 'draft', 'opening', '2026-12-01', null, -75], ['INV-0931', 'draft', 'opening', '2026-12-01', '2026-11-20', 640], ['INV-0947', 'draft', 'opening', '2026-12-01', '2026-12-15', 1200],
      ]);
      const answer = await office.pressTicked('erp_sales_bill', 'erp_post_sales_bill', bills.map(({ id }) => id), 'accountsManager');
      expect(answer.data).toMatchObject({ failed: [] });
      expect(await office.owes()).toBe(1765);
      // What is posted stays as it is.
      expect((await load(csv)).refused).toHaveLength(3);
      expect(await office.owes()).toBe(1765);
    });

    it('refuses a row without a reference, of another kind, or with too many decimals, and takes the others', async () => {
      const rows = [',Opening,2026-12-01,,USD,640,', 'INV-1,Bill,2026-12-01,,USD,640,', 'INV-2,Credit,2026-12-01,,USD,640,', 'INV-3,,2026-12-01,,USD,640,', 'INV-4,Opening,2026-12-01,,USD,640.505,', 'INV-5,Opening,2026-12-01,,USD,640,'];
      const { created, refused } = await load([COLUMNS, ...rows.map((row) => `NORTH,${row}`)].join('\n'));
      expect(created).toBe(1);
      const onlyOpenings = expect.stringContaining('Only opening bills are imported');
      expect(refused).toEqual([
        [1, expect.stringContaining('Reference')], [2, onlyOpenings], [3, onlyOpenings], [4, onlyOpenings], [5, expect.stringContaining('640.505 has more than the 2 decimals of USD.')],
      ]);
      expect((await office.rows('erp_sales_bill')).map(({ reference }) => reference)).toEqual(['INV-5']);
    });
  });

  describe('The due date', () => {
    const of = async (bill: { id: string }) => {
      const [item] = await office.rows('erp_receivable', { source_record: bill.id });
      return [(await office.head(bill)).due_date, item.due_date].map((date) => String(date).slice(0, 10));
    };
    const change = (bill: { id: string }, due_date: string, by: 'accounts' | 'sales' = 'accounts') => office.press('erp_sales_bill', 'erp_change_sales_bill_due_date', bill.id, by, { due_date });

    it('of a posted bill changes on the bill and on what is open, and nothing else does', async () => {
      const bill = await office.draftSalesBill({ lines: [{ price: 5 }], bill_date: day(-3) });
      expect(await change(bill, day(5))).toMatchObject({ status: 409, code: 'NOT_POSTED' });
      await office.posted(bill);
      const { due_date: _, updated_at: _at, updated_by: _by, ...before } = await office.head(bill);
      expect(await change(bill, day(5), 'sales')).toMatchObject({ status: 403 });
      expect(await change(bill, day(-4))).toMatchObject({ ok: false, code: 'DUE_BEFORE_BILL' });
      expect(await change(bill, day(5))).toMatchObject({ ok: true });
      expect(await of(bill)).toEqual([day(5), day(5)]);
      expect(await office.head(bill)).toMatchObject(before);
    });

    it('of an opening item may lie before its date', async () => {
      const bill = await office.posted(await office.draftSalesBill({ kind: 'opening', opening_amount: 100, due_date: day(-20) }), 'accountsManager');
      expect(await change(bill, day(-30))).toMatchObject({ ok: true });
      expect(await of(bill)).toEqual([day(-30), day(-30)]);
    });

    it('is not on what the customer does not owe, or not any more', async () => {
      const below = await office.posted(await office.draftSalesBill({ kind: 'opening', opening_amount: -100 }), 'accountsManager');
      expect(await change(below, day(5))).toMatchObject({ status: 409, code: 'NO_DUE_DATE' });
      const bill = await office.posted(await office.draftSalesBill({ lines: [{ price: 5 }] }));
      await office.reversed(bill);
      expect(await change(bill, day(5))).toMatchObject({ status: 409, code: 'ALREADY_REVERSED' });
    });
  });

  describe('Reverse', () => {
    it('is dated from the day of the bill to today', async () => {
      const bill = await office.posted(await office.draftSalesBill({ lines: [{ price: 5 }], bill_date: day(-3) }));
      expect(await office.reverseBill(bill, day(-4))).toMatchObject({ ok: false, code: 'REVERSED_TOO_EARLY' });
      expect(await office.reverseBill(bill, day(1))).toMatchObject({ ok: false, code: 'DATE_IN_FUTURE' });
      const reversal = await office.reversed(bill, day(-3));
      expect(await office.head(reversal)).toMatchObject({ status: 'reversal', reverses: bill.id, kind: 'bill' });
      expect((await office.rows('erp_receivable_entry')).map(({ entry_date }) => String(entry_date).slice(0, 10))).toEqual(Array(4).fill(day(-3)));
      expect(await office.owes()).toBe(0);
    });

    it('is once, not of a draft and not of a reversal, and by the accounts manager', async () => {
      const bill = await office.draftSalesBill({ lines: [{ price: 5 }] });
      expect(await office.reverseBill(bill)).toMatchObject({ status: 409, code: 'NOT_POSTED' });
      await office.posted(bill);
      expect(await office.reverseBill(bill, undefined, 'accounts')).toMatchObject({ status: 403 });
      const reversal = await office.reversed(bill);
      expect(await office.reverseBill(bill)).toMatchObject({ status: 409, code: 'ALREADY_REVERSED' });
      expect(await office.reverseBill(reversal)).toMatchObject({ status: 409, code: 'IS_A_REVERSAL' });
    });

    it('waits for an order that is being changed', async () => {
      const order = await sold();
      const bill = await office.billed(order);
      await office.did('sales', 'reopen', order);
      const answer = await office.reverseBill(bill);
      expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_REVERSED' });
      expect(answer.message).toContain(`${order.number} is being changed`);
      await office.did('sales', 'confirm', order);
      await office.reversed(bill);
      expect(await office.progress(order.lines[0])).toEqual({ billed: 0, to_bill: 5 });
    });

    describe('rule 59: has the opposite company amounts', () => {
      /** EUR 133.33 on two lines, posted at 0.80, whose company amounts are rounded each by itself. */
      const posted = async () => {
        await office.exchange('EUR', 0.7, day(-20));
        const { id: rate } = await office.exchange('EUR', 0.8, day(-10));
        const bill = await office.posted(await office.draftSalesBill({ currency: 'EUR', bill_date: day(-5), lines: [{ quantity: 1, price: 100 }, { quantity: 1, price: 33.33 }] }));
        expect(await inCompanyCurrency(bill)).toEqual([166.66, 125, 41.66]);
        return { bill, rate };
      };
      const inCompanyCurrency = async (bill: { id: string }) => [await office.head(bill), ...(await office.billLines(bill))].map(({ company_amount }) => Number(company_amount));

      it('when a rate was entered since for a day before the bill', async () => {
        const { bill } = await posted();
        await office.exchange('EUR', 0.9, day(-6));
        const reversal = await office.reversed(bill);
        expect(await inCompanyCurrency(reversal)).toEqual([-166.66, -125, -41.66]);
        // With the date of that rate, on the lines too: it is the day of the bill, not of the reversal.
        for (const row of [await office.head(reversal), ...(await office.billLines(reversal))]) expect([Number(row.exchange_rate), String(row.rate_date).slice(0, 10)]).toEqual([0.8, day(-5)]);
        expect((await office.billLines(reversal)).map(({ reversed_bill }) => reversed_bill)).toEqual([bill.id, bill.id]);
        expect(await inCompanyCurrency(bill)).toEqual([166.66, 125, 41.66]);
      });

      it('when the rate itself was changed', async () => {
        const { bill, rate } = await posted();
        expect(await office.call('accountsManager', 'PATCH', `/data/sys_exchange_rate/${rate}`, { rate: 0.9 })).toMatchObject({ ok: true });
        expect(await inCompanyCurrency(await office.reversed(bill))).toEqual([-166.66, -125, -41.66]);
        expect(await inCompanyCurrency(bill)).toEqual([166.66, 125, 41.66]);
      });

      it('when the lines make up for each other and no rate is left', async () => {
        const { id: rate } = await office.exchange('EUR', 0.8, day(-10));
        const bill = await office.posted(await office.draftSalesBill({ currency: 'EUR', bill_date: day(-5), lines: [{ quantity: 1, price: 33.33 }, { quantity: -1, price: 33.33 }] }));
        expect(await office.call('accountsManager', 'DELETE', `/data/sys_exchange_rate/${rate}`)).toMatchObject({ ok: true });
        expect(await inCompanyCurrency(await office.reversed(bill))).toEqual([0, -41.66, 41.66]);
      });
    });

    it('of what was settled outside gives the goods back to bill', async () => {
      const order = await sold(4);
      const draft = await office.posted((await office.made(office.settle(order.lines)))[0], 'accountsManager');
      await office.reversed(draft);
      expect(await office.progress(order.lines[0])).toEqual({ billed: 0, to_bill: 4 });
      expect(await office.sums(await office.billed(order))).toEqual([720, 0, 720]);
    });
  });
});
