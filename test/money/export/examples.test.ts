import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openExporting, type ExportOffice } from './acts';

/** The examples of docs/stages/03/examples.md for an export and its files: rules 90 to 92. */
describe('What goes to the accounting software', () => {
  let office: ExportOffice;
  beforeAll(async () => {
    office = await openExporting();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());

  const MARCH = (date: number) => `2026-03-${String(date).padStart(2, '0')}`;
  const numberOf = async (object: string, id: string, field = 'bill_number') => (await office.rows(object, { id }))[0][field] as string;
  const billNumber = (id: string) => numberOf('erp_sales_bill', id);

  /** Bill A is that of EX-03-14 with tax on the desks, B is to SOUTH, and 200.00 are paid for A. */
  const firstExport = async () => {
    const tax = await office.rate(20);
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 2, price: 180, tax }, { item: 'ASSEMBLY', quantity: 3.5, price: 40 }] });
    await office.delivered(order.lines[0], 2);
    await office.delivered(order.lines[1], 3.5, { warehouse: null });
    const a = (await office.billed(order)).id;
    const b = await office.received.owes({ with: 'SOUTH', amount: 100 });
    const { id: payment } = await office.received.paid({ amount: 200, lines: [{ for: a, amount: 200 }] });
    return { a, b, payment, first: await office.exported() };
  };

  it('EX-03-74 exported once', async () => {
    const { a, b, payment, first } = await firstExport();
    expect(await office.documentsIn(first)).toEqual([a, b, payment].sort());
    expect(await office.matchesIn(first)).toBe(1);

    const c = await office.received.owes({ amount: 70 });
    const d = await office.received.owes({ amount: 80 });
    await office.received.reverseBill(d);
    const reversal = await office.received.reverseBill(a);
    const second = await office.exported();
    expect(await office.documentsIn(second)).toEqual([c, reversal].sort());
    // The match of A with its reversal, and the Undo of its match with the payment. None of D.
    expect(await office.matchesIn(second)).toBe(2);
    const what = { bills: await office.sheet(second, 'sales_bills'), matches: await office.sheet(second, 'matches') };
    expect(what.bills.map(({ document }) => document)).toEqual([await billNumber(c), await billNumber(reversal)]);

    await office.takenBack(second);
    expect(await office.documentsIn(second)).toEqual([]);
    expect(await office.filesOf(second)).toEqual([]);
    const third = await office.exported();
    expect(await office.documentsIn(third)).toEqual([c, reversal].sort());
    expect({ bills: await office.sheet(third, 'sales_bills'), matches: await office.sheet(third, 'matches') }).toEqual(what);
  });

  it('EX-03-78 the standard spreadsheets', async () => {
    const { a, first } = await firstExport();
    expect(await office.column(first, 'sales_bills', 'total')).toEqual([572, 100]);
    expect(await office.column(first, 'sales_bill_lines', 'amount')).toEqual([360, 140, 100]);
    expect(await office.column(first, 'sales_bill_taxes', 'tax', 'amount')).toEqual([[72, 360]]);
    expect(await office.column(first, 'customer_payments', 'amount', 'settled')).toEqual([[200, `${await billNumber(a)} 200.00`]]);
    expect(await office.column(first, 'matches', 'amount')).toEqual([200]);
    expect(await office.column(first, 'customers', 'party_code')).toEqual(['NORTH', 'SOUTH']);
    expect((await office.filesOf(first)).map(({ sheet }) => sheet)).not.toContain('suppliers');
  });

  describe('EX-03-135 what hangs on a bill that is left out', () => {
    it('is left out too', async () => {
      const bill = await office.received.owes({ amount: 100, date: MARCH(5) });
      const { id: payment } = await office.received.paid({ amount: 100, date: MARCH(5), lines: [{ for: bill, amount: 100 }] });
      await office.reversed({ id: bill }, MARCH(6));
      const first = await office.exported(MARCH(10));
      expect(await office.documentsIn(first)).toEqual([payment]);
      expect(await office.column(first, 'customer_payments', 'amount', 'settled')).toEqual([[100, null]]);
      expect(await office.matchesIn(first)).toBe(0);
      const second = await office.exported(MARCH(20));
      expect([await office.documentsIn(second), await office.matchesIn(second)]).toEqual([[], 0]);
    });

    it('and an opening item is named by the number it had', async () => {
      const opening = (await office.posted(await office.draftSalesBill({ kind: 'opening', opening_amount: 100, bill_date: MARCH(5), reference: 'OLD-7' }), 'accountsManager')).id;
      const { id: payment } = await office.received.paid({ amount: 100, date: MARCH(5), lines: [{ for: opening, amount: 100 }] });
      const first = await office.exported(MARCH(10));
      expect(await office.documentsIn(first)).toEqual([payment]);
      expect(await office.sheet(first, 'matches')).toMatchObject([{ document: await billNumber(opening), document_is: 'opening', document_before: 'OLD-7', other_document: await numberOf('erp_customer_payment', payment, 'payment_number') }]);
      expect(await office.column(first, 'matches', 'amount')).toEqual([100]);
      expect(await office.column(first, 'customer_payments', 'settled', 'settled_opening')).toEqual([[null, `${await billNumber(opening)} (OLD-7) 100.00`]]);
    });
  });

  it('EX-03-137 lines that cancel out', async () => {
    const tax = await office.rate(20);
    const bill = await office.posted(await office.draftSalesBill({ lines: [{ price: 100, tax }, { quantity: -1, price: 100, tax }] }));
    expect(await office.sums(bill)).toEqual([0, 0, 0]);
    const id = await office.exported();
    expect(await office.column(id, 'sales_bills', 'total')).toEqual([0]);
    expect(await office.column(id, 'sales_bill_lines', 'amount')).toEqual([100, -100]);
    expect(await office.column(id, 'matches', 'amount')).toEqual([]);
    // It has a line below zero.
    expect(await office.column(id, 'quickbooks_by_hand', 'document')).toEqual([await billNumber(bill.id)]);
  });

  it('EX-03-147 one rate, bought and sold', async () => {
    const tax = await office.rate(7.25);
    expect(await office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${office.idOf(tax)}`, { counts_as_cost: true, accounting_code: 'CA' })).toMatchObject({ ok: true });
    expect(await office.call('accountsManager', 'PATCH', `/data/erp_bill_category/${office.idOf('Freight')}`, { account: '6100 Freight' })).toMatchObject({ ok: true });
    await office.from.posted(await office.draftPurchaseBill({ lines: [{ price: 100, tax }] }));
    await office.posted(await office.draftSalesBill({ lines: [{ price: 100, tax }] }));
    const id = await office.exported();
    expect(await office.column(id, 'purchase_bill_lines', 'account', 'amount', 'tax_code')).toEqual([['6100 Freight', 107.25, null]]);
    expect(await office.column(id, 'purchase_bills', 'amount', 'tax', 'total')).toEqual([[107.25, 0, 107.25]]);
    expect(await office.column(id, 'purchase_bill_taxes', 'tax')).toEqual([]);
    expect(await office.column(id, 'sales_bill_lines', 'account', 'amount', 'tax_code')).toEqual([['6100 Freight', 100, 'CA']]);
    expect(await office.column(id, 'sales_bill_taxes', 'tax', 'amount')).toEqual([[7.25, 100]]);
  });

  it('EX-03-202 a credit and a reversal in the spreadsheets', async () => {
    const [a, b] = [await office.received.owes({ amount: 100, date: '2026-01-10' }), await office.received.owes({ amount: 90, date: '2026-01-12' })];
    const first = await office.exported('2026-01-31');
    expect(await office.column(first, 'sales_bills', 'document', 'kind', 'total')).toEqual([[await billNumber(a), 'bill', 100], [await billNumber(b), 'bill', 90]]);
    const { id: reversal } = await office.reversed({ id: a }, '2026-02-03');
    const { id: credit } = await office.posted(await office.draftCredit({ id: b } as Parameters<typeof office.draftCredit>[0], [{ price: 30 }], { bill_date: '2026-02-04' }));
    const second = await office.exported('2026-02-28');
    expect(await office.column(second, 'sales_bills', 'document', 'kind', 'reverses', 'amount')).toEqual([[await billNumber(reversal), 'bill', await billNumber(a), -100], [await billNumber(credit), 'credit', null, 30]]);
  });

  it('EX-03-241 which way a write-off goes', async () => {
    const { received, paid, from } = office;
    const opening = async (opening_amount: number) => (await office.posted(await office.draftSalesBill({ kind: 'opening', opening_amount }), 'accountsManager')).id;
    const order = await from.bought({ lines: [{ item: 'DESK', quantity: 1, price: 49 }] });
    const written: [typeof received, string, number?][] = [
      [received, await received.owes({ amount: 5 })], [received, (await received.paid({ amount: 5 })).id], [received, await received.owes({ amount: -30 }), 5], [received, await opening(60)], [received, await opening(-40)],
      [paid, (await from.posted(await office.draftPurchaseBill({ lines: [{ price: 5 }] }))).id], [paid, (await paid.paid({ amount: 49, lines: [{ order: order.id, amount: 49 }] })).id],
    ];
    for (const [desk, document, amount] of written) expect(await desk.writeOff([document], 'bank_charge', 'accountsManager', amount)).toMatchObject({ ok: true });
    const first = await office.exported();
    const numbers = await Promise.all(written.map(async ([desk, document]) => (await desk.itemsOf(document))[0].source_document_number));
    const inOrder = async (id: string, sheet: string) => {
      const rows = (await office.sheet(id, sheet)).filter(({ kind }) => kind === 'write_off');
      return numbers.map((number) => Number(rows.find((row) => row.document === number)?.amount));
    };
    expect(await inOrder(first, 'matches')).toEqual([5, -5, -5, 60, -40, 5, -49]);
    expect(await inOrder(first, 'quickbooks_by_hand')).toEqual([5, -5, -5, 60, -40, 5, -49]);
    // The credit itself is above zero.
    expect(await office.column(first, 'sales_bills', 'kind', 'total')).toEqual([['bill', 5], ['credit', 30]]);
    for (const at of [0, 4]) {
      const [entry] = await received.settledOn(written[at][1]);
      expect(await received.undo(entry.id, 'accountsManager')).toMatchObject({ ok: true });
    }
    const second = await office.exported();
    expect(await inOrder(second, 'matches')).toEqual([-5, NaN, NaN, NaN, 40, NaN, NaN]);
    expect(await office.column(second, 'matches', 'undo')).toEqual([true, true]);
  });

  it("EX-03-246 the bill's own row", async () => {
    const tax = await office.rate(7.25);
    expect(await office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${office.idOf(tax)}`, { counts_as_cost: true })).toMatchObject({ ok: true });
    const bill = await office.from.posted(await office.draftPurchaseBill({ lines: [{ price: 100, tax }], bill_date: '2026-01-10' }));
    await office.posted(await office.draftSalesBill({ lines: [{ price: 100, tax }], bill_date: '2026-01-10' }));
    const first = await office.exported('2026-01-31');
    expect(await office.column(first, 'purchase_bills', 'amount', 'tax', 'total')).toEqual([[107.25, 0, 107.25]]);
    expect(await office.column(first, 'sales_bills', 'amount', 'tax', 'total')).toEqual([[100, 7.25, 107.25]]);
    await office.from.reversed(bill, '2026-02-03');
    expect(await office.column(await office.exported('2026-02-28'), 'purchase_bills', 'amount', 'tax', 'total')).toEqual([[-107.25, 0, -107.25]]);
  });

  it('EX-03-156 the list beside the file', async () => {
    const bills = [await office.received.owes({ amount: 100 }), await office.received.owes({ amount: 200 })];
    const below = await office.posted(await office.draftSalesBill({ lines: [{ price: 100 }, { quantity: -1, price: 10 }] }));
    const others = [below.id, await office.received.owes({ amount: -30 })];
    for (const amount of [10, 20]) others.push((await office.received.paid({ amount })).id);
    for (const values of [{}, {}, { kind: 'credit' }]) others.push((await office.from.posted(await office.draftPurchaseBill({ ...values, lines: [{ price: 40 }] }))).id);
    others.push((await office.paid.paid({ amount: 40 })).id);
    const id = await office.exported();
    expect(await office.column(id, 'quickbooks_invoices', 'invoice_no')).toEqual(await Promise.all(bills.map(billNumber)));
    const numbers = await Promise.all((await office.documentsIn(id)).filter((one) => others.includes(one)).map(async (one) => {
      for (const [object, field] of [['erp_sales_bill', 'bill_number'], ['erp_customer_payment', 'payment_number'], ['erp_purchase_bill', 'bill_number'], ['erp_supplier_payment', 'payment_number']]) {
        const [found] = await office.rows(object, { id: one });
        if (found) return found[field] as string;
      }
    }));
    expect(numbers).toHaveLength(8);
    expect(((await office.column(id, 'quickbooks_by_hand', 'document')) as string[]).sort()).toEqual(numbers.sort());
  });

  // The last ones, because it takes a while to remove so many bills again.
  describe('EX-03-75 files for QuickBooks Online', () => {
    const billsIn = async (id: string) => {
      const files = (await office.filesOf(id)).filter(({ sheet }) => sheet === 'quickbooks_invoices');
      return Promise.all(files.map(async (file) => {
        const rows = await office.rows('erp_export_invoice_row', { export_file: file.id });
        return [new Set(rows.map(({ invoice_no }) => invoice_no)).size, rows.length];
      }));
    };
    it('2 bills and a credit', async () => {
      await office.manyBills(2, 1);
      const credit = await office.received.owes({ amount: -10 });
      const id = await office.exported();
      expect(await billsIn(id)).toEqual([[2, 2]]);
      expect(await office.column(id, 'quickbooks_by_hand', 'document')).toEqual([await billNumber(credit)]);
    });
    it('205 bills of one line', async () => {
      await office.manyBills(205, 1);
      expect(await billsIn(await office.exported())).toEqual([[100, 100], [100, 100], [5, 5]]);
    });
    it('100 bills of 10 lines', async () => {
      await office.manyBills(100, 10);
      expect(await billsIn(await office.exported())).toEqual([[99, 990], [1, 10]]);
    });
    it('90 bills of 12 lines', async () => {
      await office.manyBills(90, 12);
      expect(await billsIn(await office.exported())).toEqual([[83, 996], [7, 84]]);
    });
  });
});
