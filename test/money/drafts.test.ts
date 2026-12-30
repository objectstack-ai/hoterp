import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';

/** What a draft says before anything is posted: rules 53 to 55 of docs/stages/03/design.md. */
describe('A draft bill', () => {
  let office: AccountsOffice;
  beforeAll(async () => {
    office = await openAccountsOffice();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  const billOn = async (id: string) => (await office.rows('erp_sales_bill', { id }))[0];
  const taxOn = async (id: string) =>
    (await office.rows('erp_sales_bill_tax', { sales_bill: id })).map(({ percentage, taxed_amount, tax }) => [percentage, taxed_amount, tax].map(Number)).sort(([a], [b]) => a - b);

  it('is entered by somebody who holds Accounts only, with its lines and tax', async () => {
    await office.rate(20);
    await office.write('erp_customer', { id: office.idOf('NORTH'), billing_address: { street: '1 North Street', city: 'Lyon' } });
    const { id } = await office.draftSalesBill({ lines: [{ price: 100, tax: '20 percent', description: 'Delivery' }] });
    expect(await billOn(id)).toMatchObject({
      bill_number: expect.stringMatching(/^SB-\d{6}$/), status: 'draft', kind: 'bill', currency: 'USD', due_date: day(), use_deposits: true, billing_address: expect.stringMatching(/^North\n1 North Street/),
    });
    expect(await office.amounts('erp_sales_bill', id)).toEqual({ net: 100, tax: 20, total: 120, company_amount: 120 });
    expect((await office.rows('erp_sales_bill_line', { sales_bill: id }))[0]).toMatchObject({ line_number: 1, name: expect.stringMatching(/^SB-\d{6} · 1$/) });
  });

  it('EX-03-07: tax is worked out for each rate, on the sum of its lines', async () => {
    await office.rate(7.25);
    await office.rate(20);
    const { id, lines } = await office.draftSalesBill({ lines: [...Array(3).fill({ price: 0.99, tax: '7.25 percent' }), { price: 10, tax: '20 percent' }] });
    expect(await taxOn(id)).toEqual([[7.25, 2.97, 0.22], [20, 10, 2]]);
    expect(await office.amounts('erp_sales_bill', id)).toMatchObject({ net: 12.97, tax: 2.22, total: 15.19 });
    // The rows follow the lines.
    expect(await office.call('accounts', 'DELETE', `/data/erp_sales_bill_line/${lines[3]}`)).toMatchObject({ ok: true });
    expect(await taxOn(id)).toEqual([[7.25, 2.97, 0.22]]);
    await office.call('accounts', 'PATCH', `/data/erp_sales_bill_line/${lines[0]}`, { tax_rate: null });
    expect(await taxOn(id)).toEqual([[7.25, 1.98, 0.14]]);
    expect(await office.amounts('erp_sales_bill', id)).toMatchObject({ net: 2.97, tax: 0.14, total: 3.11 });
  });

  it('is deleted with its lines and its tax by whoever may write it', async () => {
    await office.rate(20);
    for (const [object, { id }] of [
      ['erp_sales_bill', await office.draftSalesBill({ lines: [{ price: 100, tax: '20 percent' }, { price: 5, tax: '20 percent' }] })], ['erp_purchase_bill', await office.draftPurchaseBill({ lines: [{ price: 100, tax: '20 percent' }, { price: 5, tax: '20 percent' }] })],
    ] as const) {
      expect(await office.rows(`${object}_tax`)).toHaveLength(1);
      expect(await office.call('accounts', 'DELETE', `/data/${object}/${id}`), object).toMatchObject({ ok: true });
      for (const gone of [object, `${object}_line`, `${object}_tax`]) expect(await office.rows(gone), gone).toEqual([]);
    }
  });

  it('EX-03-08: the discount is taken off before the amount is rounded', async () => {
    await office.rate(20);
    const { id } = await office.draftSalesBill({ lines: [{ quantity: 3, price: 33.335, discount: 10, tax: '20 percent' }] });
    expect(await office.amounts('erp_sales_bill', id)).toMatchObject({ net: 90, tax: 18, total: 108 });
  });

  it('EX-03-09: yen have no decimals', async () => {
    await office.rate(10);
    await office.exchange('JPY', 150, day(-1));
    const { id } = await office.draftSalesBill({ with: 'SOUTH', currency: 'JPY', lines: [{ quantity: 3, price: 333.5, tax: '10 percent' }] });
    expect(await office.amounts('erp_sales_bill', id)).toEqual({ net: 1001, tax: 100, total: 1101, company_amount: 7.34 });
  });

  it('EX-03-10: the company amount is worked out with the rate of the bill date', async () => {
    await office.exchange('EUR', 0.8, day(-10));
    await office.exchange('EUR', 0.9, day());
    const of = async (bill_date: string) => {
      const { id, lines: [line] } = await office.draftSalesBill({ currency: 'EUR', bill_date, lines: [{ price: 100 }] });
      const [{ company_amount }] = await office.rows('erp_sales_bill_line', { id: line });
      expect(Number(company_amount)).toBe((await office.amounts('erp_sales_bill', id)).company_amount);
      return Number(company_amount);
    };
    expect([await of(day(-1)), await of(day())]).toEqual([125, 111.11]);
    const early = await office.call('accounts', 'POST', '/data/erp_sales_bill', { customer: office.idOf('NORTH'), currency: 'EUR', bill_date: day(-11) });
    expect(early.ok).toBe(false);
    expect(early.message).toBe(`There is no exchange rate for EUR on ${day(-11)}. Ask the accounts manager to enter one.`);
  });

  it('EX-03-11: the due date comes from the terms', async () => {
    const ids = [office.idOf(await office.terms('30 days', 30)), office.idOf(await office.terms('10 days after the month', 10, true))];
    const due = async (bill_date: string, payment_terms: string) => String((await billOn((await office.draftSalesBill({ bill_date, payment_terms })).id)).due_date).slice(0, 10);
    expect(await Promise.all(ids.flatMap((terms) => ['2026-01-31', '2026-01-15'].map((date) => due(date, terms))))).toEqual(['2026-03-02', '2026-02-14', '2026-02-10', '2026-02-10']);
  });

  it('takes the terms of the customer, and a due date that is entered stays until date or terms change', async () => {
    const thirty = office.idOf(await office.terms('30 days', 30));
    await office.write('erp_customer', { id: office.idOf('NORTH'), payment_terms: thirty });
    const { id } = await office.draftSalesBill({ bill_date: day(-5) });
    const save = async (values: Record<string, unknown>) => {
      const answer = await office.call('accounts', 'PATCH', `/data/erp_sales_bill/${id}`, values);
      return answer.ok ? String((await billOn(id)).due_date).slice(0, 10) : answer.message;
    };
    expect(await billOn(id)).toMatchObject({ payment_terms: thirty, due_date: day(25) });
    expect(await save({ due_date: day(3) })).toBe(day(3));
    expect(await save({ note: 'Second reminder' })).toBe(day(3));
    expect(await save({ bill_date: day(-6) })).toBe(day(24));
    expect(await save({ payment_terms: null })).toBe(day(-6));
    expect(await save({ due_date: day(-7) })).toBe(`The due date ${day(-7)} is before the bill date ${day(-6)}.`);
  });

  it('changes its amounts with its date and its lines, and moves no line to another bill', async () => {
    await office.exchange('EUR', 0.8, day(-10));
    await office.exchange('EUR', 0.9, day());
    const [bill, other] = [await office.draftSalesBill({ currency: 'EUR', lines: [{ price: 60 }, { price: 40 }] }), await office.draftSalesBill({})];
    expect(await office.call('accounts', 'PATCH', `/data/erp_sales_bill/${bill.id}`, { bill_date: day(-1) })).toMatchObject({ ok: true });
    expect(await office.amounts('erp_sales_bill', bill.id)).toMatchObject({ total: 100, company_amount: 125 });
    expect((await office.rows('erp_sales_bill_line', { sales_bill: bill.id })).map(({ company_amount }) => Number(company_amount)).sort()).toEqual([50, 75]);
    expect(await office.call('accounts', 'PATCH', `/data/erp_sales_bill_line/${bill.lines[0]}`, { sales_bill: other.id })).toMatchObject({ ok: false, status: 409 });
  });

  it('keeps its company amounts once it is posted, also when a rate is corrected and they are worked out again', async () => {
    await office.exchange('EUR', 0.8, day(-10));
    const euros = { currency: 'EUR', bill_date: day(-5), lines: [{ price: 100 }] };
    const [draft, posted] = [await office.draftSalesBill(euros), await office.draftSalesBill(euros)];
    await office.write('erp_sales_bill', { id: posted.id, status: 'posted' });
    await office.exchange('EUR', 0.5, day(-6));
    // As `os migrate recompute-home-amounts` writes it. test/trials/money/other.test.ts runs the command itself.
    for (const { id, lines } of [draft, posted]) {
      await office.write('erp_sales_bill', { id, company_amount: 1 });
      await office.write('erp_sales_bill_line', { id: lines[0], company_amount: 1 });
    }
    const said = async (id: string) => [(await office.amounts('erp_sales_bill', id)).company_amount, Number((await office.rows('erp_sales_bill_line', { sales_bill: id }))[0].company_amount)];
    expect(await said(posted.id)).toEqual([125, 125]);
    expect(await said(draft.id)).toEqual([200, 200]);
  });

  it('takes no bill to reverse from a person, so no rate of another bill', async () => {
    await office.exchange('EUR', 0.8, day(-10));
    const { id: other } = await office.draftSalesBill({ currency: 'EUR', bill_date: day(-5), lines: [{ price: 100 }] });
    await office.exchange('EUR', 0.5, day(-3));
    // EUR 100.00 at 0.50 of its own day are 200.00, and at the 0.80 of the other bill they would be 125.00.
    const draft = await office.draftSalesBill({ currency: 'EUR', bill_date: day(-1), reverses: other, lines: [{ price: 100, reversed_bill: other }] });
    for (const by of ['accounts', 'accountsManager'] as const) {
      expect(await office.call(by, 'PATCH', `/data/erp_sales_bill/${draft.id}`, { reverses: other })).toMatchObject({ ok: true });
      expect(await office.call(by, 'PATCH', `/data/erp_sales_bill_line/${draft.lines[0]}`, { reversed_bill: other })).toMatchObject({ ok: true });
      const [line] = await office.rows('erp_sales_bill_line', { id: draft.lines[0] });
      const bill = await billOn(draft.id);
      expect([bill.reverses ?? null, line.reversed_bill ?? null, Number(bill.company_amount), Number(line.company_amount)]).toEqual([null, null, 200, 200]);
    }
  });

  it('is converted for its reversal at the rate of the original, not at that of the day', async () => {
    await office.exchange('EUR', 0.8, day(-10));
    await office.exchange('EUR', 0.4, day(-2));
    const { id } = await office.draftSalesBill({ currency: 'EUR', bill_date: day(-5), lines: [{ price: 100 }] });
    const [{ rate_date }] = await office.rows('erp_sales_bill', { id });
    // As Reverse will write it.
    const [reversal] = await office.stack.seed('erp_sales_bill', [{
      status: 'reversal', kind: 'bill', customer: office.idOf('NORTH'), currency: 'EUR', bill_date: day(), rate_date, net: -100, tax: 0, total: -100, reverses: id,
    }]);
    expect(await office.amounts('erp_sales_bill', String(reversal.id))).toMatchObject({ total: -100, company_amount: -125 });
  });

  it('may have a charge below zero, but no goods', async () => {
    const { id } = await office.draftSalesBill({ lines: [{ price: 100 }, { price: 30, quantity: -1, description: 'Deduction' }] });
    expect(await office.amounts('erp_sales_bill', id)).toMatchObject({ net: 70, total: 70 });
    const order = await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1 }] });
    expect(await office.call('accounts', 'POST', '/data/erp_sales_bill_line', { sales_bill: id, order_line: order.lines[0], quantity: -1, price: 10 })).toMatchObject({ ok: false, status: 400 });
  });

  it('of the kind opening has an amount and no lines', async () => {
    const { id } = await office.draftSalesBill({ kind: 'opening', opening_amount: 250, due_date: day(-40) }, 'accountsManager');
    expect(await office.amounts('erp_sales_bill', id)).toMatchObject({ total: 250, company_amount: 250 });
    expect(String((await billOn(id)).due_date).slice(0, 10)).toBe(day(-40));
    const credit = await office.draftSalesBill({ kind: 'opening', opening_amount: -80 }, 'accountsManager');
    expect(await billOn(credit.id)).toMatchObject({ due_date: null });
  });

  it.each([0, -80])('of the kind opening with the amount %i has no due date, whatever is entered (rule 60)', async (opening_amount) => {
    const { id } = await office.draftSalesBill({ kind: 'opening', opening_amount, bill_date: day(-3), due_date: day(-12) }, 'accountsManager');
    expect(await billOn(id)).toMatchObject({ due_date: null });
    // Nor does it keep the one that it had while the customer owed something.
    const owed = await office.draftSalesBill({ kind: 'opening', opening_amount: 700, bill_date: day(-3), due_date: day(-12) }, 'accountsManager');
    expect(String((await billOn(owed.id)).due_date).slice(0, 10)).toBe(day(-12));
    expect(await office.call('accountsManager', 'PATCH', `/data/erp_sales_bill/${owed.id}`, { opening_amount })).toMatchObject({ ok: true });
    expect(await billOn(owed.id)).toMatchObject({ due_date: null });
  });

  it('has the billing address of its customer: one that was typed stays until another customer comes, and one that is typed with that customer is kept', async () => {
    for (const [code, street] of [['NORTH', '1 North Street'], ['SOUTH', '2 South Street']]) await office.write('erp_customer', { id: office.idOf(code), billing_address: { street, city: 'Lyon' } });
    const { id } = await office.draftSalesBill({ billing_address: 'North, Accounts, Box 7' });
    const save = async (values: Record<string, unknown>) => {
      expect(await office.call('accounts', 'PATCH', `/data/erp_sales_bill/${id}`, values)).toMatchObject({ ok: true });
      return (await billOn(id)).billing_address;
    };
    const [north, south] = [office.idOf('NORTH'), office.idOf('SOUTH')];
    expect(await save({ note: 'Second reminder' })).toBe('North, Accounts, Box 7');
    // A form sends every field, so the text comes along unchanged.
    expect(await save({ customer: south, billing_address: 'North, Accounts, Box 7' })).toBe('South\n2 South Street\nLyon');
    expect(await save({ customer: north, billing_address: 'North, Box 9' })).toBe('North, Box 9');
    expect(await save({ customer: south })).toBe('South\n2 South Street\nLyon');
  });

  it('EX-03-07 when its lines come in one request: none of them can be read yet when the totals are worked out', async () => {
    const [quarter, twenty] = [office.idOf(await office.rate(7.25)), office.idOf(await office.rate(20))];
    const { id } = await office.draftSalesBill({});
    const line = (price: number, tax_rate: string) => ({ sales_bill: id, category: office.idOf('Freight'), quantity: 1, price, tax_rate });
    const load = async () => {
      const rows = [...Array(3).fill(line(0.99, quarter)), line(10, twenty)];
      expect((await office.call('accounts', 'POST', '/data/erp_sales_bill_line/import', { format: 'json', writeMode: 'insert', rows })).data).toMatchObject({ created: 4 });
    };
    await load();
    expect(await taxOn(id)).toEqual([[7.25, 2.97, 0.22], [20, 10, 2]]);
    expect(await office.amounts('erp_sales_bill', id)).toMatchObject({ net: 12.97, tax: 2.22, total: 15.19 });
    // The same again, for a bill that has lines: 7.25 percent of 5.94 is 0.43065.
    await load();
    expect(await taxOn(id)).toEqual([[7.25, 5.94, 0.43], [20, 20, 4]]);
    expect(await office.amounts('erp_sales_bill', id)).toMatchObject({ net: 25.94, tax: 4.43, total: 30.37 });
  });

  it("a supplier's bill keeps an amount and a tax that are typed over, until what they are worked out from changes", async () => {
    await office.rate(20);
    const { id, lines: [line] } = await office.draftPurchaseBill({ supplier_bill_number: 'R-1', lines: [{ quantity: 3, price: 33.33, tax: '20 percent' }] });
    const save = (object: string, record: string, values: Record<string, unknown>) => office.call('accounts', 'PATCH', `/data/${object}/${record}`, values);
    expect(await office.amounts('erp_purchase_bill', id)).toMatchObject({ net: 99.99, tax: 20, total: 119.99 });
    expect(await save('erp_purchase_bill_line', line, { amount: 100 })).toMatchObject({ ok: true });
    const [row] = await office.rows('erp_purchase_bill_tax', { purchase_bill: id });
    expect(await save('erp_purchase_bill_tax', row.id, { tax: 20.01 })).toMatchObject({ ok: true });
    expect(await office.amounts('erp_purchase_bill', id)).toMatchObject({ net: 100, tax: 20.01, total: 120.01 });
    expect(await save('erp_purchase_bill_line', line, { description: 'Freight in May' })).toMatchObject({ ok: true });
    expect(await office.amounts('erp_purchase_bill', id)).toMatchObject({ net: 100, tax: 20.01, total: 120.01 });
    expect(await save('erp_purchase_bill_line', line, { price: 30 })).toMatchObject({ ok: true });
    expect(await office.amounts('erp_purchase_bill', id)).toMatchObject({ net: 90, tax: 18, total: 108 });
  });

  it("has Credited Line and Price Only on a credit alone, on a supplier's bill too", async () => {
    for (const [object, draft] of [['erp_sales_bill_line', office.draftSalesBill], ['erp_purchase_bill_line', office.draftPurchaseBill]] as const) {
      const [bill, credit] = [await draft({ lines: [{ price: 100 }] }), await draft({ kind: 'credit', note: 'Given away.', lines: [{ price: 10 }] })];
      for (const [{ lines: [line] }, stays] of [[bill, false], [credit, true]] as const) {
        const answer = await office.call('accounts', 'PATCH', `/data/${object}/${line}`, { price_only: true, credited_line: bill.lines[0] });
        expect(answer).toMatchObject(stays ? { ok: true } : { ok: false, status: 409, message: expect.stringContaining('for the lines of a credit') });
        expect((await office.rows(object, { id: line }))[0]).toMatchObject({ price_only: stays, credited_line: stays ? bill.lines[0] : null });
      }
    }
  });

  it("the tax of a supplier's bill does not go to another bill", async () => {
    const [from, to] = [await office.draftPurchaseBill({ lines: [{ price: 100, tax: await office.rate(20) }] }), await office.draftPurchaseBill({ lines: [{ price: 50 }] })];
    const [row] = await office.rows('erp_purchase_bill_tax', { purchase_bill: from.id });
    for (const others of [{}, { tax: 21 }])
      expect(await office.call('accounts', 'PATCH', `/data/erp_purchase_bill_tax/${row.id}`, { purchase_bill: to.id, ...others })).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/does not move to another/) });
    expect(await office.amounts('erp_purchase_bill', from.id)).toMatchObject({ tax: 20, total: 120 });
    expect(await office.amounts('erp_purchase_bill', to.id)).toMatchObject({ tax: 0, total: 50 });
  });

  it('EX-03-146: the percentage of a rate changes while nothing posted or confirmed uses it', async () => {
    const id = office.idOf(await office.rate(20));
    const change = (percentage: number) => office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${id}`, { percentage });
    const { id: bill } = await office.draftSalesBill({ lines: [{ price: 10, tax: '20 percent' }] });
    expect(await change(19)).toMatchObject({ ok: true });
    await office.write('erp_sales_bill', { id: bill, status: 'reversed' });
    expect(await change(20)).toMatchObject({ ok: false, status: 409 });
    // Its name can still change.
    expect(await office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${id}`, { name: 'Standard' })).toMatchObject({ ok: true });
  });
});

