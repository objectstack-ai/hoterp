import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { reservedOnHold } from '../../../src/dashboards/reserved-on-hold';
import { day } from '../../fixtures/stock-company';
import { openCredit, type CreditOffice } from './acts';

/** Rules 43 and 85 of docs/stages/03/design.md. */
describe('The credit limit, and customers on hold', () => {
  let office: CreditOffice;
  beforeAll(async () => {
    office = await openCredit();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.start());

  const desks = (quantity: number, price: number, others: Record<string, unknown> = {}) => ({ with: 'NORTH', lines: [{ item: 'DESK', quantity, price, ...others }] });
  const confirm = (order: { id: string }) => office.act('sales', 'confirm', order);
  const stateOf = async (order: { id: string }) => {
    const { status, credit_approved_total, credit_approved_by, credit_approved_at } = await office.head('sales', order);
    return { status, approved: credit_approved_total == null ? null : Number(credit_approved_total), by: Boolean(credit_approved_by), at: Boolean(credit_approved_at) };
  };
  const NOT_APPROVED = { approved: null, by: false, at: false };

  describe('EX-03-38: a limit of 5,000.00, of which 4,500.00 are used', () => {
    beforeEach(async () => {
      await office.setCredit('NORTH', { credit_limit: 5000 });
      await office.desk.owes({ amount: 3000 });
      const { lines } = await office.ordered({ lines: [{ item: 'DESK', quantity: 15, price: 100 }] });
      await office.delivered(lines[0], 5);
      expect(await office.counts('NORTH')).toBe(4500);
    });

    it('600.00 more is refused, until the accounts manager approves the order', async () => {
      const order = await office.draftOrder('sales', desks(6, 100));
      expect(await confirm(order)).toMatchObject({
        ok: false, status: 409, code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('With this order North would owe 5100.00 USD, and the credit limit is 5000.00.'),
      });
      expect(await stateOf(order)).toEqual({ status: 'draft', ...NOT_APPROVED });
      expect(await office.approve(order)).toMatchObject({ ok: true });
      expect(await stateOf(order)).toEqual({ status: 'draft', approved: 600, by: true, at: true });
      expect(await confirm(order)).toMatchObject({ ok: true });
      expect(await office.limits()).toMatchObject({ NORTH: { owed: '5100.00', limit: '5000.00', left: '-100.00', used: '102 %' } });
    });

    it('500.00 more is confirmed', async () => {
      const order = await office.draftOrder('sales', desks(5, 100));
      expect(await confirm(order)).toMatchObject({ ok: true });
      expect(await office.limits()).toMatchObject({ NORTH: { owed: '5000.00', left: '0.00', used: '100 %' } });
    });

    it('after a payment, or with a higher limit, the same order is confirmed', async () => {
      const [first, second] = [await office.draftOrder('sales', desks(6, 100)), await office.draftOrder('sales', desks(10, 100))];
      expect(await confirm(first)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
      await office.desk.paid({ amount: 100 });
      expect(await confirm(first)).toMatchObject({ ok: true });
      expect(await confirm(second)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('6000.00') });
      await office.setCredit('NORTH', { credit_limit: 6000 });
      expect(await confirm(second)).toMatchObject({ ok: true });
    });
  });

  // The stock clerk posts it: the row of the delivery in EX-03-165.
  it('EX-03-39: on hold, nothing is delivered and no order is confirmed, but for an order that is approved', async () => {
    const first = await office.confirmed('sales', desks(10, 100));
    await office.desks(10);
    await office.setCredit('NORTH', { on_hold: true });
    const goods = await office.draftGoods('sales', { with: 'NORTH', lines: [{ for: first.lines[0], quantity: 4 }] });
    expect(await office.postGoods('sales', goods, 'clerk')).toMatchObject({ ok: false, status: 409, code: 'CUSTOMER_ON_HOLD', message: expect.stringMatching(new RegExp(`North is on hold.*accounts manager can take the hold off.*${first.number}`, 's')) });
    expect((await office.goodsHead('sales', goods)).status).toBe('draft');
    const second = await office.draftOrder('sales', desks(1, 100));
    expect(await confirm(second)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('North is on hold until the accounts manager takes the hold off.') });

    expect(await office.approve(first)).toMatchObject({ ok: true });
    expect(await office.postGoods('sales', goods)).toMatchObject({ ok: true });
    // The approval is for that order. The other one waits for its own.
    expect(await confirm(second)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
    expect(await office.approve(second)).toMatchObject({ ok: true });
    expect(await confirm(second)).toMatchObject({ ok: true });
  });

  it('a delivery for an order that is approved and one that is not stays, and only the other one is named', async () => {
    const [approved, waiting] = [await office.confirmed('sales', desks(1, 100)), await office.confirmed('sales', desks(1, 100))];
    await office.desks(2);
    await office.setCredit('NORTH', { on_hold: true });
    expect(await office.approve(approved)).toMatchObject({ ok: true });
    const goods = await office.draftGoods('sales', { with: 'NORTH', lines: [approved, waiting].map(({ lines }) => ({ for: lines[0], quantity: 1 })) });
    const refused = await office.postGoods('sales', goods, 'clerk');
    expect(refused).toMatchObject({ code: 'CUSTOMER_ON_HOLD', message: expect.stringContaining(waiting.number) });
    expect(refused.message).not.toContain(approved.number);
  });

  it('an approval of a draft is for the total that Confirm gives it, also when the percentage of its tax was changed since', async () => {
    await office.setCredit('NORTH', { credit_limit: 0 });
    const vat = await office.rate(20);
    const order = await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 100, tax_rate: office.idOf(vat) }] });
    expect(await office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${office.idOf(vat)}`, { percentage: 25 })).toMatchObject({ ok: true });
    expect(await office.approve(order)).toMatchObject({ ok: true });
    expect(Number((await office.head('sales', order)).credit_approved_total)).toBe(125);
    expect(await confirm(order)).toMatchObject({ ok: true });
  });

  it('EX-03-93: money that is not used yet counts, and so do tax and another currency', async () => {
    await office.exchange('EUR', 0.8, day(-30));
    const vat = await office.rate(20);
    await office.setCredit('SOUTH', { credit_limit: 1000 });
    await office.desk.owes({ with: 'SOUTH', amount: 400, currency: 'EUR' });
    await office.desk.paid({ with: 'SOUTH', amount: 100 });
    expect(await office.counts('SOUTH')).toBe(400);
    const order = (price: number) => office.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 1, price, tax_rate: office.idOf(vat) }] });
    const [more, less] = [await order(510), await order(500)];
    expect(await confirm(more)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('1012.00 USD') });
    expect(await confirm(less)).toMatchObject({ ok: true });
    expect(await office.counts('SOUTH')).toBe(1000);
  });

  it('EX-03-110: what becomes free is not for a customer on hold, who keeps what is reserved', async () => {
    const reserved = async (order: { lines: string[] }) => (await office.line('sales', order.lines[0])).reserved;
    await office.desks(10);
    const north = await office.confirmed('sales', { ...desks(30, 100, { promised_on: day(2) }), reserve_stock: 'when_confirmed' });
    await office.setCredit('NORTH', { on_hold: true });
    const south = await office.confirmed('sales', { with: 'SOUTH', reserve_stock: 'when_confirmed', lines: [{ item: 'DESK', quantity: 15, price: 100, promised_on: day(5) }] });
    await office.desks(20);
    await office.shareOut();
    expect([await reserved(south), await reserved(north), await office.free('DESK')]).toEqual([15, 10, 5]);
    const held = async () => {
      const { ok, message, data } = await office.call('accounts', 'POST', '/analytics/dataset/query', {
        datasetName: 'erp_reserved_on_hold', selection: { dimensions: reservedOnHold(0).dimensions, measures: reservedOnHold(0).values, runtimeFilter: reservedOnHold(0).filter },
      });
      expect(ok, message).toBe(true);
      return data.rows.map((row: Record<string, unknown>) => Number(row.reserved));
    };
    expect(await held()).toEqual([10]);

    expect(await office.approve(north)).toMatchObject({ ok: true });
    await office.shareOut();
    expect([await reserved(south), await reserved(north), await office.free('DESK')]).toEqual([15, 15, 0]);
    expect(await held()).toEqual([]);
  });

  describe('EX-03-151: a limit of 1,000.00 and three orders of EUR 100.00, one USD buying 0.70 EUR', () => {
    beforeEach(async () => {
      await office.exchange('EUR', 0.7, day(-30));
      await office.setCredit('NORTH', { credit_limit: 1000 });
      for (let i = 0; i < 3; i++) await office.confirmed('sales', { ...desks(1, 100), currency: 'EUR' });
    });

    it('each currency is converted once: 571.43 is confirmed and 571.44 refused', async () => {
      expect(await office.counts('NORTH')).toBe(428.57);
      const [more, less] = [await office.draftOrder('sales', desks(1, 571.44)), await office.draftOrder('sales', desks(1, 571.43))];
      expect(await confirm(more)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('1000.01 USD') });
      expect(await confirm(less)).toMatchObject({ ok: true });
      expect(await office.counts('NORTH')).toBe(1000);
    });

    it('a currency without a rate refuses Confirm, and is named', async () => {
      // Ordered while there was no limit: then nothing is converted.
      await office.setCredit('NORTH', { credit_limit: null });
      await office.confirmed('sales', { ...desks(1, 5000), currency: 'JPY' });
      await office.setCredit('NORTH', { credit_limit: 1000 });
      const order = await office.draftOrder('sales', desks(1, 1));
      expect(await confirm(order)).toMatchObject({ code: 'EXCHANGE_RATE_MISSING', message: expect.stringContaining('JPY') });
      expect(await office.limits()).toMatchObject({ NORTH: { missing: 'JPY', owed: null, left: null, used: null } });
    });
  });

  describe('EX-03-194: a limit of 1,500.00, and 4 of 10 DESK that are billed came back', () => {
    const some = async (replacement: boolean) => {
      await office.setCredit('NORTH', { credit_limit: 1500 });
      const sold = await office.sold(10, { price: 100 });
      await office.back(sold.delivery, 4, { replacement });
      expect(await office.counts('NORTH')).toBe(1000);
      return sold.order;
    };
    const upTo500 = async () => {
      expect(await confirm(await office.draftOrder('sales', desks(1, 500.01)))).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('1500.01') });
      expect(await confirm(await office.draftOrder('sales', desks(1, 500)))).toMatchObject({ ok: true });
    };

    it('others are to come, and are not counted twice', async () => {
      await some(true);
      await upTo500();
    });

    it('what is not counted twice is what the bill with the latest date asked for, and not the one that was posted last', async () => {
      await office.setCredit('NORTH', { credit_limit: 5000 });
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      const delivery = await office.delivered(order.lines[0], 5);
      await office.billed(order);
      await office.did('sales', 'reopen', order);
      await office.edit('sales', order.lines[0], { price: 80 });
      await office.did('sales', 'confirm', order);
      await office.delivered(order.lines[0], 5, { date: day(-3) });
      const [late] = await office.made(office.bill(order));
      await office.dated(late, day(-3));
      await office.posted(late);
      expect(await office.counts('NORTH')).toBe(900);
      await office.back(delivery, 4, { replacement: true });
      // 900.00 are owed and 4 at 80.00 are to come. The 4 that came back are of the bill of today, at 100.00.
      expect(await office.counts('NORTH')).toBe(820);
    });

    it('nothing is open, so what is owed counts, also when the order is closed', async () => {
      await office.did('sales', 'close', await some(false));
      expect(await office.counts('NORTH')).toBe(1000);
      await upTo500();
    });

    it('nothing is open: an order for 500.00 is confirmed', async () => {
      await some(false);
      await upTo500();
    });

    it('once they are credited, 900.00 more are confirmed', async () => {
      await office.credited(await some(false));
      expect(await office.counts('NORTH')).toBe(600);
      expect(await confirm(await office.draftOrder('sales', desks(9, 100)))).toMatchObject({ ok: true });
    });
  });

  describe('EX-03-195: a cent between the order and the bill, with a tax of 7.25 percent', () => {
    const south = (item: string, quantity: number, price: number) => office.ordered({ with: 'SOUTH', lines: [{ item, quantity, price }] });
    beforeEach(async () => {
      await office.setCredit('SOUTH', { credit_limit: 5000 });
      await office.write('erp_customer', { id: office.idOf('SOUTH'), tax_rate: office.idOf(await office.rate(7.25)) });
    });

    it('goods that were sold without an order are taxed for each movement, and on one bill together', async () => {
      await office.create('masterData', 'erp_sales_price', { item: office.idOf('SCREW'), unit: 'H87', currency: 'USD', price: 1 });
      await office.receive('MAIN', [{ item: 'SCREW', quantity: 2 }]);
      for (let i = 0; i < 2; i++) await office.issue('MAIN', [{ item: 'SCREW', quantity: 1 }], { reason: 'sale', customer: office.idOf('SOUTH') });
      expect(await office.counts('SOUTH')).toBe(2.14);
      const lines = (await office.rows('erp_stock_movement_line', { customer: office.idOf('SOUTH') })).map(({ id }) => id as string);
      const bill = await office.draftSalesBill({ customer: office.idOf('SOUTH'), currency: 'USD', lines: lines.map((movement_line) => ({ movement_line, quantity: 1, price: 1 })) });
      await office.posted(bill);
      expect(await office.counts('SOUTH')).toBe(2.15);
    });

    it('what is taken off has its part of the tax of the bill, and what is open its own', async () => {
      const { id, lines } = await south('DESK', 2, 5);
      const sent = await office.delivered(lines[0], 2, { with: 'SOUTH' });
      await office.billed({ id });
      await office.cameBack('sales', sent, office.some(sent, 1, true));
      expect(await office.counts('SOUTH')).toBe(10.72);
    });

    it('what is to bill and what is open are taxed apart', async () => {
      const { lines } = await south('SCREW', 2, 1);
      await office.delivered(lines[0], 1, { with: 'SOUTH' });
      expect(await office.counts('SOUTH')).toBe(2.14);
    });
  });

  describe('what counts', () => {
    it('a reopened order counts with what is to bill only', async () => {
      await office.setCredit('NORTH', { credit_limit: 0 });
      const order = await office.draftOrder('sales', desks(10, 100));
      expect(await office.approve(order)).toMatchObject({ ok: true });
      await office.did('sales', 'confirm', order);
      await office.delivered(order.lines[0], 3);
      expect(await office.counts('NORTH')).toBe(1000);
      await office.did('sales', 'reopen', order);
      expect(await office.counts('NORTH')).toBe(300);
    });

    it('they are taken off with the tax that the bill asked for them', async () => {
      await office.setCredit('NORTH', { credit_limit: 5000 });
      const vat = office.idOf(await office.rate(19));
      const { lines, id } = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 0.13, tax_rate: vat }, { item: 'DESK', quantity: 1, price: 0.03, tax_rate: vat }] });
      const sent = await office.delivered(lines[0], 10);
      await office.billed({ id });
      // 1.30 and 0.25 tax are owed. Four came back for others: 0.52 and 0.03 are open, with 0.10 tax. Four tenths of the bill, 0.52 and 0.10 tax, are off.
      await office.cameBack('sales', sent, office.some(sent, 4, true));
      expect(await office.counts('NORTH')).toBe(1.58);
    });

    it('what one movement took is taxed together, and another movement by itself', async () => {
      await office.setCredit('NORTH', { credit_limit: 5000 });
      const NORTH = office.idOf('NORTH');
      const taxed = async (tax_rate: string | null) => expect(await office.call('masterData', 'PATCH', `/data/erp_customer/${NORTH}`, { tax_rate })).toMatchObject({ ok: true });
      await taxed(office.idOf(await office.rate(19)));
      for (const item of ['DESK', 'SCREW']) await office.create('masterData', 'erp_sales_price', { item: office.idOf(item), unit: 'H87', currency: 'USD', price: 0.03 });
      await office.receive('MAIN', [{ item: 'DESK', quantity: 7 }, { item: 'SCREW', quantity: 1 }]);
      const sold = { reason: 'sale', customer: NORTH };
      await office.issue('MAIN', [{ item: 'DESK', quantity: 1 }, { item: 'SCREW', quantity: 1 }], sold);
      await office.issue('MAIN', [{ item: 'DESK', quantity: 6 }], sold);
      // 0.06 and 0.01 tax, then 0.18 and 0.03 tax. Line by line, or all in one, it would be 0.29.
      expect(await office.counts('NORTH')).toBe(0.28);
      await taxed(null);
    });

    it('goods that were sold without an order count at the price that Bill gives them, and with nothing if there is none', async () => {
      await office.setCredit('NORTH', { credit_limit: 5000 });
      await office.create('masterData', 'erp_sales_price', { item: office.idOf('DESK'), unit: 'H87', currency: 'USD', price: 30 });
      await office.receive('MAIN', [{ item: 'DESK', quantity: 5 }, { item: 'SCREW', quantity: 100 }]);
      await office.issue('MAIN', [{ item: 'DESK', quantity: 2 }, { item: 'SCREW', quantity: 100 }], { reason: 'sale', customer: office.idOf('NORTH') });
      expect(await office.counts('NORTH')).toBe(60);
    });

    it('EX-03-216: whoever has paid too much has used 0 %', async () => {
      await office.setCredit('NORTH', { credit_limit: 1000 });
      await office.desk.owes({ amount: 450 });
      await office.desk.paid({ amount: 700 });
      expect(await office.limits()).toMatchObject({ NORTH: { owed: '-250.00', limit: '1000.00', left: '1250.00', used: '0 %' } });
    });

    it('for a customer on hold a missing exchange rate is no matter', async () => {
      await office.confirmed('sales', { ...desks(1, 5000), currency: 'JPY' });
      await office.setCredit('NORTH', { credit_limit: 1000, on_hold: true });
      expect(await confirm(await office.draftOrder('sales', desks(1, 1)))).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('is on hold') });
    });

    it('zero is no credit, and an empty limit is none', async () => {
      await office.setCredit('NORTH', { credit_limit: 0 });
      const order = await office.draftOrder('sales', desks(1, 0.01));
      expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
      await office.setCredit('NORTH', { credit_limit: null });
      expect(await confirm(order)).toMatchObject({ ok: true });
      expect(await office.limits()).toEqual({});
    });
  });

  describe('Approve Credit', () => {
    beforeEach(() => office.setCredit('NORTH', { credit_limit: 100 }));

    it('holds until a later Confirm has a higher total', async () => {
      const order = await office.draftOrder('sales', desks(5, 100));
      await office.approve(order);
      await office.did('sales', 'confirm', order);
      const again = async (quantity: number) => {
        await office.did('sales', 'reopen', order);
        await office.edit('sales', order.lines[0], { quantity });
        return confirm(order);
      };
      expect(await again(4)).toMatchObject({ ok: true });
      expect(await again(5)).toMatchObject({ ok: true });
      expect(await stateOf(order)).toMatchObject({ approved: 500 });
      expect(await again(6)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
      await office.setCredit('NORTH', { credit_limit: 600 });
      expect(await confirm(order)).toMatchObject({ ok: true });
      expect(await stateOf(order)).toEqual({ status: 'confirmed', ...NOT_APPROVED });
    });

    it('goes when the draft gets another customer or currency, and stays with any other change', async () => {
      // The currency of an order that has lines cannot change.
      const [first, second] = [await office.draftOrder('sales', desks(5, 100)), await office.draftOrder('sales', { with: 'NORTH', lines: [] })];
      for (const order of [first, second]) await office.approve(order);
      const edit = ({ id }: { id: string }, values: Record<string, unknown>) => office.call('sales', 'PATCH', `/data/erp_sales_order/${id}`, values);
      expect(await edit(first, { note: 'Ring twice' })).toMatchObject({ ok: true });
      expect(await stateOf(first)).toMatchObject({ approved: 500 });
      expect(await edit(first, { customer: office.idOf('SOUTH') })).toMatchObject({ ok: true });
      expect(await stateOf(first)).toEqual({ status: 'draft', ...NOT_APPROVED });
      expect(await stateOf(second)).toMatchObject({ approved: 0 });
      expect(await edit(second, { currency: 'EUR' })).toMatchObject({ ok: true });
      expect(await stateOf(second)).toEqual({ status: 'draft', ...NOT_APPROVED });
    });

    describe('EX-03-196: of a draft from before there was tax', () => {
      const before = async () => {
        for (const customer of ['NORTH', 'SOUTH']) await office.setCredit(customer, { credit_limit: 500 });
        const order = await office.draftOrder('sales', desks(10, 100));
        await office.write('erp_sales_order', { id: order.id, tax: null, total_with_tax: null, taxed_by_rate: null });
        await office.write('erp_customer', { id: office.idOf('NORTH'), tax_rate: office.idOf(await office.rate(20)) });
        expect(await office.approve(order)).toMatchObject({ ok: true });
        expect(await stateOf(order)).toMatchObject({ approved: 1200 });
        return order;
      };

      it('is for the total with tax that Confirm gives the order', async () => {
        const order = await before();
        expect(await confirm(order)).toMatchObject({ ok: true });
        expect(Number((await office.head('sales', order)).total_with_tax)).toBe(1200);
      });

      it('is too little once the price is higher', async () => {
        const order = await before();
        await office.edit('sales', order.lines[0], { price: 110 });
        expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('1320.00') });
      });

      it('was for that customer', async () => {
        const order = await before();
        expect(await office.call('sales', 'PATCH', `/data/erp_sales_order/${order.id}`, { customer: office.idOf('SOUTH') })).toMatchObject({ ok: true });
        expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('South') });
      });
    });

    describe('goods that are billed count at the price of their bill', () => {
      const line = (order: { id: string }, item: string, quantity: number, price: number, others: Record<string, unknown> = {}) =>
        office.create('sales', 'erp_sales_order_line', { sales_order: order.id, item: office.idOf(item), warehouse: office.idOf('MAIN'), quantity, price, ...others });
      /** Approved, confirmed, and so much of its first line delivered and billed. */
      const billed = async (lines: { item: string; quantity: number; price: number; [more: string]: unknown }[], delivered: number) => {
        const order = await office.draftOrder('sales', { with: 'NORTH', lines });
        expect(await office.approve(order)).toMatchObject({ ok: true });
        await office.did('sales', 'confirm', order);
        const delivery = await office.delivered(order.lines[0], delivered);
        const bill = await office.billed(order);
        return { ...order, delivery, bill };
      };
      const reopen = (order: { id: string }) => office.did('sales', 'reopen', order);
      const approved = async (order: { id: string }) => {
        expect(await office.approve(order)).toMatchObject({ ok: true });
        return (await stateOf(order)).approved;
      };

      it('EX-03-214: an approval that is used up is not there for new goods', async () => {
        const order = await billed([{ item: 'DESK', quantity: 5, price: 100 }], 5);
        expect(await stateOf(order)).toMatchObject({ approved: 500 });
        await reopen(order);
        await office.edit('sales', order.lines[0], { price: 0.01 });
        await line(order, 'DESK', 4, 120);
        expect(Number((await office.head('sales', order)).total_with_tax)).toBe(480.05);
        expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('would owe 980.00 USD') });
        expect(await approved(order)).toBe(980);
        expect(await confirm(order)).toMatchObject({ ok: true });
        // It is for the same total once the order is confirmed.
        expect(await approved(order)).toBe(980);
      });

      it('EX-03-214: only the price is changed, and confirmed', async () => {
        const order = await billed([{ item: 'DESK', quantity: 5, price: 100 }], 5);
        await reopen(order);
        await office.edit('sales', order.lines[0], { price: 90 });
        expect(await confirm(order)).toMatchObject({ ok: true });
        expect(await approved(order)).toBe(500);
      });

      it('EX-03-214: 2 of 5 are billed and only a date is changed, and it is confirmed', async () => {
        const order = await billed([{ item: 'DESK', quantity: 5, price: 100 }], 2);
        await reopen(order);
        await office.edit('sales', order.lines[0], { promised_on: day(9) });
        expect(await confirm(order)).toMatchObject({ ok: true });
        expect(await approved(order)).toBe(500);
      });

      const gallons = () => billed([{ item: 'OIL', quantity: 1000, unit: 'GLL', price: 7 }], 2000);
      it('EX-03-219: ordered in gallons and billed in litres, for less a gallon and with new goods', async () => {
        const order = await gallons();
        expect(await office.lines(order.bill)).toEqual([[2000, 'LTR', 1.84921, 3698.42]]);
        await reopen(order);
        await office.edit('sales', order.lines[0], { price: 2 });
        await line(order, 'DESK', 50, 100);
        expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
        expect(await approved(order)).toBe(9641.73);
      });

      it('EX-03-219: only a date is changed, and Bill would give the same price as before', async () => {
        const order = await gallons();
        await reopen(order);
        await office.edit('sales', order.lines[0], { promised_on: day(9) });
        expect(await confirm(order)).toMatchObject({ ok: true });
        expect(await approved(order)).toBe(7000);
      });

      it('EX-03-220: half a cent is rounded once for the line', async () => {
        await office.setCredit('NORTH', { credit_limit: 0.1 });
        const order = await billed([{ item: 'SCREW', quantity: 2, price: 0.117 }], 1);
        expect(await stateOf(order)).toMatchObject({ approved: 0.23 });
        await reopen(order);
        await office.edit('sales', order.lines[0], { price: 0.115 });
        expect(await confirm(order)).toMatchObject({ ok: true });
        expect(await approved(order)).toBe(0.23);
      });

      it('with the discount of the bill too', async () => {
        const order = await billed([{ item: 'DESK', quantity: 5, price: 100 }], 5);
        await reopen(order);
        await office.edit('sales', order.lines[0], { discount: 50 });
        await line(order, 'DESK', 2, 100);
        // The order says 250.00 and 200.00.
        expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
        expect(await approved(order)).toBe(700);
      });

      // A rate that is in use keeps its percentage. Only an order from before there was tax gets another one than what was billed for it, which was settled outside.
      it.each([[5, 600], [2, 570]])('and the percentage of its tax, also when that is on a part of the line only: %d of 5', async (delivered, counts) => {
        const taxed = async (percentage: number) => office.write('erp_customer', { id: office.idOf('NORTH'), tax_rate: office.idOf(await office.rate(percentage)) });
        const order = await office.confirmed('sales', { ...desks(5, 20), with: 'NORTH' });
        await office.write('erp_sales_order', { id: order.id, tax: null, total_with_tax: null, taxed_by_rate: null });
        await office.write('erp_sales_order_line', { id: order.lines[0], price: 100, confirmed_price: 100 });
        await office.delivered(order.lines[0], delivered);
        await taxed(20);
        const [settled] = await office.made(office.settle(order.lines));
        await office.posted(settled, 'accountsManager');
        await taxed(10);
        await reopen(order);
        await office.edit('sales', order.lines[0], { price: 100 });
        // Those that are settled at 100.00 with 20.00 each, and the rest with 10.00.
        expect(await approved(order)).toBe(counts);
        expect(await confirm(order)).toMatchObject({ ok: true });
        expect(Number((await office.head('sales', order)).total_with_tax)).toBe(550);
      });

      it('the cent of a line with goods at two percentages is on the rest', async () => {
        const taxed = async (percentage: number) => office.write('erp_customer', { id: office.idOf('NORTH'), tax_rate: office.idOf(await office.rate(percentage)) });
        const order = await office.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 2, price: 0.015 }] });
        await office.write('erp_sales_order', { id: order.id, tax: null, total_with_tax: null, taxed_by_rate: null });
        await office.delivered(order.lines[0], 1);
        await taxed(100);
        const [settled] = await office.made(office.settle(order.lines));
        await office.posted(settled, 'accountsManager');
        await taxed(10);
        await reopen(order);
        // Two at 0.015 are 0.03. The one that was settled is 0.02 of it with 0.02 tax, and the other one 0.01 with none.
        expect(await approved(order)).toBe(0.05);
      });

      it('what was credited is billed no more, and is worth what the order says', async () => {
        const order = await billed([{ item: 'DESK', quantity: 5, price: 100 }], 5);
        await office.back(order.delivery, 2, { replacement: false });
        await office.credited(order);
        await reopen(order);
        await office.edit('sales', order.lines[0], { price: 1 });
        const added = await line(order, 'DESK', 1, 199);
        // Three at 100.00, two at 1.00, and 199.00.
        expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
        await office.edit('sales', added.id, { price: 198 });
        expect(await confirm(order)).toMatchObject({ ok: true });
      });

      it('a credit of the price only leaves the goods billed', async () => {
        const order = await billed([{ item: 'DESK', quantity: 5, price: 100 }], 5);
        await office.posted(await office.draftCredit(order.bill, [{ quantity: 2, price: 10 }]));
        await reopen(order);
        await office.edit('sales', order.lines[0], { price: 1 });
        const added = await line(order, 'DESK', 1, 1);
        // Five at 100.00, and 1.00.
        expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
        await office.edit('sales', added.id, { price: 0 });
        expect(await confirm(order)).toMatchObject({ ok: true });
      });

      it('only a bill that is in force counts: not a draft, not one that was reversed, and not its reversal', async () => {
        const order = await billed([{ item: 'DESK', quantity: 5, price: 100 }], 5);
        expect(await office.reverseBill(order.bill)).toMatchObject({ ok: true });
        await office.made(office.bill(order));
        await reopen(order);
        await office.edit('sales', order.lines[0], { price: 1 });
        await line(order, 'DESK', 4, 120);
        expect(await approved(order)).toBe(485);
      });

      it('one bill is in force and another one was reversed: only the first counts', async () => {
        const order = await billed([{ item: 'DESK', quantity: 5, price: 100 }], 2);
        await office.delivered(order.lines[0], 3);
        expect(await office.reverseBill(await office.billed(order))).toMatchObject({ ok: true });
        await reopen(order);
        await office.edit('sales', order.lines[0], { price: 1 });
        // Two at 100.00 and three at 1.00.
        expect(await approved(order)).toBe(203);
      });

      it('a dearer price counts as the order has it', async () => {
        const order = await billed([{ item: 'DESK', quantity: 5, price: 100 }], 5);
        await reopen(order);
        await office.edit('sales', order.lines[0], { price: 110 });
        expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
        expect(await approved(order)).toBe(550);
      });
    });

    describe('Take Approval Back', () => {
      it('EX-03-215: from then on nobody approved the order', async () => {
        await office.setCredit('NORTH', { credit_limit: 100, on_hold: true });
        const order = await office.draftOrder('sales', desks(5, 100));
        const refused = await confirm(order);
        expect(refused).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('North is on hold') });
        expect(refused.message).not.toMatch(/500|limit/);
        expect(await office.approve(order)).toMatchObject({ ok: true });
        await office.did('sales', 'confirm', order);
        await office.delivered(order.lines[0], 2);
        const rest = await office.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 3 }] });
        await office.desks(3);

        expect(await office.takeBack(order)).toMatchObject({ ok: true });
        expect(await stateOf(order)).toEqual({ status: 'confirmed', ...NOT_APPROVED });
        expect((await office.line('sales', order.lines[0])).delivered).toBe(2);
        expect(await office.postGoods('sales', rest)).toMatchObject({ code: 'CUSTOMER_ON_HOLD' });
        await office.setCredit('NORTH', { on_hold: false });
        expect(await office.postGoods('sales', rest)).toMatchObject({ ok: true });
        await office.did('sales', 'reopen', order);
        expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('500.00 USD') });
      });

      it('from a closed order too, so that it does not come back when somebody reopens it', async () => {
        const order = await office.draftOrder('sales', desks(5, 100));
        await office.approve(order);
        await office.did('sales', 'confirm', order);
        await office.delivered(order.lines[0], 2);
        await office.did('sales', 'close', order);
        await office.setCredit('NORTH', { on_hold: true });
        expect(await stateOf(order)).toMatchObject({ status: 'closed', approved: 500 });
        expect(await office.takeBack(order)).toMatchObject({ ok: true });
        expect(await stateOf(order)).toEqual({ status: 'closed', ...NOT_APPROVED });
        await office.did('sales', 'reopen', order);
        expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('is on hold') });
      });

      it('EX-03-284: on an order that is cancelled neither button works, and on a closed one only this', async () => {
        await office.setCredit('NORTH', { credit_limit: null, on_hold: false });
        const [A, B] = [await office.confirmed('sales', desks(5, 100)), await office.confirmed('sales', desks(3, 100))];
        for (const order of [A, B]) expect(await office.approve(order)).toMatchObject({ ok: true });
        await office.did('sales', 'cancel', A);
        await office.did('sales', 'close', B);

        expect(await office.takeBack(A)).toMatchObject({ ok: false, status: 409, code: 'ORDER_IS_CANCELLED' });
        expect(await office.takeBack(B)).toMatchObject({ ok: true });
        expect(await office.approve(A)).toMatchObject({ ok: false, status: 409, code: 'ORDER_IS_CANCELLED' });
        expect(await office.approve(B)).toMatchObject({ ok: false, status: 409, code: 'ORDER_IS_CLOSED', message: expect.stringContaining('Reopen it first') });
        expect([await stateOf(A), await stateOf(B)]).toEqual([{ status: 'cancelled', approved: 500, by: true, at: true }, { status: 'closed', ...NOT_APPROVED }]);
      });

      it('EX-03-217: is for the accounts manager alone', async () => {
        const order = await office.draftOrder('sales', desks(5, 100));
        await office.approve(order);
        for (const role of ['sales', 'accounts'] as const) expect(await office.takeBack(order, role), role).toMatchObject({ ok: false, status: 403 });
        expect(await stateOf(order)).toMatchObject({ approved: 500 });
        expect(await office.takeBack(order)).toMatchObject({ ok: true });
        expect(await confirm(order)).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
      });

      it('says so when there is nothing to take back, and when the order is over', async () => {
        const order = await office.confirmed('sales', { ...desks(1, 1), with: 'SOUTH' });
        expect(await office.takeBack(order)).toMatchObject({ ok: false, status: 409, code: 'CREDIT_NOT_APPROVED', message: expect.stringContaining(order.number) });
        expect(await office.approve(order)).toMatchObject({ ok: true });
        await office.did('sales', 'cancel', order);
        expect(await office.takeBack(order)).toMatchObject({ code: 'ORDER_IS_CANCELLED' });
      });
    });

    it('is written by the button only, and refused on an order that is over', async () => {
      const order = await office.draftOrder('sales', desks(5, 100));
      await office.call('sales', 'PATCH', `/data/erp_sales_order/${order.id}`, { credit_approved_total: 9999 });
      expect(await stateOf(order)).toMatchObject({ approved: null });
      expect(await office.approve(order, 'sales')).toMatchObject({ ok: false, status: 403 });
      const closed = await office.confirmed('sales', { ...desks(1, 1), with: 'SOUTH' });
      await office.did('sales', 'cancel', closed);
      expect(await office.approve(closed)).toMatchObject({ code: 'ORDER_IS_CANCELLED' });
    });
  });

  describe('a customer on hold', () => {
    it('gets nothing that is sold without an order, and may still bring goods back', async () => {
      const order = await office.confirmed('sales', desks(5, 100));
      const sent = await office.delivered(order.lines[0], 5);
      await office.desks(5);
      await office.setCredit('NORTH', { on_hold: true });
      const issue = await office.draft({ type: 'issue', from: 'MAIN', reason: 'sale', customer: office.idOf('NORTH'), lines: [{ item: 'DESK', quantity: 1 }] });
      expect(await office.post(issue.id)).toMatchObject({ code: 'CUSTOMER_ON_HOLD', message: expect.stringContaining('North is on hold') });
      await office.cameBack('sales', sent, office.some(sent, 2));
      const back = await office.draft({ type: 'receipt', to: 'MAIN', reason: 'returned_by_customer', customer: office.idOf('NORTH'), lines: [{ item: 'DESK', quantity: 1 }] });
      expect(await office.post(back.id)).toMatchObject({ ok: true });
      await office.setCredit('NORTH', { on_hold: false });
      expect(await office.post(issue.id)).toMatchObject({ ok: true });
    });

    it('is served by Reserve all the same', async () => {
      const order = await office.confirmed('sales', desks(5, 100));
      await office.setCredit('NORTH', { on_hold: true });
      await office.desks(5);
      await office.did('sales', 'reserve', order);
      expect((await office.line('sales', order.lines[0])).reserved).toBe(5);
    });
  });
});
