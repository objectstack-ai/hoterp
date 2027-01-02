import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { openBilling, type Billing } from './acts';

/**
 * The examples that docs/stages/03/examples.md got on 25 December, as far as they are about bills to customers: EX-03-161 to 174, 178, 180, 182, 185 and 212. Those of payments and of suppliers' bills are tested where these are.
 * EX-03-165 is in test/roles/bills.test.ts, and what the form shows by EX-03-163 is in test/browser/sales-bills.spec.ts.
 */
describe('Bills to customers, agreed later', () => {
  let office: Billing;
  beforeAll(async () => {
    office = await openBilling();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    for (const code of ['NORTH', 'SOUTH']) await office.write('erp_customer', { id: office.idOf(code), currency: 'USD' });
    await office.billsAddUp();
    await office.ordersAddUp();
  });

  const well = async (answer: ReturnType<Billing['call']>) => expect(await answer).toMatchObject({ ok: true });
  const patch = (object: string, id: string, values: Record<string, unknown>, by: 'sales' | 'accountsManager' = 'accountsManager') => well(office.call(by, 'PATCH', `/data/${object}/${id}`, values));
  const dated = (date: unknown) => date && String(date).slice(0, 10);
  const counts = async (bill: { id: string }) => Number((await office.head(bill)).company_amount);
  const load = async (rows: string[], mappingName?: string, matchFields?: string[]) => {
    const answer = await office.call('accounts', 'POST', '/data/erp_sales_bill/import', { format: 'csv', csv: rows.join('\n'), ...(mappingName ? { mappingName } : {}), ...(matchFields ? { matchFields } : {}) });
    expect(answer).toMatchObject({ ok: true });
    return answer.data.results.filter((row: any) => !row.ok).map((row: any) => [row.row, row.error]);
  };
  const openings = (rows: string[], matchFields?: string[]) =>
    load(['Customer,Reference,Kind,Bill Date,Due Date,Currency,Opening Amount,Note', ...rows], 'erp_sales_bill_spreadsheet', matchFields);

  describe('EX-03-212 how far an order is billed', () => {
    const sold = async (quantity: number) => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity, price: 180 }] });
      return { order, delivery: await office.delivered(order.lines[0], quantity) };
    };

    it('when goods come back for good and are credited', async () => {
      const { order, delivery } = await sold(10);
      await office.billed(order);
      expect(await office.howFar(order)).toBe('all');
      await office.cameBack('sales', delivery, office.some(delivery, 2));
      expect(await office.howFar(order)).toBe('all');
      const { data } = await office.press('erp_sales_order', 'erp_credit_sales_orders', order.id, 'accounts');
      await office.posted(data.drafts[0]);
      expect((await office.progress(order.lines[0])).billed).toBe(8);
      expect(await office.howFar(order)).toBe('all');
    });

    it.each(['reopen', 'close'] as const)('on an order that has the value of before an update: %s puts it right', async (button) => {
      const { order } = await sold(10);
      await office.billed(order);
      for (const billed of ['partly', null]) {
        await office.write('erp_sales_order', { id: order.id, billed });
        await office.did('sales', button, order);
        expect(await office.howFar(order)).toBe('all');
        if (button === 'close') await office.did('sales', 'reopen', order);
        await office.did('sales', 'confirm', order);
      }
    });

    it('when goods move after the bill', async () => {
      const { order, delivery } = await sold(10);
      const [draft] = await office.made(office.bill(order));
      const [line] = await office.billLines(draft);
      await well(office.editBillLine(line.id, { quantity: 8 }));
      await office.posted(draft);
      expect(await office.howFar(order)).toBe('partly');
      // 8 are kept, and 8 are billed.
      const back = await office.cameBack('sales', delivery, office.some(delivery, 2));
      expect(await office.howFar(order)).toBe('all');
      await well(office.press('erp_delivery', 'erp_reverse_delivery', back.id, 'manager'));
      expect(await office.howFar(order)).toBe('partly');
      // Two others are to come for these.
      await office.cameBack('sales', delivery, office.some(delivery, 2, true));
      expect(await office.howFar(order)).toBe('partly');
      await office.did('sales', 'close', order);
      expect(await office.howFar(order)).toBe('all');
    });
  });

  it('EX-03-161 one press of Bill, three terms', async () => {
    const [thirty, sixty] = [office.idOf(await office.terms('30 days', 30)), office.idOf(await office.terms('60 days', 60))];
    await office.write('erp_customer', { id: office.idOf('NORTH'), payment_terms: thirty });
    const orders: Awaited<ReturnType<Billing['draftOrder']>>[] = [];
    for (const payment_terms of [thirty, null, sixty]) {
      const order = await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 180 }] });
      await patch('erp_sales_order', order.id, { payment_terms }, 'sales');
      await office.did('sales', 'confirm', order);
      expect((await office.rows('erp_sales_order', { id: order.id }))[0].payment_terms ?? null).toBe(payment_terms);
      await office.delivered(order.lines[0], 1);
      orders.push(order);
    }
    const drafts = await office.made(office.bill(orders));
    const said = await Promise.all(drafts.map(async (draft) => {
      const { total, due_date } = await office.head(draft);
      return [(await office.billLines(draft)).map(({ order_line }) => orders.findIndex(({ lines }) => lines[0] === order_line)), Number(total), dated(due_date)];
    }));
    expect(said).toHaveLength(2);
    expect(said).toContainEqual([[0, 1], 360, day(30)]);
    expect(said).toContainEqual([[2], 180, day(60)]);
  });

  it('EX-03-180 a bill that is written by hand takes the terms of the customer, whatever order its lines name, and they can be changed', async () => {
    const [thirty, sixty] = [office.idOf(await office.terms('30 days', 30)), office.idOf(await office.terms('60 days', 60))];
    await office.write('erp_customer', { id: office.idOf('NORTH'), payment_terms: thirty });
    const order = await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 180 }] });
    await patch('erp_sales_order', order.id, { payment_terms: sixty }, 'sales');
    await office.did('sales', 'confirm', order);
    await office.delivered(order.lines[0], 1);
    // What the button makes takes those of the order, and the customer's for goods without one.
    await office.receive('MAIN', [{ item: 'DESK', quantity: 2 }]);
    const movement = await office.issue('MAIN', [{ item: 'DESK', quantity: 2 }], { customer: office.idOf('NORTH') });
    for (const [answer, after] of [[office.bill(order), 60], [office.press('erp_stock_movement', 'erp_bill_sold_goods', movement.id, 'accounts'), 30]] as const) {
      const [made] = await office.made(answer);
      expect(dated((await office.head(made)).due_date)).toBe(day(after));
      await well(office.call('accounts', 'DELETE', `/data/erp_sales_bill/${made.id}`));
    }
    const bill = await office.draftSalesBill({ lines: [{ order_line: order.lines[0], quantity: 1 }] });
    const says = async () => {
      const { payment_terms, due_date } = await office.head(bill);
      return [payment_terms, dated(due_date)];
    };
    expect(await says()).toEqual([thirty, day(30)]);
    await well(office.editBill(bill, { payment_terms: sixty }));
    expect(await says()).toEqual([sixty, day(60)]);
    await office.posted(bill);
    expect((await office.openItems()).map(({ due_date }) => dated(due_date))).toEqual([day(60)]);
  });

  it('rule 60: what is settled outside makes one draft, whatever terms the orders have', async () => {
    const terms = [office.idOf(await office.terms('30 days', 30)), office.idOf(await office.terms('60 days', 60))];
    const lines: string[] = [];
    for (const payment_terms of terms) {
      const order = await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 180 }] });
      await patch('erp_sales_order', order.id, { payment_terms }, 'sales');
      await office.did('sales', 'confirm', order);
      await office.delivered(order.lines[0], 1);
      lines.push(order.lines[0]);
    }
    const drafts = await office.made(office.settle(lines));
    expect(drafts).toHaveLength(1);
    expect(await office.head(drafts[0])).toMatchObject({ kind: 'settled_outside', due_date: null });
    expect(await office.sums(drafts[0])).toEqual([360, 0, 360]);
    await office.posted(drafts[0], 'accountsManager');
    expect(await office.owes()).toBe(0);
  });

  it('rule 51: a quantity that does not come out is refused as the line is saved, and by Post when a program wrote it', async () => {
    const order = await office.ordered({ lines: [{ item: 'ASSEMBLY', quantity: 5, price: 40 }] });
    await office.delivered(order.lines[0], 5);
    const bill = await office.draftSalesBill({ lines: [{ order_line: order.lines[0], quantity: 1.5 }] });
    const [line] = await office.billLines(bill);
    expect(await office.editBillLine(line.id, { quantity: 1.234 })).toMatchObject({ ok: false, message: 'Line 1: 1.234 of ASSEMBLY has more decimals than the 2 this item is kept in.' });
    await office.write('erp_sales_bill_line', { id: line.id, quantity: 1.234 });
    expect(await office.postBill(bill)).toMatchObject({ ok: false, message: 'Line 1: 1.234 of ASSEMBLY has more decimals than the 2 this item is kept in.' });
    await office.write('erp_sales_bill_line', { id: line.id, quantity: 1.5 });
    await office.posted(bill);
  });

  it('EX-03-178 new terms on a reopened order', async () => {
    const [thirty, sixty] = [office.idOf(await office.terms('30 days', 30)), office.idOf(await office.terms('60 days', 60))];
    const order = await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    await patch('erp_sales_order', order.id, { payment_terms: thirty }, 'sales');
    await office.did('sales', 'confirm', order);
    await office.delivered(order.lines[0], 10);
    await office.did('sales', 'reopen', order);
    await patch('erp_sales_order', order.id, { payment_terms: sixty }, 'sales');
    await office.editOrderLine('sales', order.lines[0], { price: 170 });
    const passedOver = await office.bill(order);
    expect(passedOver).toMatchObject({ ok: false, code: 'NOTHING_TO_BILL' });
    expect(passedOver.message).toContain(order.number);
    await office.did('sales', 'close', order);
    const [bill] = await office.made(office.bill(order));
    expect(await office.lines(bill)).toEqual([[10, 'H87', 180, 1800]]);
    expect(dated((await office.head(bill)).due_date)).toBe(day(60));
  });

  it('EX-03-185 back to a tax rate that is not in use any more', async () => {
    const [twenty, ten] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(10))];
    const choose = (line: string, tax_rate: string) => office.call('sales', 'PATCH', `/data/erp_sales_order_line/${line}`, { tax_rate });
    const orders = [];
    for (const confirmedAgain of [false, true]) {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 1, price: 180, tax_rate: twenty }] });
      if (confirmedAgain) {
        await office.did('sales', 'reopen', order);
        await well(choose(order.lines[0], ten));
        await office.did('sales', 'confirm', order);
      }
      orders.push(order);
    }
    await patch('erp_tax_rate', twenty, { active: false });
    for (const order of orders) await office.did('sales', 'reopen', order);
    await well(choose(orders[0].lines[0], ten));
    await well(choose(orders[0].lines[0], twenty));
    expect(await choose(orders[1].lines[0], twenty)).toMatchObject({ status: 409, message: '20 percent is inactive. Choose another tax rate.' });
  });

  describe('EX-03-163 the currency of a bill made by hand', () => {
    beforeEach(async () => {
      await office.write('erp_customer', { id: office.idOf('SOUTH'), currency: 'JPY' });
      await office.exchange('JPY', 150, day(-1));
    });
    const delivery = (bill: { id: string }) => well(office.addBillLine(bill, { category: office.idOf('Freight'), description: 'Delivery', quantity: 1, price: 4500 }));
    const says = async (bill: { id: string }) => {
      const { currency, total, company_amount } = await office.head(bill);
      return [currency, Number(total), Number(company_amount)];
    };

    it.each([['no column for the currency', ['customer,note', 'SOUTH,Imported'], ['JPY', 4500, 30]], ['USD', ['customer,currency,note', 'SOUTH,USD,Imported'], ['USD', 4500, 4500]]] as const)(
      'with an import that has %s', async (_, rows, expected) => {
        expect(await load([...rows])).toEqual([]);
        const [bill] = await office.rows('erp_sales_bill');
        await delivery(bill as { id: string });
        expect(await says(bill as { id: string })).toEqual(expected);
      },
    );

    it('stays when another customer comes by the API, with a line and without', async () => {
      const bill = await office.draftSalesBill({ with: 'SOUTH' });
      expect(await says(bill)).toEqual(['JPY', 0, 0]);
      await well(office.editBill(bill, { customer: office.idOf('NORTH') }));
      expect((await office.head(bill)).currency).toBe('JPY');
      await delivery(bill);
      await well(office.editBill(bill, { customer: office.idOf('SOUTH') }));
      await well(office.editBill(bill, { customer: office.idOf('NORTH') }));
      expect(await says(bill)).toEqual(['JPY', 4500, 30]);
    });

    it('stays with its lines when a form sends that of the other customer along, and is refused when somebody enters one', async () => {
      const bill = await office.draftSalesBill({ with: 'SOUTH' });
      await delivery(bill);
      await office.write('erp_customer', { id: office.idOf('NORTH'), currency: null });
      await well(office.editBill(bill, { customer: office.idOf('NORTH'), currency: null }));
      expect(await says(bill)).toEqual(['JPY', 4500, 30]);
      await office.write('erp_customer', { id: office.idOf('NORTH'), currency: 'USD' });
      await well(office.editBill(bill, { customer: office.idOf('SOUTH'), currency: 'JPY' }));
      await well(office.editBill(bill, { customer: office.idOf('NORTH'), currency: 'USD' }));
      expect(await says(bill)).toEqual(['JPY', 4500, 30]);
      // The customer who is there is chosen again in the form.
      await well(office.editBill(bill, { customer: office.idOf('NORTH'), currency: 'USD' }));
      expect(await says(bill)).toEqual(['JPY', 4500, 30]);
      const stays = { ok: false, status: 400, message: 'This bill has lines in JPY, so its currency stays. Make a new bill for another currency.' };
      expect(await office.editBill(bill, { customer: office.idOf('SOUTH'), currency: 'USD' })).toMatchObject(stays);
      // Nobody is sent for an exchange rate that would not help.
      expect(await office.editBill(bill, { currency: 'CHF' })).toMatchObject(stays);
    });

    it('stays for good once there was a line, also when that is gone from the recycle bin', async () => {
      const bill = await office.draftSalesBill({ with: 'SOUTH' });
      await delivery(bill);
      const [line] = await office.rows('erp_sales_bill_line', { sales_bill: bill.id });
      await well(office.call('accounts', 'DELETE', `/data/erp_sales_bill_line/${line.id}`));
      await office.stack.kernel.getService<any>('objectql').empty('erp_sales_bill_line', { context: { isSystem: true } });
      await well(office.editBill(bill, { customer: office.idOf('NORTH'), currency: 'USD' }));
      expect((await office.head(bill)).currency).toBe('JPY');
      expect(await office.editBill(bill, { currency: 'CHF' })).toMatchObject({ ok: false, status: 400 });
    });

    it('goes with the customer while there is no line, also when a form empties it', async () => {
      const bill = await office.draftSalesBill({ with: 'SOUTH' });
      await office.write('erp_customer', { id: office.idOf('NORTH'), currency: null });
      await well(office.editBill(bill, { customer: office.idOf('NORTH'), currency: null }));
      expect((await office.head(bill)).currency).toBe('USD');
    });

    it('needs a rate for the day, and the message says who enters one', async () => {
      const answer = await office.call('accounts', 'POST', '/data/erp_sales_bill', { customer: office.idOf('NORTH'), currency: 'CHF', bill_date: day(-1) });
      expect(answer).toMatchObject({ ok: false });
      expect(answer.message).toBe(`There is no exchange rate for CHF on ${day(-1)}. Ask the accounts manager to enter one.`);
    });
  });

  it('EX-03-164 brought over, and brought over again', async () => {
    const row = (reference: string) => `NORTH,${reference},Opening,${day()},${day(-12)},USD,700,`;
    const post = async (reference: string) => office.postBill((await office.rows('erp_sales_bill', { reference, status: 'draft' }))[0] as { id: string }, 'accountsManager');
    expect(await openings([row('2026-0815')])).toEqual([]);
    expect(await post('2026-0815')).toMatchObject({ ok: true });
    const [first] = await office.rows('erp_sales_bill');
    expect(await office.owes()).toBe(700);

    // The import does not touch what is posted, so the same number comes in only as another one that says the same.
    expect(await openings([row('2026-0815')])).toHaveLength(1);
    await office.draftSalesBill({ kind: 'opening', opening_amount: 700, reference: ' 2026-0815 ' }, 'accountsManager');
    const [second] = await office.rows('erp_sales_bill', { status: 'draft' });
    const answer = await office.postBill(second as { id: string }, 'accountsManager');
    expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
    expect(answer.message).toContain(`North already has 2026-0815, on ${first.bill_number}.`);
    expect(await office.owes()).toBe(700);
  });

  describe('rule 60: the number that an opening document had', () => {
    const opening = (reference: string | undefined, others: Record<string, unknown> = {}) => office.draftSalesBill({ kind: 'opening', opening_amount: 100, reference, ...others }, 'accountsManager');
    const taken = async (draft: { id: string }) => {
      const answer = await office.postBill(draft, 'accountsManager');
      expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
      return answer.message;
    };

    it('is there once, in small letters or capitals, whatever the sign of the amount', async () => {
      const first = await opening('Inv-0931a');
      const [again, below] = [await opening('INV-0931A '), await opening('inv-0931a', { opening_amount: -100 })];
      // A draft does not count.
      await office.posted(first, 'accountsManager');
      for (const draft of [again, below]) expect(await taken(draft)).toContain('North already has INV-0931A');
      // Neither does a bill, which may have the customer's order number twice, nor what another customer had.
      for (const _ of [1, 2]) await office.posted(await office.draftSalesBill({ reference: 'INV-0931A', lines: [{ price: 5 }] }));
      await office.posted(await opening('INV-0931A', { with: 'SOUTH' }), 'accountsManager');
    });

    it('is free again when the document is reversed', async () => {
      const first = await opening('INV-0931');
      await office.posted(first, 'accountsManager');
      await office.reversed(first);
      await office.posted(await opening('INV-0931'), 'accountsManager');
      expect(await office.owes()).toBe(100);
    });
  });

  describe('rule 60: an import brings opening documents only', () => {
    const row = (reference: string, amount: number, date = day(-3)) => `NORTH,${reference},Opening,${date},,USD,${amount},`;
    const drafts = async () => (await office.rows('erp_sales_bill')).map(({ kind, reference, total, bill_date }) => [kind, reference, Number(total), dated(bill_date)]).sort();

    it('changes the draft that has the number, in whatever letters', async () => {
      expect(await openings([row('Inv-7a', 700)])).toEqual([]);
      expect(await openings([row(' inv-7A ', 800, day(-2))])).toEqual([]);
      expect(await drafts()).toEqual([['opening', 'INV-7A', 800, day(-2)]]);
      // One that was entered by hand.
      await office.draftSalesBill({ kind: 'opening', opening_amount: 5, reference: 'inv-8', bill_date: day(-3) }, 'accountsManager');
      expect(await openings([row('INV-8', 50)])).toEqual([]);
      expect(await drafts()).toEqual([['opening', 'INV-7A', 800, day(-2)], ['opening', 'INV-8', 50, day(-3)]]);
    });

    it.each(['INV-9', 'inv-9 '])('EX-03-182 is not stopped by an ordinary draft with the reference "%s", and leaves it as it is', async (reference) => {
      const bill = await office.draftSalesBill({ reference, bill_date: day(-1), lines: [{ price: 77 }] });
      const before = await office.head(bill);
      expect(await openings([row('INV-9', 1200)])).toEqual([]);
      expect(await office.head(bill)).toEqual(before);
      expect(await drafts()).toEqual([['bill', before.reference, 77, day(-1)], ['opening', 'INV-9', 1200, day(-3)]]);
    });

    it('refuses a row for a number that two drafts have, and changes neither', async () => {
      for (const reference of ['INV-13', 'inv-13 ']) await office.draftSalesBill({ kind: 'opening', opening_amount: 5, reference, bill_date: day(-3) }, 'accountsManager');
      expect(await openings([row('INV-13', 50), row('INV-14', 10)])).toEqual([[1, expect.stringContaining('(Customer + Reference + Kind) matches more than one record')]]);
      expect(await drafts()).toEqual([['opening', 'INV-13', 5, day(-3)], ['opening', 'INV-13', 5, day(-3)], ['opening', 'INV-14', 10, day(-3)]]);
    });

    it('refuses a row without a date, a new one and one for a draft', async () => {
      const refused = [[1, expect.stringContaining('The row has no bill date.')]];
      expect(await openings([row('INV-11', 10, '')])).toEqual(refused);
      expect(await openings([row('INV-11', 10)])).toEqual([]);
      expect(await openings([row('INV-11', 20, '')])).toEqual(refused);
      expect(await drafts()).toEqual([['opening', 'INV-11', 10, day(-3)]]);
    });

    // The import screen finds a draft by the fields of the mapping. A request may name others.
    describe('also with a request that finds the draft in another way', () => {
      const refused = async (matchFields: string[], bill: { id: string }) => {
        const [head, lines] = [await office.head(bill), await office.billLines(bill)];
        expect(await openings([row('INV-40', 999)], matchFields)).toEqual([[1, expect.stringContaining(`The row was matched with ${head.bill_number}, which is not an opening bill`)]]);
        expect([await office.head(bill), await office.billLines(bill)]).toEqual([head, lines]);
        expect(await office.rows('erp_sales_bill')).toHaveLength(1);
      };

      it('makes no opening bill of an ordinary draft', async () =>
        refused(['customer', 'reference'], await office.draftSalesBill({ reference: 'INV-40', bill_date: day(-1), lines: [{ price: 77 }] })));

      it('leaves the opening draft of another customer', async () =>
        refused(['reference'], await office.draftSalesBill({ customer: office.idOf('SOUTH'), kind: 'opening', opening_amount: 200, reference: 'INV-40', bill_date: day(-3) }, 'accountsManager')));

      it('leaves the opening draft with another number', async () =>
        refused(['customer', 'kind'], await office.draftSalesBill({ kind: 'opening', opening_amount: 200, reference: 'INV-41', bill_date: day(-3) }, 'accountsManager')));

      it('changes the one with the number', async () => {
        expect(await openings([row('INV-40', 200)])).toEqual([]);
        expect(await openings([row('INV-40', 999)], ['customer', 'reference'])).toEqual([]);
        expect(await drafts()).toEqual([['opening', 'INV-40', 999, day(-3)]]);
      });
    });

    it('is not mentioned any more once somebody changes the draft by hand', async () => {
      expect(await openings([row('INV-50', 10), row('INV-51', 20)])).toEqual([]);
      const [first, second] = (await office.rows('erp_sales_bill')).sort((a, b) => (a.reference < b.reference ? -1 : 1)) as { id: string }[];
      await well(office.editBill(first, { kind: 'bill' }, 'accountsManager'));
      expect(await office.sums(first)).toEqual([0, 0, 0]);
      // Post asks for the number, as of any other opening bill.
      await well(office.editBill(second, { reference: null }, 'accountsManager'));
      expect(await office.postBill(second, 'accountsManager')).toMatchObject({ code: 'BILL_NOT_POSTED', message: expect.stringContaining('Enter the number that it had before as the reference') });
      // The same file once more: the draft that is an ordinary bill now stays, and a new one is made.
      expect(await openings([row('INV-50', 10)])).toEqual([]);
      expect(await drafts()).toEqual([['bill', 'INV-50', 0, day(-3)], ['opening', null, 20, day(-3)], ['opening', 'INV-50', 10, day(-3)]]);
    });

    it('EX-03-182 writes neither of two rows with one number, and names both', async () => {
      expect((await openings([row('INV-12', 10), row('inv-12', 20)])).map(([number]: [number]) => number)).toEqual([1, 2]);
      expect(await drafts()).toEqual([]);
    });
  });

  it('rule 93: while no currency is chosen for the company, no bill and no payment is saved, made or posted', async () => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 1, price: 180 }] });
    await office.delivered(order.lines[0], 1);
    const draft = await office.draftSalesBill({ lines: [{ price: 5 }] });
    const engine = office.stack.kernel.getService<any>('objectql');
    const [{ id, created_at, updated_at, ...setting }] = await office.rows('sys_setting', { namespace: 'localization', key: 'currency' });
    // Since the first bill the platform remembers the currency, and as long as it runs nothing makes it forget. A company without one has not come so far.
    const settings = office.stack.kernel.getService<any>('settings');
    const answers = settings.getMany.bind(settings);
    const forgets = vi.spyOn(settings, 'getMany').mockImplementation(async (...asked: unknown[]) => ({ ...(await answers(...asked)), currency: { value: null } }));
    await engine.delete('sys_setting', { where: { id }, context: { isSystem: true } });
    const message = 'The currency of your company is not chosen yet. An administrator chooses it in Setup, under Company Settings › Language & Region. It cannot be changed afterwards.';
    try {
      const [customer, supplier] = [office.idOf('NORTH'), office.idOf('MILL')];
      for (const [object, values] of [
        ['erp_sales_bill', { customer }], ['erp_sales_bill', { customer, kind: 'credit' }], ['erp_purchase_bill', { supplier }], ['erp_customer_payment', { customer, amount: 5 }], ['erp_supplier_payment', { supplier, amount: 5 }],
      ] as const)
        expect(await office.call('accountsManager', 'POST', `/data/${object}`, { currency: 'USD', ...values }), object).toMatchObject({ ok: false, message });
      expect(await office.editBill(draft, { note: 'Saved' })).toMatchObject({ ok: false, message });
      expect(await office.postBill(draft)).toMatchObject({ status: 409, code: 'COMPANY_CURRENCY_MISSING', message });
      expect(await office.bill(order)).toMatchObject({ status: 409, code: 'COMPANY_CURRENCY_MISSING', message });
      expect((await office.rows('erp_sales_bill')).map(({ status }) => status)).toEqual(['draft']);
    } finally {
      forgets.mockRestore();
      await office.stack.seed('sys_setting', [setting]);
    }
    await office.posted(draft);
  });

  it('rule 55: a rate that is corrected later reaches a draft when it is next saved, with its lines', async () => {
    const { id: rate } = await office.exchange('EUR', 0.8, day(-10));
    const bill = await office.draftSalesBill({ currency: 'EUR', bill_date: day(-1), lines: [{ price: 100 }] });
    expect(await counts(bill)).toBe(125);
    await patch('sys_exchange_rate', rate, { rate: 0.9 });
    expect(await counts(bill)).toBe(125);
    await well(office.editBill(bill, { note: 'Saved once more' }));
    expect(await counts(bill)).toBe(111.11);
    expect((await office.rows('erp_sales_bill_line', { sales_bill: bill.id })).map(({ company_amount }) => Number(company_amount))).toEqual([111.11]);
    // The hook of a line is passed by for that write alone, which a person cannot make.
    const [line] = await office.billLines(bill);
    for (const values of [{ exchange_rate: null }, { exchange_rate: 5, company_amount: 1 }]) await office.editBillLine(line.id, { price: 300, ...values });
    expect((await office.billLines(bill)).map(({ amount, company_amount }) => [Number(amount), Number(company_amount)])).toEqual([[300, 333.33]]);
    expect(await office.sums(bill)).toEqual([300, 0, 300]);
    await well(office.editBillLine(line.id, { price: 100 }));
    // One that is entered later, for a day nearer to the bill date.
    await office.exchange('EUR', 0.5, day(-2));
    await well(office.editBill(bill, { note: 'And again' }));
    expect(await counts(bill)).toBe(200);
    await office.posted(bill);
    expect(await office.editBillLine(line.id, { description: 'Afterwards', exchange_rate: null })).toMatchObject({ ok: false, status: 409 });
  });

  it('EX-03-166 a rate that was mistyped, and corrected', async () => {
    const { id: rate } = await office.exchange('EUR', 0.09, day(-10));
    const entered = async () => office.posted(await office.draftSalesBill({ currency: 'EUR', bill_date: day(-5), lines: [{ quantity: 1, price: 100 }] }));
    const first = await entered();
    expect(await counts(first)).toBe(1111.11);
    await patch('sys_exchange_rate', rate, { rate: 0.9 });
    const reversal = await office.reversed(first);
    const second = await entered();
    expect([await counts(first), await counts(reversal), await counts(second)]).toEqual([1111.11, -1111.11, 111.11]);
    expect(dated((await office.head(reversal)).bill_date)).toBe(day());
    const billed = (await office.rows('erp_sales_bill')).reduce((sum, bill) => sum + Math.round(Number(bill.company_amount) * 100), 0);
    expect(billed).toBe(11111);
    expect(await office.owes()).toBe(100);
  });

  it('EX-03-167 a due date that follows, and one that stays', async () => {
    const [thirty, sixty] = [office.idOf(await office.terms('30 days', 30)), office.idOf(await office.terms('60 days', 60))];
    await office.write('erp_customer', { id: office.idOf('NORTH'), payment_terms: thirty });
    const due = async (bill: { id: string }) => dated((await office.head(bill)).due_date);
    const bill = await office.draftSalesBill({ bill_date: day(-5) });
    expect(await due(bill)).toBe(day(25));
    for (const [values, expected] of [[{ bill_date: day(-3) }, day(27)], [{ due_date: day(40) }, day(40)], [{ bill_date: day(-2) }, day(28)]] as const) {
      await well(office.editBill(bill, values));
      expect(await due(bill)).toBe(expected);
    }
    const other = await office.draftSalesBill({ bill_date: day(-5) });
    await well(office.editBill(other, { bill_date: day(-2), due_date: day(10) }));
    expect(await due(other)).toBe(day(10));

    const opening = await office.draftSalesBill({ kind: 'opening', opening_amount: 100, bill_date: day(-30), due_date: day(-12) }, 'accountsManager');
    await office.write('erp_customer', { id: office.idOf('NORTH'), payment_terms: sixty });
    await well(office.editBill(opening, { note: 'Saved again' }, 'accountsManager'));
    expect(await due(opening)).toBe(day(-12));
    await office.posted(opening, 'accountsManager');
    expect((await office.openItems()).map(({ due_date }) => dated(due_date))).toEqual([day(-12)]);
  });

  describe('EX-03-170 typed, and never confirmed', () => {
    /** Delivered in full at 180.00; 200.00 is typed since, and the order is closed without Confirm. */
    const closed = async () => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }], deposit_percent: 30 });
      await office.delivered(order.lines[0], 10);
      await office.did('sales', 'reopen', order);
      await office.editOrderLine('sales', order.lines[0], { price: 200 });
      await office.did('sales', 'close', order);
      const [draft] = await office.made(office.bill(order));
      expect(await office.lines(draft)).toEqual([[10, 'H87', 180, 1800]]);
      return { order, draft };
    };
    const shows = async ({ id }: { id: string }) => {
      const [{ total, deposit_amount }] = await office.rows('erp_sales_order', { id });
      return [Number(total), Number(deposit_amount)];
    };

    it('is billed when it is confirmed', async () => {
      const { order, draft } = await closed();
      expect(await office.progress(order.lines[0])).toEqual({ billed: 0, to_bill: 10 });
      expect(await shows(order)).toEqual([2000, 540]);
      await office.did('sales', 'reopen', order);
      await office.did('sales', 'confirm', order);
      expect(await shows(order)).toEqual([2000, 600]);
      const answer = await office.postBill(draft);
      expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
      expect(answer.message).toContain(`Line 1: the price, the discount or the tax rate of DESK has changed on ${order.number}.`);
      await well(office.call('accounts', 'DELETE', `/data/erp_sales_bill/${draft.id}`));
      const bill = await office.billed(order);
      expect(await office.lines(bill)).toEqual([[10, 'H87', 200, 2000]]);
      expect(await office.sums(bill)).toEqual([2000, 0, 2000]);
    });

    it('is billed as it was confirmed while the order is closed', async () => {
      const { draft } = await closed();
      await office.posted(draft);
      expect(await office.owes()).toBe(1800);
    });
  });

  // Not tested here: the credit in between comes with card 4 of stage 3, and the purchase with card 6.
  it('EX-03-172 a sale without an order, taken back', async () => {
    await office.receive('MAIN', [{ item: 'DESK', quantity: 5 }], { date: day(-7) });
    const movement = await office.issue('MAIN', [{ item: 'DESK', quantity: 5 }], { customer: office.idOf('NORTH'), date: day(-6) });
    const bill = await office.posted(await office.draftSalesBill({ bill_date: day(-4), lines: [{ movement_line: movement.lines[0], quantity: 5, price: 180 }] }));
    expect(await office.owes()).toBe(900);
    const back = (movement_date?: string) => office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager', movement_date ? { movement_date } : {});
    const first = await back();
    expect(first).toMatchObject({ status: 409, code: 'GOODS_ARE_BILLED' });
    expect(first.message).toContain((await office.head(bill)).bill_number);
    await office.reversed(bill, day(-2));
    expect(await back(day(-3))).toMatchObject({ status: 409, code: 'GOODS_ARE_BILLED', message: expect.stringContaining(`on ${day(-3)}, more DESK would be billed than had been delivered`) });
    expect(await back(day(-2))).toMatchObject({ ok: true });
    expect(await office.owes()).toBe(0);
  });

  it('EX-03-173 a balance with too many decimals', async () => {
    await office.exchange('EUR', 0.8, day(-10));
    await office.exchange('JPY', 150, day(-10));
    const enter = (currency: string, opening_amount: number, reference: string) =>
      office.call('accountsManager', 'POST', '/data/erp_sales_bill', { customer: office.idOf('NORTH'), kind: 'opening', currency, opening_amount, reference });
    expect(await enter('EUR', 100.005, 'OLD-A')).toMatchObject({ status: 400, message: '100.005 has more than the 2 decimals of EUR.' });
    expect(await enter('JPY', 100.5, 'OLD-B')).toMatchObject({ status: 400, message: '100.5 has decimals, and JPY has none.' });
    expect(await enter('EUR', 100.5, 'OLD-C')).toMatchObject({ ok: true });
    const [entered] = await office.rows('erp_sales_bill');
    expect(await office.sums(entered as { id: string })).toEqual([0, 0, 100.5]);

    const refused = await openings([`NORTH,OLD-1,Opening,${day()},,EUR,250,`, `NORTH,OLD-2,Opening,${day()},,EUR,250.005,`, `NORTH,,Opening,${day()},,EUR,80,`, `NORTH,OLD-4,Bill,${day()},,EUR,80,`]);
    expect(refused).toEqual([[2, expect.stringContaining('250.005 has more than the 2 decimals of EUR.')], [3, expect.stringContaining('Reference')], [4, expect.stringContaining('Only opening bills are imported')]]);
    const drafts = await office.rows('erp_sales_bill');
    expect(drafts.map(({ status, reference }) => [reference, status]).sort()).toEqual([['OLD-1', 'draft'], ['OLD-C', 'draft']]);
    const answer = await office.pressTicked('erp_sales_bill', 'erp_post_sales_bill', drafts.map(({ id }) => id), 'accountsManager');
    expect(answer.data).toMatchObject({ failed: [] });
    const items = await office.openItems();
    expect(items.map(({ currency, due_date }) => [currency, dated(due_date)])).toEqual([['EUR', day()], ['EUR', day()]]);
    expect(await office.owes()).toBe(350.5);
  });

  it('EX-03-270 the rate was corrected before the reversal', async () => {
    const { id: rate } = await office.exchange('EUR', 0.8, day(-10));
    const bill = await office.posted(await office.draftSalesBill({ currency: 'EUR', bill_date: day(-5), lines: [{ quantity: 1, price: 133.33 }] }));
    await patch('sys_exchange_rate', rate, { rate: 0.9 });
    const reversal = await office.reversed(bill);
    expect([await counts(bill), await counts(reversal)]).toEqual([166.66, -166.66]);
    const lines = await Promise.all([bill, reversal].map(async ({ id }) => (await office.rows('erp_sales_bill_line', { sales_bill: id }))[0]));
    expect(lines.map(({ company_amount, exchange_rate }) => [Number(company_amount), Number(exchange_rate)])).toEqual([[166.66, 0.8], [-166.66, 0.8]]);
  });
});