describe('A draft payment', () => {
  let office: AccountsOffice;
  beforeAll(async () => {
    office = await openAccountsOffice();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());

  it('is entered by somebody who holds Accounts only, with what it is for', async () => {
    const order = await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1 }] });
    const receivable = (await office.stack.seed('erp_receivable', [{
      customer: office.idOf('NORTH'), source_object: 'erp_sales_bill', source_record: 'x', source_document_number: 'SB-1', kind: 'bill', item_date: day(), currency: 'USD', amount: 100, open_amount: 100,
    }]))[0].id;
    const { id } = await office.create('accounts', 'erp_customer_payment', { customer: office.idOf('NORTH'), money_account: office.idOf('Bank'), amount: 150 });
    await office.create('accounts', 'erp_customer_payment_line', { customer_payment: id, receivable, amount: 100 });
    await office.create('accounts', 'erp_customer_payment_line', { customer_payment: id, order: order.id, amount: 50 });
    expect((await office.rows('erp_customer_payment', { id }))[0]).toMatchObject({
      payment_number: expect.stringMatching(/^CP-\d{6}$/), kind: 'received', status: 'draft', currency: 'USD', method: 'transfer', account_currency: null,
    });
    expect((await office.rows('erp_customer_payment_line', { customer_payment: id })).map(({ line_number, customer }) => [line_number, customer]).sort()).toEqual([
      [1, office.idOf('NORTH')], [2, office.idOf('NORTH')],
    ]);
  });

  it('takes the amount in the currency of the account only where that is another one', async () => {
    const account = (await office.stack.seed('erp_money_account', [{ name: 'Euro Bank', kind: 'bank', currency: 'EUR' }]))[0].id;
    const { id } = await office.create('accounts', 'erp_supplier_payment', { supplier: office.idOf('MILL'), money_account: account, amount: 100, account_amount: 92.5 });
    const now = async () => (await office.rows('erp_supplier_payment', { id }))[0];
    expect(await now()).toMatchObject({ kind: 'paid', account_currency: 'EUR' });
    expect(Number((await now()).account_amount)).toBe(92.5);
    await office.call('accounts', 'PATCH', `/data/erp_supplier_payment/${id}`, { money_account: office.idOf('Bank') });
    expect(await now()).toMatchObject({ account_currency: null, account_amount: null });
  });

  it.each([['erp_customer_payment', 'customer', 'NORTH'], ['erp_supplier_payment', 'supplier', 'MILL']])('%s: no amount is carried over into another currency of the account', async (payment, party, code) => {
    const account = async (currency: string) => (await office.stack.seed('erp_money_account', [{ name: `${currency}, ${payment}`, kind: 'bank', currency }]))[0].id as string;
    const [euros, pounds] = [await account('EUR'), await account('GBP')];
    const { id } = await office.create('accounts', payment, { [party]: office.idOf(code), money_account: euros, amount: 30, account_amount: 37 });
    const save = async (values: Record<string, unknown>) => {
      expect(await office.call('accounts', 'PATCH', `/data/${payment}/${id}`, values)).toMatchObject({ ok: true });
      const [{ account_amount, account_currency }] = await office.rows(payment, { id });
      return [account_amount == null ? null : Number(account_amount), account_currency];
    };
    expect(await save({ note: 'The same account' })).toEqual([37, 'EUR']);
    // Another account, also when a form sends the old amount along.
    expect(await save({ money_account: pounds, account_amount: 37 })).toEqual([null, 'GBP']);
    expect(await save({ money_account: euros, account_amount: 38.5 })).toEqual([38.5, 'EUR']);
    // The same account, which has another currency by now.
    expect(await office.call('accountsManager', 'PATCH', `/data/erp_money_account/${euros}`, { currency: 'JPY' })).toMatchObject({ ok: true });
    expect(await save({ note: 'Yen by now' })).toEqual([null, 'JPY']);
    expect(await save({ account_amount: 5500 })).toEqual([5500, 'JPY']);
  });
});

