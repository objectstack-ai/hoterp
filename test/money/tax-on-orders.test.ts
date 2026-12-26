import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { confirming } from '../orders/confirming/acts';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';

/** Tax, payment terms and deposit on orders: rules 53, 54 and 61 of docs/stages/03/design.md, and *Upgrading* there. */
const SIDES = [
  { side: 'sales', by: 'sales', party: 'customer', one: 'NORTH', other: 'SOUTH' },
  { side: 'purchase', by: 'purchasing', party: 'supplier', one: 'MILL', other: 'PAINTCO' },
] as const;
type Side = (typeof SIDES)[number]['side'];

describe('An order', () => {
  let office: AccountsOffice;
  let acts: ReturnType<typeof confirming>;
  beforeAll(async () => {
    office = await openAccountsOffice();
    acts = confirming(office);
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());

  const figure = (value: unknown) => (value == null ? null : Number(value));
  const sums = async (side: Side, id: string) => {
    const { total, tax, total_with_tax } = await acts.head(side, { id });
    return [total, tax, total_with_tax].map(figure);
  };
  /** The rates of its lines, by the name they were made with. */
  const rates = async (side: Side, id: string) => {
    const names = new Map((await office.rows('erp_tax_rate', {})).map((row) => [row.id, row.name]));
    return (await office.rows(`erp_${side}_order_line`, { [`${side}_order`]: id })).sort((a, b) => a.line_number - b.line_number).map((line) => (line.tax_rate ? names.get(line.tax_rate) : null));
  };
  const give = (code: string, values: Record<string, unknown>) => office.write({ NORTH: 'erp_customer', SOUTH: 'erp_customer', MILL: 'erp_supplier', PAINTCO: 'erp_supplier' }[code] ?? 'erp_item', { id: office.idOf(code), ...values });
  const patch = (by: 'sales' | 'purchasing' | 'accountsManager' | 'masterData', object: string, id: string, values: Record<string, unknown>) => office.call(by, 'PATCH', `/data/${object}/${id}`, values);
  /** As an order was stored before orders had tax. */
  const asBefore = (side: Side, id: string) => office.write(`erp_${side}_order`, { id, tax: null, total_with_tax: null, taxed_by_rate: null, payment_terms: null });

  describe.each(SIDES)('of $side', ({ side, by, party, one, other }) => {
    const object = `erp_${side}_order`;
    const lineObject = `${object}_line`;
    const draft = (lines: Parameters<AccountsOffice['draftOrder']>[1]['lines'], others = {}) => office.draftOrder(side, { with: one, lines, ...others });

    it('EX-03-07: has the tax of each rate, on the sum of its lines', async () => {
      const [quarter, twenty] = [office.idOf(await office.rate(7.25)), office.idOf(await office.rate(20))];
      const small = { item: 'DESK', quantity: 1, price: 0.99, tax_rate: quarter };
      const { id, lines } = await draft([small, small, small, { item: 'DESK', quantity: 1, price: 10, tax_rate: twenty }]);
      expect(await sums(side, id)).toEqual([12.97, 2.22, 15.19]);
      // It follows every change of a line.
      await acts.edit(side, lines[0], { tax_rate: null });
      expect(await sums(side, id)).toEqual([12.97, 2.14, 15.11]);
      await acts.edit(side, lines[3], { quantity: 2 });
      expect(await sums(side, id)).toEqual([22.97, 4.14, 27.11]);
      expect(await office.call(by, 'DELETE', `/data/${lineObject}/${lines[3]}`)).toMatchObject({ ok: true });
      expect(await sums(side, id)).toEqual([2.97, 0.14, 3.11]);
      await acts.did(side, 'confirm', { id });
      expect(await sums(side, id)).toEqual([2.97, 0.14, 3.11]);
    });

    it('EX-03-08 and EX-03-09: the discount is taken off before the amount is rounded, and yen have no decimals', async () => {
      const [twenty, ten] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(10))];
      expect(await sums(side, (await draft([{ item: 'DESK', quantity: 3, price: 33.335, discount: 10, tax_rate: twenty }])).id)).toEqual([90, 18, 108]);
      expect(await sums(side, (await draft([{ item: 'DESK', quantity: 3, price: 333.5, tax_rate: ten }], { currency: 'JPY' })).id)).toEqual([1001, 100, 1101]);
    });

    it('takes the rate of the customer or supplier, then that of the item, and one that is emptied stays empty', async () => {
      const [twenty, quarter] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(7.25))];
      await give('DESK', { tax_rate: quarter });
      const { id, lines } = await draft([{ item: 'DESK', quantity: 1, price: 100 }, { item: 'SCREW', quantity: 1, price: 100 }, { item: 'DESK', quantity: 1, price: 100, tax_rate: twenty }]);
      expect(await rates(side, id)).toEqual(['7.25 percent', null, '20 percent']);
      expect(await sums(side, id)).toEqual([300, 27.25, 327.25]);
      // Another item: anew, unless a rate is entered with it. A form sends the old one along.
      await acts.edit(side, lines[0], { item: office.idOf('SCREW'), price: 99, tax_rate: quarter });
      await acts.edit(side, lines[1], { item: office.idOf('DESK'), price: 101, tax_rate: twenty });
      expect(await rates(side, id)).toEqual([null, '20 percent', '20 percent']);
      await acts.edit(side, lines[1], { tax_rate: null });
      await acts.edit(side, lines[1], { quantity: 2 });
      expect(await rates(side, id)).toEqual([null, null, '20 percent']);
      await give(one, { tax_rate: twenty });
      const { id: later } = await draft([{ item: 'DESK', quantity: 1, price: 100 }]);
      expect(await rates(side, later)).toEqual(['20 percent']);
      // Confirm looks for none: the lines without one have none for a reason.
      await acts.did(side, 'confirm', { id });
      expect(await rates(side, id)).toEqual([null, null, '20 percent']);
      expect(await sums(side, id)).toEqual([401, 20, 421]);
    });

    it('EX-03-145: gives every line a rate anew when a draft gets another customer or supplier, and keeps the prices', async () => {
      const [twenty, quarter] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(7.25))];
      await give(one, { tax_rate: twenty });
      await give('DESK', { tax_rate: quarter });
      const { id, lines } = await draft([{ item: 'DESK', quantity: 10, price: 180 }]);
      expect(await sums(side, id)).toEqual([1800, 360, 2160]);
      expect(await patch(by, object, id, { [party]: office.idOf(other) })).toMatchObject({ ok: true });
      expect(await sums(side, id)).toEqual([1800, 130.5, 1930.5]);
      expect(await rates(side, id)).toEqual(['7.25 percent']);
      await acts.edit(side, lines[0], { tax_rate: null });
      expect(await sums(side, id)).toEqual([1800, 0, 1800]);
      expect(Number((await office.rows(lineObject, { id: lines[0] }))[0].price)).toBe(180);
    });

    it('leaves the units of its lines alone when the customer or supplier changes there and back', async () => {
      const [twenty, five] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(5))];
      await give(one, { tax_rate: twenty });
      await give(other, { tax_rate: five });
      const box = { item: 'SCREW', unit: 'XBX', quantity: 3, price: 7 };
      const { id, lines } = await draft([box, { item: 'SCREW', quantity: 5, price: 0.05 }, box]);
      const units = async () => (await office.rows(lineObject, { [object.slice(4)]: id })).sort((a, b) => a.line_number - b.line_number)
        .map(({ unit, quantity, base_unit, price }) => [unit, Number(quantity), base_unit, Number(price)]);
      const before = await units();
      expect(before.map(([unit]) => unit)).toEqual(['XBX', 'H87', 'XBX']);
      const goesTo = async (code: string, percent: string) => {
        expect(await patch(by, object, id, { [party]: office.idOf(code) })).toMatchObject({ ok: true });
        expect(await units()).toEqual(before);
        expect(await rates(side, id)).toEqual(Array(before.length).fill(percent));
      };
      await goesTo(other, '5 percent');
      for (const line of lines) await acts.edit(side, line, { tax_rate: twenty });
      await goesTo(one, '20 percent'); // no rate changes, so no line is written
      await goesTo(other, '5 percent');
      await goesTo(one, '20 percent');
      // One line came later than the others.
      await office.create(by, lineObject, { [object.slice(4)]: id, item: office.idOf('DESK'), warehouse: office.idOf('MAIN'), quantity: 1, price: 10 });
      before.push(['H87', 1, 'H87', 10]);
      await goesTo(other, '5 percent');
      await acts.did(side, 'confirm', { id });
      expect(await units()).toEqual(before);
      expect(await sums(side, id)).toEqual([52.25, 2.61, 54.86]);
    });

    it('EX-03-146: takes a percentage that is changed, until the order is confirmed', async () => {
      const twenty = office.idOf(await office.rate(20));
      const { id } = await draft([{ item: 'DESK', quantity: 10, price: 180, tax_rate: twenty }]);
      expect(await patch('accountsManager', 'erp_tax_rate', twenty, { percentage: 19 })).toMatchObject({ ok: true });
      await acts.did(side, 'confirm', { id });
      expect(await sums(side, id)).toEqual([1800, 342, 2142]);
      expect(await patch('accountsManager', 'erp_tax_rate', twenty, { percentage: 20 })).toMatchObject({ status: 409, message: expect.stringContaining('20 percent is on a posted bill or a confirmed order') });
    });

    it('also takes it when the draft itself is saved', async () => {
      const twenty = office.idOf(await office.rate(20));
      const { id } = await draft([{ item: 'DESK', quantity: 10, price: 180, tax_rate: twenty }]);
      await patch('accountsManager', 'erp_tax_rate', twenty, { percentage: 19 });
      expect(await patch(by, object, id, { note: 'Please call' })).toMatchObject({ ok: true });
      expect(await sums(side, id)).toEqual([1800, 342, 2142]);
    });

    it('takes the payment terms of the customer or supplier, which may be emptied', async () => {
      const [month, week] = [office.idOf(await office.terms('30 days', 30)), office.idOf(await office.terms('7 days', 7))];
      await give(one, { payment_terms: month });
      await give(other, { payment_terms: week });
      const termsOf = async (id: string) => (await acts.head(side, { id })).payment_terms ?? null;
      const { id } = await draft([{ item: 'DESK', quantity: 1 }]);
      expect(await termsOf(id)).toBe(month);
      await patch(by, object, id, { [party]: office.idOf(other), payment_terms: month }); // a form sends every field
      expect(await termsOf(id)).toBe(week);
      await patch(by, object, id, { payment_terms: null });
      await patch(by, object, id, { note: 'Please call' });
      await acts.did(side, 'confirm', { id });
      expect(await termsOf(id)).toBe(null);
      // An order without terms has those of the customer or supplier, and a copy says so.
      const { data: copy } = await acts.did(side, 'copy', { id });
      expect(await termsOf(copy.id)).toBe(week);
      expect(await termsOf((await draft([], { payment_terms: week })).id)).toBe(week);
    });

    it('is copied with its tax rates, also with none', async () => {
      const [twenty, quarter] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(7.25))];
      const { id, lines } = await draft([{ item: 'DESK', quantity: 10, price: 180, tax_rate: twenty }, { item: 'DESK', quantity: 1, price: 10 }]);
      await give(one, { tax_rate: quarter });
      const copied = async () => (await acts.did(side, 'copy', { id })).data.id as string;
      const copy = await copied();
      expect(await rates(side, copy)).toEqual(['20 percent', null]);
      expect(await sums(side, copy)).toEqual([1810, 360, 2170]);
      // A rate that is inactive by now does not go to a new order.
      expect(await patch('accountsManager', 'erp_tax_rate', twenty, { active: false })).toMatchObject({ ok: true });
      expect(await rates(side, await copied())).toEqual(['7.25 percent', null]);
      // Of an order from before, a line without one gets that of a new line.
      await office.write(lineObject, { id: lines[0], tax_rate: null });
      await asBefore(side, id);
      const second = await copied();
      expect(await rates(side, second)).toEqual(['7.25 percent', '7.25 percent']);
      expect(await sums(side, second)).toEqual([1810, 131.23, 1941.23]);
    });

    it('EX-03-109: from before has no tax until it is confirmed again', async () => {
      const [twenty, month] = [office.idOf(await office.rate(20)), office.idOf(await office.terms('30 days', 30))];
      const { id, lines } = await draft([{ item: 'DESK', quantity: 10, price: 180 }]);
      await acts.did(side, 'confirm', { id });
      await asBefore(side, id);
      await give(one, { tax_rate: twenty, payment_terms: month });
      await acts.did(side, 'reopen', { id });
      // Nobody's change gives it tax before that.
      await acts.edit(side, lines[0], { quantity: 11 });
      await patch(by, object, id, { note: 'One more' });
      expect(await sums(side, id)).toEqual([1980, null, null]);
      await acts.edit(side, lines[0], { quantity: 10 });
      await acts.did(side, 'confirm', { id });
      expect(await rates(side, id)).toEqual(['20 percent']);
      expect(await sums(side, id)).toEqual([1800, 360, 2160]);
      expect((await acts.head(side, { id })).payment_terms).toBe(month);
    });

    it('keeps the tax rate of a line that is billed, as long as it is', async () => {
      const [twenty, quarter] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(7.25))];
      const { id, lines: [line], number } = await draft([{ item: 'DESK', quantity: 10, price: 180, tax_rate: twenty }]);
      await acts.did(side, 'confirm', { id });
      await office.write(lineObject, { id: line, billed_quantity: 4 });
      await acts.did(side, 'reopen', { id });
      expect(await patch(by, lineObject, line, { tax_rate: quarter })).toMatchObject({ status: 409, message: `Line 1 of ${number} is on a posted bill, so its tax rate stays. Credit the bill first.` });
      expect(await patch(by, lineObject, line, { price: 200, tax_rate: twenty })).toMatchObject({ ok: true });
      await office.write(lineObject, { id: line, billed_quantity: 0 });
      expect(await patch(by, lineObject, line, { tax_rate: quarter })).toMatchObject({ ok: true });
      expect(await sums(side, id)).toEqual([2000, 145, 2145]);
    });

    it('from before: a line of which something is billed gets its first rate, and keeps the one it has', async () => {
      const [twenty, quarter] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(7.25))];
      const { id, lines: [line], number } = await draft([{ item: 'DESK', quantity: 10, price: 180 }]);
      const nothingKept = () => office.write(lineObject, { id: line, confirmed_quantity: null, confirmed_unit: null, confirmed_price: null, confirmed_discount: null, confirmed_tax_rate: null });
      await acts.did(side, 'confirm', { id });
      await asBefore(side, id);
      await nothingKept();
      // What counts as billed was settled outside.
      await office.write(lineObject, { id: line, billed_quantity: 4 });
      await acts.did(side, 'reopen', { id });
      expect(await patch(by, lineObject, line, { tax_rate: quarter })).toMatchObject({ ok: true });
      expect(await patch(by, lineObject, line, { tax_rate: twenty })).toMatchObject({ ok: true });
      await acts.did(side, 'confirm', { id });
      expect(await sums(side, id)).toEqual([1800, 360, 2160]);

      // The order has tax now, so the rate stays, also where the last Confirm was before a line kept what was confirmed.
      const stays = { status: 409, message: `Line 1 of ${number} is on a posted bill, so its tax rate stays. Credit the bill first.` };
      await acts.did(side, 'reopen', { id });
      for (const keep of [async () => {}, nothingKept]) {
        await keep();
        for (const tax_rate of [quarter, null]) expect(await patch(by, lineObject, line, { tax_rate })).toMatchObject(stays);
      }
      expect(await rates(side, id)).toEqual(['20 percent']);
      expect(await sums(side, id)).toEqual([1800, 360, 2160]);
    });

    it('is not confirmed with another rate on a line that was billed since the rate was entered', async () => {
      const [twenty, quarter] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(7.25))];
      const { id, lines: [taxed, bare], number } = await draft([{ item: 'DESK', quantity: 10, price: 180, tax_rate: twenty }, { item: 'DESK', quantity: 1, price: 100 }]);
      await acts.did(side, 'confirm', { id });
      await acts.did(side, 'reopen', { id });
      for (const line of [taxed, bare]) expect(await patch(by, lineObject, line, { tax_rate: quarter })).toMatchObject({ ok: true });
      for (const line of [taxed, bare]) await office.write(lineObject, { id: line, billed_quantity: 1 });

      const refused = async (message: string) => expect(await acts.act(side, 'confirm', { id })).toMatchObject({ status: 409, code: 'LINE_KEEPS_TAX_RATE', message: `${number} was not confirmed. ${message}` });
      await refused('Line 1 is on a posted bill with the tax rate 20 percent: choose that rate again, or credit the bill first.');
      expect(await patch(by, lineObject, taxed, { tax_rate: null })).toMatchObject({ status: 409, message: `Line 1 of ${number} is on a posted bill, so its tax rate stays. Credit the bill first.` });
      // Also when nobody may choose it any more.
      await office.write('erp_tax_rate', { id: twenty, active: false });
      expect(await patch(by, lineObject, taxed, { tax_rate: twenty })).toMatchObject({ ok: true });
      await office.write('erp_tax_rate', { id: twenty, active: true });
      await refused('Line 2 is on a posted bill without a tax rate: empty the tax rate, or credit the bill first.');
      expect(await patch(by, lineObject, bare, { tax_rate: null })).toMatchObject({ ok: true });
      await acts.did(side, 'confirm', { id });
      expect(await sums(side, id)).toEqual([1900, 360, 2260]);

      // Once the bill is credited, any rate will do.
      await acts.did(side, 'reopen', { id });
      await office.write(lineObject, { id: taxed, billed_quantity: 0 });
      expect(await patch(by, lineObject, taxed, { tax_rate: quarter })).toMatchObject({ ok: true });
      await acts.did(side, 'confirm', { id });
      expect(await sums(side, id)).toEqual([1900, 130.5, 2030.5]);
    });

    it('has the right tax when its lines come from a file', async () => {
      const [twenty, quarter] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(7.25))];
      await give(one, { tax_rate: quarter });
      const { id, number } = await draft([{ item: 'DESK', quantity: 1, price: 10, tax_rate: twenty }]);
      const csv = `Order,Item,Quantity,Price\n${`${number},DESK,1,0.99\n`.repeat(5)}`;
      expect((await office.call(by, 'POST', `/data/${lineObject}/import`, { format: 'csv', csv, mappingName: `${lineObject}_spreadsheet` })).data).toMatchObject({ created: 5 });
      expect(await rates(side, id)).toEqual(['20 percent', ...Array(5).fill('7.25 percent')]);
      expect(await sums(side, id)).toEqual([14.95, 2.36, 17.31]); // 2.00, and 0.36 (0.358875) on 4.95
    });

    it('has the right sums when a file changes a line that is there', async () => {
      const [twenty, quarter] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(7.25))];
      const at = (price: number, tax_rate: string) => ({ item: 'DESK', quantity: 1, price, tax_rate });
      const { id, lines } = await draft([at(10, twenty), at(100, quarter), at(50, twenty)]);
      const load = async (...rows: Record<string, unknown>[]) => {
        const records = rows.map((row) => ({ [object.slice(4)]: id, item: office.idOf('DESK'), warehouse: office.idOf('MAIN'), quantity: 1, ...row }));
        const { data } = await office.call(by, 'POST', `/data/${lineObject}/import`, { format: 'json', rows: records, writeMode: 'upsert', matchFields: ['id'] });
        expect(data.results.filter((row: any) => !row.ok)).toEqual([]);
      };
      // Beside new ones, before and after them.
      await load({ price: 1, tax_rate: twenty }, { id: lines[0], price: 30, tax_rate: twenty }, { price: 2, tax_rate: twenty });
      expect(await sums(side, id)).toEqual([183, 23.85, 206.85]); // 16.60 on 83.00, and 7.25 on 100.00
      // And where the newest line is gone, the one at 2.00: then the change is counted from the sums of the order. The line takes another rate too.
      const newest = (await office.rows(lineObject, { [object.slice(4)]: id })).sort((x, y) => y.line_number - x.line_number)[0];
      expect(Number(newest.price)).toBe(2);
      expect(await office.call(by, 'DELETE', `/data/${lineObject}/${newest.id}`)).toMatchObject({ ok: true });
      await load({ id: lines[1], price: 40, tax_rate: twenty });
      expect(await sums(side, id)).toEqual([121, 24.2, 145.2]);
    });
  });

  it('is made from what runs low with the rates and terms of a new order', async () => {
    const [twenty, quarter] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(7.25))];
    const month = office.idOf(await office.terms('30 days', 30));
    await give('MILL', { payment_terms: month });
    await give('PAINTCO', { tax_rate: quarter });
    await give('SCREW', { tax_rate: twenty });
    const { id: ask } = await office.create('purchasing', 'erp_supplier_item', { item: office.idOf('SCREW'), supplier: office.idOf('MILL'), unit: 'H87', currency: 'USD', price: 2 });
    const levels: string[] = [];
    for (const item of ['SCREW', 'DESK']) levels.push((await office.create('manager', 'erp_reorder_level', { item: office.idOf(item), warehouse: office.idOf('MAIN'), minimum: 10, target: 30 })).id);
    for (const supplier of ['MILL', 'PAINTCO']) {
      expect(await office.pressTicked('erp_reorder_level', 'erp_order_low_stock', levels, 'purchasing', { supplier: office.idOf(supplier) })).toMatchObject({ ok: true });
      const [order] = await office.rows('erp_purchase_order', { supplier: office.idOf(supplier) });
      expect((await rates('purchase', order.id)).sort()).toEqual(supplier === 'MILL' ? ['20 percent', null] : ['7.25 percent', '7.25 percent']);
      expect(order.payment_terms ?? null).toBe(supplier === 'MILL' ? month : null);
      // 30 screws at 2.00. PAINTCO has said no price.
      expect(await sums('purchase', order.id)).toEqual(supplier === 'MILL' ? [60, 12, 72] : [0, 0, 0]);
      await office.call('purchasing', 'DELETE', `/data/erp_purchase_order/${order.id}`);
    }
    for (const level of levels) await office.call('manager', 'DELETE', `/data/erp_reorder_level/${level}`);
    await office.call('purchasing', 'DELETE', `/data/erp_supplier_item/${ask}`);
  });

  it('EX-03-29: asks for a deposit of the total with tax', async () => {
    const twenty = office.idOf(await office.rate(20));
    const deposit = async (id: string) => figure((await acts.head('sales', { id })).deposit_amount);
    const { id, lines } = await office.draftOrder('sales', { with: 'NORTH', deposit_percent: 30, lines: [{ item: 'DESK', quantity: 10, price: 180, tax_rate: twenty }] });
    expect(await sums('sales', id)).toEqual([1800, 360, 2160]);
    expect(await deposit(id)).toBe(648);
    await acts.edit('sales', lines[0], { quantity: 5 });
    expect(await deposit(id)).toBe(324);
    await patch('sales', 'erp_sales_order', id, { deposit_percent: 33.33 });
    expect(await deposit(id)).toBe(359.96); // 359.964
    await acts.did('sales', 'confirm', { id });
    const { data: copy } = await acts.did('sales', 'copy', { id });
    expect(await deposit(copy.id)).toBe(359.96);
    await patch('sales', 'erp_sales_order', copy.id, { deposit_percent: null });
    expect(await deposit(copy.id)).toBe(null);
  });

  it('asks for the deposit of what was confirmed last, because the bill goes by that', async () => {
    const deposit = async (id: string) => figure((await acts.head('sales', { id })).deposit_amount);
    const order = await office.draftOrder('sales', { with: 'NORTH', deposit_percent: 50, lines: [{ item: 'DESK', quantity: 10, price: 40 }] });
    await acts.did('sales', 'confirm', order);
    expect(await deposit(order.id)).toBe(200);
    await acts.did('sales', 'reopen', order);
    await acts.edit('sales', order.lines[0], { price: 30 });
    expect([await sums('sales', order.id), await deposit(order.id)]).toEqual([[300, 0, 300], 200]);
    await acts.did('sales', 'close', order);
    expect([await sums('sales', order.id), await deposit(order.id)]).toEqual([[300, 0, 300], 200]);
    await acts.did('sales', 'reopen', order);
    await patch('sales', 'erp_sales_order', order.id, { deposit_percent: 25 });
    expect(await deposit(order.id)).toBe(100);
    // Its copy is a new order.
    const { data: copy } = await acts.did('sales', 'copy', order);
    expect(await deposit(copy.id)).toBe(75);
    await acts.did('sales', 'confirm', order);
    expect(await deposit(order.id)).toBe(75);
  });
});

