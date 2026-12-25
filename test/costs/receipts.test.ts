import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { openCosts, type Costsroom } from './costs-office';

/** Rules 73 to 75 of docs/stages/03/design.md, as far as nothing is billed. What depends on days that a Confirm had long ago is in receipt-costs.test.ts. */
describe('What came in has a cost', () => {
  let room: Costsroom;
  beforeAll(async () => {
    room = await openCosts();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.valuesAddUp();
  });
  const T = day(0);
  const bought = (quantity: number, price: number | null, others = {}) => room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity, price }], ...others });
  const receive = (order: { lines: string[] }, quantity: number, date = T, others = {}) => room.received({ with: 'MILL', date, lines: [{ for: order.lines[0], quantity }], ...others });

  it('EX-03-51: for an order at its price, expected until it is billed', async () => {
    const order = await bought(10, 100);
    expect(await room.orderCosts(order.lines[0])).toEqual([[T, 1000, 'USD', 10, 1]]);
    expect(await room.rows('erp_value_ledger')).toEqual([]);
    const receipt = await receive(order, 10, day(-10));
    expect(await room.valueRows()).toEqual([[receipt.number, day(-10), 1000, 'expected']]);
    const [row] = await room.rows('erp_value_ledger');
    const [{ receipt_number, posted_at }] = await room.rows('erp_purchase_receipt');
    expect(row).toMatchObject({ kind: 'price', quantity: 10, unit: UNITS.piece, source_object: 'erp_purchase_receipt', source_record: receipt.id, source_line: receipt.lines[0], source_line_number: 1, source_document_number: receipt_number });
    expect(new Date(row.posted_at)).toEqual(new Date(posted_at));
    expect((await room.rows('sys_user', { id: row.posted_by }))[0]).toBeTruthy();
    // An issue has none before the average is worked out.
    await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { date: day(-8) });
    expect(await room.valueRows()).toHaveLength(1);
  });

  it('EX-03-53, EX-03-54: what is sent back is taken off its receipt, and is on again when the return is reversed', async () => {
    const order = await bought(10, 10);
    const first = await receive(order, 6, day(-9));
    const back = await room.cameBack('purchase', first, { ...room.some(first, 2), date: day(-8) });
    const second = await receive(order, 4, day(-7));
    const rows = [[first.number, day(-9), 60, 'expected'], [first.number, day(-8), -20, 'expected'], [second.number, day(-7), 40, 'expected']];
    expect(await room.valueRows()).toEqual(rows);
    expect((await room.rows('erp_value_ledger', { source_record: back.id }))[0]).toMatchObject({ quantity: -2, source_document_number: back.number, source_line: back.lines[0] });
    await room.reversed('purchase', back, { receipt_date: day(-5) });
    expect(await room.valueRows()).toEqual([...rows, [first.number, day(-5), 20, 'expected']]);
    await room.reversed('purchase', first);
    expect((await room.valueRows()).slice(4)).toEqual([[first.number, T, -60, 'expected']]);
  });

  it('EX-03-57: a receipt without an order costs what was typed, until it is reversed', async () => {
    const wrong = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 1000 }], { date: day(-6), supplier: room.idOf('MILL') });
    expect(await room.valueRows()).toEqual([[wrong.number, day(-6), 10_000, 'expected']]);
    const reversal = await room.press('erp_stock_movement', 'erp_reverse_movement', wrong.id, 'manager', { movement_date: day(-3) });
    expect(reversal).toMatchObject({ ok: true });
    expect(await room.valueRows()).toEqual([[wrong.number, day(-6), 10_000, 'expected'], [wrong.number, day(-3), -10_000, 'expected']]);
    const [, off] = (await room.rows('erp_value_ledger')).sort((a, b) => Number(b.amount) - Number(a.amount));
    expect(off).toMatchObject({ source_record: reversal.data.id, source_line_number: 1, quantity: -10 });
  });

  it('a posting gives a cost to its own goods only', async () => {
    const order = await bought(10, 100);
    await receive(order, 5);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }]);
    await room.remove('erp_value_ledger'); // as if these had come in before costs were kept
    const plain = await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 7 }]);
    expect(await room.valueRows()).toEqual([[plain.number, T, 7, 'final']]);
    const other = await bought(3, 20);
    const receipt = await receive(other, 3);
    expect(await room.valueRows()).toEqual([[plain.number, T, 7, 'final'], [receipt.number, T, 60, 'expected']]);
  });

  it('EX-03-50: a transfer has no value rows, and neither have an issue, a service and goods without a cost', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 10 }]);
    const shop = await room.receive('SHOP', [{ item: 'DESK', quantity: 10, unit_cost: 20 }]);
    await room.moved({ type: 'transfer', from: 'SHOP', to: 'MAIN', lines: [{ item: 'DESK', quantity: 5 }] });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }]);
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 5 }], { reason: 'found' });
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'ASSEMBLY', quantity: 2, price: 50 }] });
    await room.received({ with: 'MILL', warehouse: null, lines: [{ for: order.lines[0], quantity: 2 }] });
    expect((await room.valueRows()).map(([, , amount]) => amount)).toEqual([100, 200]);
    expect(await room.valueRows()).toContainEqual([shop.number, T, 200, 'final']);
  });

  it('EX-03-65, EX-03-126: an order in euros costs what they cost on the day of its Confirm', async () => {
    await room.exchange('EUR', 0.8, day(-40));
    const order = await bought(10, 80, { with: 'HOLZ', currency: 'EUR' });
    expect(await room.orderCosts(order.lines[0])).toEqual([[T, 800, 'EUR', 10, 0.8]]);
    const receipt = await receive(order, 10, day(-3), { with: 'HOLZ' });
    expect(await room.valueRows()).toEqual([[receipt.number, day(-3), 1000, 'expected']]);
    // Confirmed again unchanged, it takes the rate of that day.
    await room.exchange('EUR', 0.784, T);
    await room.confirmedAgain(order, order.lines[0]);
    expect(await room.orderCosts(order.lines[0])).toEqual([[T, 800, 'EUR', 10, 0.8], [T, 800, 'EUR', 10, 0.784]]);
    expect((await room.valueRows()).slice(1)).toEqual([[receipt.number, T, 20.41, 'expected']]);
    // And once more, when nothing at all is different, there is nothing to write.
    await room.confirmedAgain(order, order.lines[0]);
    expect(await room.orderCosts(order.lines[0])).toHaveLength(2);
    expect(await room.valueRows()).toHaveLength(2);
  });

  it('EX-03-126: a price that comes later counts from the day of its Confirm', async () => {
    const order = await bought(100, null);
    expect(await room.orderCosts(order.lines[0])).toEqual([[T, null, 'USD', 100, 1]]);
    const receipt = await receive(order, 100, day(-28));
    expect(await room.valueRows()).toEqual([]);
    await room.write('erp_purchase_order_cost', { id: (await room.rows('erp_purchase_order_cost'))[0].id, valid_from: day(-30) });
    await room.confirmedAgain(order, order.lines[0], { price: 50 });
    expect(await room.valueRows()).toEqual([[receipt.number, T, 5000, 'expected']]);
    const [row] = await room.rows('erp_value_ledger');
    expect(row).toMatchObject({ source_object: 'erp_purchase_order', source_record: order.id, source_line: order.lines[0], source_document_number: order.number });
  });

  it('EX-03-66, EX-03-120: tax that counts as cost is part of it, and other tax is not', async () => {
    const [cost, other] = [await room.taxedAsCost(7.25), (await room.create('accountsManager', 'erp_tax_rate', { name: '20 percent', percentage: 20 })).id];
    await room.exchange('EUR', 0.784, T);
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100, tax_rate: cost }, { item: 'DESK', quantity: 1, price: 100, tax_rate: other }] });
    await room.received({ with: 'MILL', lines: order.lines.map((line, i) => ({ for: line, quantity: i ? 1 : 10 })) });
    expect((await room.valueRows()).map(([, , amount]) => amount)).toEqual([1072.5, 100]);
    const euros = await bought(10, 13, { with: 'HOLZ', currency: 'EUR', lines: [{ item: 'DESK', quantity: 10, price: 13, tax_rate: cost }] });
    expect(await room.orderCosts(euros.lines[0])).toEqual([[T, 139.43, 'EUR', 10, 0.784]]);
    await receive(euros, 10, T, { with: 'HOLZ' });
    expect((await room.valueRows()).slice(2).map(([, , amount]) => amount)).toEqual([177.84]);
  });

  it('EX-03-111, EX-03-122: without an order it is final when it names no supplier, and expected when it does', async () => {
    const [nobody, mill] = [
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }]), await room.receive('MAIN', [{ item: 'DESK', quantity: 6, unit_cost: 10.001 }], { supplier: room.idOf('MILL') }),
    ];
    const opening = await room.receive('MAIN', [{ item: 'SCREW', quantity: 3, unit: UNITS.box, unit_cost: 9.995 }], { reason: 'opening_stock' });
    const other = await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 5 }], { reason: 'other', note: 'A sample to keep', supplier: room.idOf('MILL') });
    expect(await room.valueRows()).toEqual([[nobody.number, T, 1000, 'final'], [mill.number, T, 60.01, 'expected'], [opening.number, T, 29.99, 'final'], [other.number, T, 5, 'final']]);
  });

  it('EX-03-127: Confirm is refused while there is no exchange rate for the order', async () => {
    const order = await room.draftOrder('purchase', { with: 'HOLZ', currency: 'EUR', lines: [{ item: 'DESK', quantity: 10, price: 80 }] });
    expect(await room.confirmOrder(order)).toMatchObject({ ok: false, status: 409, code: 'EXCHANGE_RATE_MISSING', message: `There is no exchange rate for EUR on ${T}. Ask the accounts manager to enter one.` });
    expect((await room.rows('erp_purchase_order', { id: order.id }))[0]).toMatchObject({ status: 'draft' });
    // One that begins tomorrow does not help.
    await room.exchange('EUR', 0.8, day(1));
    expect(await room.confirmOrder(order)).toMatchObject({ ok: false, code: 'EXCHANGE_RATE_MISSING' });
    expect(await room.pressTicked('erp_purchase_order', 'erp_confirm_purchase_orders', [order.id], 'purchasing')).toMatchObject({ data: { succeeded: [], failed: [{ id: order.id }] } });
    await room.exchange('EUR', 0.8, day(-1));
    expect(await room.confirmOrder(order)).toMatchObject({ ok: true });
    expect(await room.orderCosts(order.lines[0])).toEqual([[T, 800, 'EUR', 10, 0.8]]);
  });

  it('EX-03-113: an order from before costs were kept takes the rate of the day it was first confirmed, or the first one after it', async () => {
    const confirmed = day(-100);
    await room.exchange('EUR', 0.7, day(-200)); // only to confirm it
    const order = await bought(50, 80, { with: 'HOLZ', currency: 'EUR' });
    const receipts: [string, number | null][] = [];
    const old = async (rates: [number, string][]) => {
      for (const object of ['erp_value_ledger', 'erp_purchase_order_cost', 'sys_exchange_rate']) await room.remove(object);
      await room.write('erp_purchase_order', { id: order.id, first_confirmed_at: `${confirmed}T12:00:00.000Z` });
      for (const [rate, from] of rates) await room.exchange('EUR', rate, from);
      const receipt = await receive(order, 10, day(-90), { with: 'HOLZ' });
      const row = (await room.valueRows()).filter(([number]) => number === receipt.number);
      receipts.push([(await room.orderCosts(order.lines[0]))[0]?.[0] as string, (row[0]?.[2] as number) ?? null]);
    };
    await old([[0.9, day(-101)], [0.8, day(-20)]]);
    await old([[0.8, day(-20)]]);
    await old([]);
    expect(receipts).toEqual([[confirmed, 888.89], [confirmed, 1000], [undefined, null]]);
  });

  it('EX-03-113: confirmed again before anybody valued its goods, an old order costs what it did until that day', async () => {
    await room.exchange('EUR', 0.9, day(-101));
    const order = await room.confirmed('purchase', { with: 'HOLZ', currency: 'EUR', lines: [{ item: 'DESK', quantity: 50, price: 80 }, { item: 'SCREW', quantity: 10, price: 1 }] });
    const receipt = await receive(order, 50, day(-90), { with: 'HOLZ' });
    for (const object of ['erp_value_ledger', 'erp_purchase_order_cost']) await room.remove(object); // as if this was before costs were kept
    await room.write('erp_purchase_order', { id: order.id, first_confirmed_at: `${day(-100)}T12:00:00.000Z` });
    await room.exchange('EUR', 0.8, day(-20));
    await room.confirmedAgain(order, order.lines[0]);
    expect(await room.orderCosts(order.lines[0])).toEqual([[day(-100), 4000, 'EUR', 50, 0.9], [T, 4000, 'EUR', 50, 0.8]]);
    expect(await room.valueRows()).toEqual([[receipt.number, day(-90), 4444.44, 'expected'], [receipt.number, T, 555.56, 'expected']]);
    // A line of which nothing came has no earlier day that its first row could be for.
    expect(await room.orderCosts(order.lines[1])).toEqual([[T, 10, 'EUR', 10, 0.8]]);
  });

  it('nothing is dated in a period that is closed for accounts (rule 73)', async () => {
    const order = await bought(10, 10);
    const receipt = await receive(order, 6, day(-9));
    await room.remove('erp_value_ledger'); // as if it had come in before costs were kept
    await room.stack.seed('erp_accounts_closing', [{ closed_through: day(-5) }]);
    const later = await receive(order, 4, day(-4));
    expect(await room.valueRows()).toEqual([[receipt.number, day(-4), 60, 'expected'], [later.number, day(-4), 40, 'expected']]);
  });

  it('a line that never came can still be deleted from a reopened order, with its cost', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 1 }, { item: 'SCREW', quantity: 1 }] });
    expect(await room.press('erp_purchase_order', 'erp_reopen_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });
    expect(await room.call('purchasing', 'DELETE', `/data/erp_purchase_order_line/${order.lines[1]}`)).toMatchObject({ ok: true });
    expect(await room.rows('erp_purchase_order_cost')).toHaveLength(1);
  });

  it('several batches of one order line each have their part, and several receipts share what rounding leaves', async () => {
    await room.batch('GLUE', 'L1');
    await room.batch('GLUE', 'L2');
    await room.batch('GLUE', 'L3');
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'GLUE', quantity: 3, price: 3.33333 }] });
    const all = ['L1', 'L2', 'L3'].map((batch) => ({ for: order.lines[0], quantity: 1, batch }));
    await room.received({ with: 'MILL', lines: all });
    expect((await room.valueRows()).map(([, , amount]) => amount)).toEqual([3.33, 3.34, 3.33]);
    expect((await room.rows('erp_value_ledger')).every(({ source_line_number }) => source_line_number === 1)).toBe(true);
  });

  it('a clerk who posts sees nothing of it', async () => {
    const order = await bought(10, 100);
    const receipt = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: order.lines[0], quantity: 10 }] });
    const answer = await room.postGoods('purchase', receipt);
    expect(answer).toMatchObject({ ok: true });
    expect(JSON.stringify(answer)).not.toMatch(/1000|cost|value|amount/i);
    for (const object of ['erp_value_ledger', 'erp_item_cost', 'erp_purchase_order_cost', 'erp_sales_margin', 'erp_cost_entry'])
      for (const who of ['clerk', 'purchasing', 'sales', 'employee', 'masterData'] as const) expect(await room.call(who, 'GET', `/data/${object}`), `${who} ${object}`).toMatchObject({ ok: false, status: 403 });
    expect(await room.call('manager', 'GET', '/data/erp_value_ledger')).toMatchObject({ ok: true, data: { records: [{ amount: 1000 }] } });
    for (const who of ['manager', 'accountsManager'] as const) {
      const [row] = await room.rows('erp_value_ledger');
      expect(await room.call(who, 'PATCH', `/data/erp_value_ledger/${row.id}`, { amount: 1 })).toMatchObject({ ok: false });
      expect(await room.call(who, 'POST', '/data/erp_value_ledger', { ...row, id: undefined })).toMatchObject({ ok: false });
      expect(await room.call(who, 'DELETE', `/data/erp_value_ledger/${row.id}`)).toMatchObject({ ok: false });
    }
  });
});

describe('Without a currency of the company', () => {
  let room: Costsroom;
  beforeAll(async () => {
    room = await openCosts();
  });
  afterAll(() => room?.close());

  it('goods are ordered and received as before, and nothing has a cost', async () => {
    await room.start();
    const order = await room.confirmed('purchase', { with: 'HOLZ', currency: 'EUR', lines: [{ item: 'DESK', quantity: 10, price: 80 }] });
    await room.received({ with: 'HOLZ', lines: [{ for: order.lines[0], quantity: 10 }] });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 5 }]);
    expect(await room.rows('erp_purchase_order_cost')).toEqual([]);
    expect(await room.rows('erp_value_ledger')).toEqual([]);
  });
});