describe('What nobody writes by hand', () => {
  let office: AccountsOffice;
  beforeAll(async () => {
    office = await openAccountsOffice();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());

  it.each(['posted', 'reversed', 'reversal'])('a bill or payment that is %s does not change, nor its lines', async (status) => {
    const sale = await office.draftSalesBill({ lines: [{ price: 10 }] });
    const purchase = await office.draftPurchaseBill({ lines: [{ price: 10 }] });
    const { id: payment } = await office.create('accounts', 'erp_customer_payment', { customer: office.idOf('NORTH'), money_account: office.idOf('Bank'), amount: 5 });
    const documents = [['erp_sales_bill', sale.id], ['erp_purchase_bill', purchase.id], ['erp_customer_payment', payment]];
    for (const [object, id] of documents) await office.write(object, { id, status });
    const refused = [
      ...(await Promise.all(documents.flatMap(([object, id]) => [
        office.call('accountsManager', 'PATCH', `/data/${object}/${id}`, { note: 'Later' }), office.call('accountsManager', 'DELETE', `/data/${object}/${id}`),
      ]))),
      await office.call('accountsManager', 'PATCH', `/data/erp_sales_bill_line/${sale.lines[0]}`, { price: 11 }),
      await office.call('accountsManager', 'POST', '/data/erp_purchase_bill_line', { purchase_bill: purchase.id, category: office.idOf('Freight'), price: 1 }),
      await office.call('accountsManager', 'DELETE', `/data/erp_sales_bill_line/${sale.lines[0]}`),
      await office.call('accountsManager', 'POST', '/data/erp_customer_payment_line', { customer_payment: payment, amount: 1 }),
    ];
    expect(refused.map(({ ok, status: answered }) => [ok, answered])).toEqual(refused.map(() => [false, 409]));
  });

  it('what the program works out or keeps is never kept from a person', async () => {
    const mine = new Date(0).toISOString();
    const cases: [object: string, values: Record<string, unknown>, forbidden: Record<string, unknown>][] = [
      ['erp_sales_bill', { customer: office.idOf('NORTH') }, { status: 'posted', posted_at: mine, net: 9, tax: 9, total: 9, company_amount: 9, exchange_rate: 9 }],
      ['erp_purchase_bill', { supplier: office.idOf('MILL') }, { status: 'posted', net: 9, tax: 9, total: 9, company_amount: 9, difference_accepted_at: mine }],
      ['erp_customer_payment', { customer: office.idOf('NORTH'), money_account: office.idOf('Bank'), amount: 5 }, { status: 'posted', posted_at: mine, account_currency: 'EUR' }],
      ['erp_sales_order', { customer: office.idOf('NORTH') }, { tax: 9, total_with_tax: 9, billed: 'all', credit_approved_total: 9, credit_approved_at: mine }],
    ];
    for (const [object, values, forbidden] of cases) {
      const by = object === 'erp_sales_order' ? 'sales' : 'accountsManager';
      const { id } = await office.create(by, object, values);
      const kept = async (of: string) => {
        const [record] = await office.rows(object, { id: of });
        return Object.fromEntries(Object.keys(forbidden).map((field) => [field, record[field]]));
      };
      const before = await kept(id);
      await office.call(by, 'PATCH', `/data/${object}/${id}`, forbidden);
      expect(await kept(id), `${object}, edited`).toEqual(before);
      const made = await office.call(by, 'POST', `/data/${object}`, { ...values, ...forbidden });
      if (made.ok) expect(await kept((made.data.record ?? made.data).id), `${object}, created`).toEqual(before);
    }
  });

  it.each([
    { object: 'erp_sales_bill_line', field: 'price', called: 'bill', column: 'Bill' },
    { object: 'erp_customer_payment_line', field: 'amount', called: 'payment', column: 'Payment' },
  ])('$object: a line without its document says so', async ({ object, field, called, column }) => {
    const message = `This line has no ${called}. If you import a file, its column ${column} is empty in this row, or the columns were not matched: assign them before you start the import.`;
    expect(await office.call('accounts', 'POST', `/data/${object}`, { [field]: 1 })).toMatchObject({ status: 400, message });
  });
});