describe('A tax rate', () => {
  let office: AccountsOffice;
  beforeAll(async () => {
    office = await openAccountsOffice();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());

  it('is made inactive only once no customer, supplier or item has it, and is given to none of them after that', async () => {
    const twenty = office.idOf(await office.rate(20));
    const holders = [['erp_customer', 'NORTH'], ['erp_customer', 'SOUTH'], ['erp_supplier', 'MILL'], ['erp_item', 'DESK']] as const;
    for (const [object, code] of holders) await office.write(object, { id: office.idOf(code), tax_rate: twenty });
    const retire = () => office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${twenty}`, { active: false });
    expect(await retire()).toMatchObject({ status: 409, message: '20 percent stays active while master data names it, inactive records included. Customers with it: 2. Suppliers: 1. Items: 1. Give them another tax rate first.' });
    for (const [object, code] of holders) await office.write(object, { id: office.idOf(code), tax_rate: null });
    const { id } = await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10, price: 180, tax_rate: twenty }, { item: 'SCREW', quantity: 1, price: 10 }] });
    expect(await retire()).toMatchObject({ ok: true });
    for (const [object, code] of holders)
      expect(await office.call('masterData', 'PATCH', `/data/${object}/${office.idOf(code)}`, { tax_rate: twenty }), code).toMatchObject({ status: 409, message: '20 percent is inactive. Choose another tax rate.' });
    // An order that has it keeps it, also when the line is changed. Nobody else gets it, by hand or from a file.
    const [had, bare] = await office.rows('erp_sales_order_line', { sales_order: id }).then((lines) => lines.sort((a, b) => a.line_number - b.line_number));
    expect(await office.call('sales', 'PATCH', `/data/erp_sales_order_line/${had.id}`, { price: 90, tax_rate: twenty })).toMatchObject({ ok: true });
    expect(await office.call('sales', 'PATCH', `/data/erp_sales_order_line/${bare.id}`, { tax_rate: twenty })).toMatchObject({ status: 409, message: '20 percent is inactive. Choose another tax rate.' });
    expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales')).toMatchObject({ ok: true });
    expect(Number((await office.rows('erp_sales_order', { id }))[0].total_with_tax)).toBe(1090);
  });
});
