import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DownloadCsv, DownloadExcel, DownloadInvoices } from '../../../src/actions/accounting-export.action';
import { day, type Role } from '../../fixtures/stock-company';
import { openExporting, type ExportOffice } from './acts';

/** What the examples do not say of rules 90 to 92 of docs/stages/03/design.md. */
describe('Exports for the accounting software, refused and allowed', () => {
  let office: ExportOffice;
  beforeAll(async () => {
    office = await openExporting();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());

  const APRIL = (date: number) => `2026-04-${String(date).padStart(2, '0')}`;
  const billNumber = async (id: string) => (await office.rows('erp_sales_bill', { id }))[0].bill_number as string;
  const change = async (by: Role, object: string, id: string, values: Record<string, unknown>) => expect(await office.call(by, 'PATCH', `/data/${object}/${id}`, values)).toMatchObject({ ok: true });

  describe('Making and taking back', () => {
    it('Accounts makes an export, and only its manager takes one back', async () => {
      await office.received.owes({ amount: 10 });
      for (const by of ['sales', 'purchasing', 'clerk', 'employee', 'seesCosts'] as const) expect(await office.make(undefined, by), by).toMatchObject({ status: 403 });
      expect(await office.rows('erp_accounting_export')).toEqual([]);
      const { data } = await office.make(undefined, 'accountsManager');
      expect(await office.takeBack(data.id, 'accounts')).toMatchObject({ status: 403 });
      await office.takenBack(data.id);
    });

    it('is not made for a day to come, and may have nothing in it', async () => {
      expect(await office.make(day(2))).toMatchObject({ code: 'DATE_IN_FUTURE' });
      // What is settled outside goes into none (rule 90), so there is nothing in it, and the answer says so.
      const answer = await office.make();
      expect(answer).toMatchObject({ ok: true, data: { status: 'made', outcome: 'empty' } });
      expect([await office.documentsIn(answer.data.id), await office.filesOf(answer.data.id)]).toEqual([[], []]);
      await office.received.owes({ amount: 10 });
      expect((await office.make()).data).not.toHaveProperty('outcome');
    });

    it('only the newest is taken back, and only once', async () => {
      const [first, second] = [await office.exported(), await office.exported()];
      expect(await office.takeBack(first)).toMatchObject({ status: 409, code: 'EXPORT_NOT_NEWEST' });
      await office.takenBack(second);
      expect(await office.takeBack(second)).toMatchObject({ status: 409, code: 'EXPORT_NOT_MADE' });
      await office.takenBack(first);
    });

    it('nobody writes an export, or what is in it, by hand', async () => {
      const bill = await office.received.owes({ amount: 10 });
      const id = await office.exported();
      const [file] = await office.filesOf(id);
      const [row] = await office.rows('erp_export_row', { export_file: file.id });
      for (const [object, record] of [['erp_accounting_export', id], ['erp_export_file', file.id], ['erp_export_row', row.id]]) {
        expect((await office.call('accountsManager', 'PATCH', `/data/${object}/${record}`, { row_number: 5, through: day(-3) })).ok, object).toBe(false);
        expect((await office.call('accountsManager', 'DELETE', `/data/${object}/${record}`)).ok, object).toBe(false);
      }
      await office.call('accountsManager', 'PATCH', `/data/erp_sales_bill/${bill}`, { accounting_export: null });
      expect(await office.documentsIn(id)).toEqual([bill]);
    });
  });

  describe('What goes out', () => {
    it('a reversal of another month goes out beside its bill, with a minus, and so does what matches them', async () => {
      const bill = await office.received.owes({ amount: 100, date: '2026-03-31' });
      const { id: reversal } = await office.reversed({ id: bill }, APRIL(1));
      const id = await office.exported(APRIL(30));
      const numbers = [await billNumber(bill), await billNumber(reversal)];
      expect(await office.column(id, 'sales_bills', 'document', 'reverses', 'total')).toEqual([[numbers[0], null, 100], [numbers[1], numbers[0], -100]]);
      expect(await office.column(id, 'sales_bill_lines', 'quantity', 'amount')).toEqual([[1, 100], [-1, -100]]);
      expect(await office.column(id, 'matches', 'document', 'other_document', 'amount')).toEqual([[...numbers, 100]]);
      expect(await office.column(id, 'quickbooks_invoices', 'invoice_no')).toEqual([numbers[0]]);
    });

    it('what is entered later with an earlier date goes into the next one, and what is dated later waits', async () => {
      const april = await office.received.owes({ amount: 100, date: APRIL(10) });
      const may = await office.received.owes({ amount: 100, date: '2026-05-02' });
      expect(await office.documentsIn(await office.exported(APRIL(30)))).toEqual([april]);
      const late = await office.received.owes({ amount: 100, date: APRIL(3) });
      expect(await office.documentsIn(await office.exported(APRIL(30)))).toEqual([late]);
      expect(await office.documentsIn(await office.exported('2026-05-31'))).toEqual([may]);
    });

    it('a draft does not go out, and nor does what was settled outside', async () => {
      await office.draftSalesBill({ lines: [{ price: 10 }] });
      expect(await office.documentsIn(await office.exported())).toEqual([]);
    });

    it('a match goes out when both of its documents have, and its Undo after it', async () => {
      const bill = await office.received.owes({ amount: 100 });
      await office.exported();
      const { id: payment } = await office.received.paid({ amount: 60 });
      expect(await office.received.match([bill, payment])).toMatchObject({ ok: true });
      const second = await office.exported();
      expect(await office.column(second, 'matches', 'amount', 'undo')).toEqual([[60, false]]);
      const [match] = (await office.received.settledOn(bill)).filter(({ kind }) => kind === 'matched');
      expect(await office.received.undo(match.id)).toMatchObject({ ok: true });
      const third = await office.exported();
      expect(await office.column(third, 'matches', 'amount', 'undo')).toEqual([[-60, true]]);
      // The payment is not in this one, so its settling is told by the matches only.
      expect(await office.documentsIn(third)).toEqual([]);
      // Neither of the two goes out when both would in the same month.
      expect(await office.received.match([bill, payment])).toMatchObject({ ok: true });
      const again = (await office.received.settledOn(bill)).filter(({ kind, reverses }) => kind === 'matched' && !reverses).at(-1)!;
      expect(await office.received.undo(again.id)).toMatchObject({ ok: true });
      expect(await office.matchesIn(await office.exported())).toBe(0);
    });

    it('a match goes into the export of its day, however long before it was entered', async () => {
      const bill = await office.received.owes({ amount: 100, date: APRIL(10) });
      const { id: payment } = await office.received.paid({ amount: 60, date: '2026-05-02', lines: [{ for: bill, amount: 60 }] });
      for (const { id } of (await office.received.settledOn(bill))) await office.write('erp_receivable_entry', { id, posted_at: new Date(Date.now() - 86_400_000).toISOString() });
      for (const { id } of (await office.received.settledOn(payment))) await office.write('erp_receivable_entry', { id, posted_at: new Date(Date.now() - 86_400_000).toISOString() });
      expect(await office.matchesIn(await office.exported(APRIL(30)))).toBe(0);
      expect(await office.column(await office.exported('2026-05-31'), 'matches', 'amount')).toEqual([60]);
    });

    it.each([null, 'JPY', 'USD'])('a payment that is reversed on an account in another currency has a minus in both, also when the account has %s since', async (since) => {
      const { id: account } = await office.create('accountsManager', 'erp_money_account', { name: `Euros ${since}`, kind: 'bank', currency: 'EUR' });
      const { id: payment } = await office.received.paid({ amount: 1000, money_account: account, account_amount: 1262.5, date: '2026-03-31' });
      expect(await office.received.reversePayment(payment, { payment_date: APRIL(1) })).toMatchObject({ ok: true });
      if (since) await office.write('erp_money_account', { id: account, currency: since });
      expect(await office.column(await office.exported(APRIL(30)), 'customer_payments', 'currency', 'amount', 'account_currency', 'account_amount')).toEqual([['USD', 1000, 'EUR', 1262.5], ['USD', -1000, 'EUR', -1262.5]]);
    });

    it('a bill goes out when its reversal has a later day than the export', async () => {
      const bill = await office.received.owes({ amount: 100, date: APRIL(10) });
      const { id: reversal } = await office.reversed({ id: bill }, APRIL(20));
      expect(await office.documentsIn(await office.exported(APRIL(15)))).toEqual([bill]);
      expect(await office.documentsIn(await office.exported(APRIL(30)))).toEqual([reversal]);
    });

    it('the match of an opening item with its reversal goes into none', async () => {
      const opening = await office.posted(await office.draftSalesBill({ kind: 'opening', opening_amount: 100, bill_date: '2026-03-05', reference: 'OLD-7' }), 'accountsManager');
      await office.reversed(opening, APRIL(1));
      const id = await office.exported(APRIL(30));
      expect([await office.documentsIn(id), await office.matchesIn(id)]).toEqual([[], 0]);
    });

    it('a line says its discount in the rate of an invoice, which is due on its day when it has no other', async () => {
      const bill = await office.posted(await office.draftSalesBill({ bill_date: APRIL(10), lines: [{ quantity: 2, price: 50, discount: 10 }] }));
      await office.write('erp_sales_bill', { id: bill.id, due_date: null });
      const [row] = await office.sheet(await office.exported(), 'quickbooks_invoices');
      expect([row.item_quantity, row.item_rate, row.item_amount, String(row.due_date).slice(0, 10)].map((value, i) => (i < 3 ? Number(value) : value))).toEqual([2, 45, 90, APRIL(10)]);
    });

    it('the line of a credit names what it credits', async () => {
      const bill = await office.received.owes({ amount: 90 });
      await office.posted(await office.draftCredit({ id: bill } as Parameters<typeof office.draftCredit>[0], [{ price: 30 }]));
      expect(await office.column(await office.exported(), 'sales_bill_lines', 'kind', 'credited_document', 'credited_is')).toEqual([['bill', null, null], ['credit', await billNumber(bill), 'bill']]);
    });

    it('what is too long for a column of customers or suppliers is cut', async () => {
      const long = { phone: '1'.repeat(300), email: `${'a'.repeat(300)}@example.com`, billing_address: { street: `${'s'.repeat(3998)}😀${'s'.repeat(1000)}`, city: 'Portland' } };
      const engine = office.stack.kernel.getService<any>('objectql');
      const was = (await office.rows('erp_customer', { id: office.idOf('NORTH') }))[0];
      await engine.update('erp_customer', { id: was.id, ...long }, { context: { isSystem: true } });
      try {
        await office.received.owes({ amount: 10 });
        const [row] = await office.sheet(await office.exported(), 'customers');
        expect([row.phone, row.email, row.address].map((text) => [text.length, text.at(-1)])).toEqual([[255, '…'], [255, '…'], [3999, '…']]);
        expect(row.address.isWellFormed()).toBe(true);
        await office.empty();
        // What the review of the first version could not export.
        await engine.update('erp_customer', { id: was.id, phone: '1'.repeat(119), email: `${'a'.repeat(240)}@example.com`, billing_address: { street: 's'.repeat(1143) } }, { context: { isSystem: true } });
        await office.received.owes({ amount: 10 });
        const [fits] = await office.sheet(await office.exported(), 'customers');
        expect([fits.phone, fits.email, fits.address].map((text) => text.length)).toEqual([119, 252, 1143]);
      } finally {
        await engine.update('erp_customer', { id: was.id, phone: was.phone ?? null, email: was.email ?? null, billing_address: was.billing_address ?? null }, { context: { isSystem: true } });
      }
    });

    // Every organization counts its documents from 1, so the number of a match is there once in each.
    it('a match does not wait for one of another organization that has its number, and does not name it', async () => {
      const engine = office.stack.kernel.getService<any>('objectql');
      const system = { context: { isSystem: true } };
      const { id: payment } = await office.received.paid({ amount: 50 });
      const bill = await office.received.owes({ amount: 50 });
      expect(await office.received.match([bill, payment])).toMatchObject({ ok: true });
      const [{ match_number, posted_by }] = (await office.received.settledOn(bill)).filter(({ kind }) => kind === 'matched');
      const theirs: [string, string][] = [];
      for (const amount of [70, -70]) {
        const own = { organization_id: 'another', currency: 'USD', source_object: 'erp_sales_bill', source_record: `theirs-${amount}`, source_document_number: 'SB-000001' };
        const item = await engine.insert('erp_receivable', { ...own, customer: office.idOf('NORTH'), kind: amount > 0 ? 'bill' : 'payment', amount, open_amount: 0, item_date: day() }, system);
        // Before ours in the order of the ids, so that whoever looks for the other side finds it first.
        const entry = await engine.insert('erp_receivable_entry', { ...own, id: `0000-${amount}`, receivable: item.id, kind: 'matched', amount: -amount, entry_date: day(), posted_by, posted_at: new Date().toISOString(), match_number }, system);
        theirs.push(['erp_receivable_entry', entry.id], ['erp_receivable', item.id]);
      }
      try {
        const id = await office.exported();
        const number = (await office.rows('erp_customer_payment', { id: payment }))[0].payment_number;
        expect(await office.column(id, 'matches', 'document', 'other_document', 'amount')).toEqual([[await billNumber(bill), number, 50]]);
        expect(await office.column(id, 'customer_payments', 'settled')).toEqual([`${await billNumber(bill)} 50.00`]);
      } finally {
        for (const [object, id] of theirs.sort(([one], [other]) => (one < other ? 1 : -1))) await engine.delete(object, { where: { id }, ...system });
      }
    });

    it('a write-off says its reason, and its Undo has the opposite amount', async () => {
      const bill = await office.received.owes({ amount: 100 });
      expect(await office.received.writeOff([bill], 'will_not_be_paid', 'accountsManager')).toMatchObject({ ok: true });
      const first = await office.exported();
      expect(await office.sheet(first, 'matches')).toMatchObject([{ kind: 'write_off', reason: 'will_not_be_paid', document: await billNumber(bill), side: 'customer', party_code: 'NORTH' }]);
      expect(await office.column(first, 'matches', 'amount')).toEqual([100]);
      const [entry] = await office.received.settledOn(bill);
      expect(await office.received.undo(entry.id, 'accountsManager')).toMatchObject({ ok: true });
      expect(await office.column(await office.exported(), 'matches', 'kind', 'amount', 'undo')).toEqual([['write_off', -100, true]]);
    });
  });

  describe('The accounts of lines', () => {
    it('are those of the group, of the nearest one above, and for goods that are bought cost of goods', async () => {
      const { id: above } = await office.create('masterData', 'erp_item_group', { name: 'Everything' });
      const { id: group } = await office.create('masterData', 'erp_item_group', { name: 'Furniture', parent_group: above });
      await change('accountsManager', 'erp_item_group', above, { sales_account: '4000', purchase_account: '6200' });
      for (const item of ['DESK', 'ASSEMBLY']) await change('masterData', 'erp_item', office.idOf(item), { item_group: group });
      const [settings] = await office.stack.seed('erp_settings', [{ key: 'settings', cost_of_goods_account: '5000' }]);
      await office.sold(2, { price: 50 });
      const { lines: [desk, work] } = await office.from.bought({ lines: [{ item: 'DESK', quantity: 1, price: 40 }, { item: 'ASSEMBLY', quantity: 1, price: 30 }] });
      await office.from.came(desk, 1);
      await office.from.came(work, 1, { warehouse: null });
      const [order] = await office.rows('erp_purchase_order');
      await office.from.billed(order as { id: string });
      const id = await office.exported();
      expect(await office.column(id, 'sales_bill_lines', 'item', 'account')).toEqual([['DESK', 4000]]);
      expect(await office.column(id, 'purchase_bill_lines', 'item', 'account')).toEqual([['DESK', 5000], ['ASSEMBLY', 6200]]);
      await office.write('erp_settings', { id: settings.id as string, cost_of_goods_account: null });
    });

    it('what takes back something exported has the account of that, for sales and for payments too', async () => {
      const freight = (account: string) => change('accountsManager', 'erp_bill_category', office.idOf('Freight'), { account });
      const bank = (account: string) => change('accountsManager', 'erp_money_account', office.idOf('Bank'), { account });
      await freight('4000');
      await bank('1000');
      const bill = await office.received.owes({ amount: 100, date: '2026-01-10' });
      const { id: payment } = await office.received.paid({ amount: 70, date: '2026-01-10' });
      await office.exported('2026-01-31');
      await freight('4100');
      await bank('1100');
      await office.reversed({ id: bill }, '2026-02-03');
      expect(await office.received.reversePayment(payment, { payment_date: '2026-02-03' })).toMatchObject({ ok: true });
      await office.received.owes({ amount: 30, date: '2026-02-04' });
      await office.received.paid({ amount: 20, date: '2026-02-04' });
      const id = await office.exported('2026-02-28');
      expect(await office.column(id, 'sales_bill_lines', 'account', 'amount')).toEqual([[4000, -100], [4100, 30]]);
      expect(await office.column(id, 'customer_payments', 'account', 'amount')).toEqual([[1000, -70], [1100, 20]]);
    });

    it('tax that is a cost and was typed over on a credit is that of the credit', async () => {
      const cost = await office.rate(10, 'Typed over');
      await change('accountsManager', 'erp_tax_rate', office.idOf(cost), { counts_as_cost: true });
      const bill = await office.from.posted(await office.draftPurchaseBill({ lines: [{ price: 10, tax: cost }] }));
      const credit = await office.from.draftCredit(bill, [{ line: 1, price: 10 }]);
      expect(await office.from.typeTax(credit, 0.99)).toMatchObject({ ok: true });
      await office.from.posted(credit);
      const id = await office.exported();
      expect(await office.column(id, 'purchase_bill_lines', 'amount')).toEqual([11, 10.99]);
      expect(await office.column(id, 'purchase_bills', 'amount', 'total')).toEqual([[11, 11], [10.99, 10.99]]);
    });

    it('tax that is a cost is shared as it was posted, on a credit and on a reversal too', async () => {
      const [tax, cost] = [await office.rate(20), await office.rate(7.25)];
      await change('accountsManager', 'erp_tax_rate', office.idOf(cost), { counts_as_cost: true });
      const bill = await office.from.posted(await office.draftPurchaseBill({ lines: [{ price: 0.99, tax: cost }, { price: 0.99, tax: cost }, { price: 0.99, tax: cost }, { price: 10, tax }] }));
      const credit = await office.from.posted(await office.from.draftCredit(bill, [{ line: 1, price: 0.99 }]));
      const id = await office.exported();
      const [[net, plain, total], credited] = (await office.column(id, 'purchase_bills', 'amount', 'tax', 'total')) as number[][];
      // 2.97 with 7.25 percent is 3.19, to the cent.
      expect([net, plain, total]).toEqual([13.19, 2, 15.19]);
      const lines = (await office.column(id, 'purchase_bill_lines', 'amount')) as number[];
      expect(Math.round(lines.slice(0, 3).reduce((sum, amount) => sum + amount, 0) * 100)).toBe(319);
      expect(lines[3]).toBe(10);
      expect(lines[4]).toBe(lines[0]);
      expect(credited).toEqual([lines[0], 0, Number((await office.from.head(credit)).total)]);
      expect(await office.column(id, 'purchase_bill_taxes', 'tax_rate', 'tax')).toEqual([['20 percent', 2]]);

      await office.from.reversed(credit, day());
      await office.from.reversed(bill, day());
      // All of it is of one month now, so it goes out again only when the first export holds it.
      const second = await office.exported();
      expect(await office.column(second, 'purchase_bill_lines', 'amount')).toEqual([-lines[0], ...lines.slice(0, 4).map((amount) => -amount)]);
    });

    it('a reversal has, line by line, the accounts that its bill was exported with', async () => {
      const delivery = (await office.create('accountsManager', 'erp_bill_category', { name: 'Delivery' })).id as string;
      const accounts = (freight: string, other: string) => Promise.all([change('accountsManager', 'erp_bill_category', office.idOf('Freight'), { account: freight }), change('accountsManager', 'erp_bill_category', delivery, { account: other })]);
      await accounts('4000', '4200');
      const bill = await office.posted(await office.draftSalesBill({ bill_date: '2026-01-10', lines: [{ price: 100 }, { price: 40, category: delivery }] }), 'accountsManager');
      await office.exported('2026-01-31');
      await accounts('4100', '4300');
      await office.reversed(bill, '2026-02-03');
      expect(await office.column(await office.exported('2026-02-28'), 'sales_bill_lines', 'line_number', 'account', 'amount')).toEqual([[1, 4000, -100], [2, 4200, -40]]);
    });
  });

  describe('The files that are downloaded', () => {
    /** What a button downloads, as the browser asks for it. */
    const download = async (action: { target?: string }, file: Record<string, any>, by: Role = 'accounts', language = 'en') => {
      const path = action.target!.replace('${record.columns}', file.columns).replace('${record.id}', file.id);
      const response = await office.stack.raw(path, { headers: { authorization: `Bearer ${office.tokens[by]}`, 'accept-language': language } });
      return { status: response.status, type: response.headers.get('content-type'), body: Buffer.from(await response.arrayBuffer()) };
    };
    const fileOf = async (id: string, sheet: string) => (await office.filesOf(id)).find((file) => file.sheet === sheet)!;
    const text = ({ body }: { body: Buffer }) => body.toString('utf8').replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);

    it('are offered only of an export that is made', async () => {
      await office.received.owes({ amount: 100 });
      const id = await office.exported();
      const status = async () => [...new Set((await office.filesOf(id)).map((file) => file.export_status))];
      expect(await status()).toEqual(['made']);
      for (const action of [DownloadCsv, DownloadExcel, DownloadInvoices]) expect(JSON.stringify(action.visible)).toContain(`record.export_status == 'made'`);
      for (const one of ['making', 'taking_back', 'taken_back']) {
        await office.write('erp_accounting_export', { id, status: one });
        expect(await status()).toEqual([one]);
      }
    });

    it('have the columns of their spreadsheet, with headings in the language of the reader', async () => {
      const bill = await office.received.owes({ amount: 100 });
      const id = await office.exported();
      const english = text(await download(DownloadCsv, await fileOf(id, 'sales_bills')));
      expect(english[0]).toMatch(/^Document,Kind,Reverses,Reference,Date,Due Date,/);
      expect(english[1]).toMatch(new RegExp(`^${await billNumber(bill)},Bill,`));
      expect(english).toHaveLength(2);
      const chinese = text(await download(DownloadCsv, await fileOf(id, 'sales_bills'), 'accounts', 'zh-Hans'));
      expect(chinese[0]).not.toContain('Document');
      const excel = await download(DownloadExcel, await fileOf(id, 'sales_bills'));
      expect([excel.status, excel.type, excel.body.subarray(0, 2).toString()]).toEqual([200, expect.stringContaining('spreadsheetml'), 'PK']);
    });

    it('have the headings of the maker for QuickBooks Online, in every language', async () => {
      await office.received.owes({ amount: 100 });
      const id = await office.exported();
      const rows = text(await download(DownloadInvoices, await fileOf(id, 'quickbooks_invoices'), 'accounts', 'zh-Hans'));
      expect(rows[0]).toBe('*InvoiceNo,*Customer,*InvoiceDate,*DueDate,Terms,Memo,Item(Product/Service),ItemDescription,ItemQuantity,ItemRate,*ItemAmount,ItemTaxCode,Currency');
    });

    it('run no formula that somebody wrote into a name or a text', async () => {
      const lines = ['=1+1', '+1', '-1', '@SUM(A1)', '\t=1+1'].map((description) => ({ price: 1, description }));
      await office.posted(await office.draftSalesBill({ lines }));
      const id = await office.exported();
      const cells = text(await download(DownloadCsv, await fileOf(id, 'sales_bill_lines'))).slice(1).map((row) => row.split(','));
      // A number with its sign is a number, and runs nothing.
      const runs = (cell: string) => /^"?[=+@\t-]/.test(cell) && !/^"?[+-]\d+(\.\d+)?"?$/.test(cell);
      expect(cells.flat().filter(runs)).toEqual([]);
      const invoices = text(await download(DownloadInvoices, await fileOf(id, 'quickbooks_invoices'))).slice(1).map((row) => row.split(','));
      expect(invoices.flat().filter(runs)).toEqual([]);
      // They are still there, as text.
      for (const cell of ['=1+1', '@SUM(A1)']) expect(invoices.flat().some((one) => one.includes(cell)), cell).toBe(true);
    });

    it('are for Accounts', async () => {
      await office.received.owes({ amount: 100 });
      const id = await office.exported();
      for (const sheet of ['sales_bills', 'quickbooks_invoices'])
        for (const by of ['sales', 'purchasing', 'clerk', 'employee', 'seesCosts'] as const)
          expect((await download(sheet === 'sales_bills' ? DownloadCsv : DownloadInvoices, await fileOf(id, sheet), by)).status, `${by} ${sheet}`).toBe(403);
    });
  });
});
