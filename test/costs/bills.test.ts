import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { billing } from './as-billed';
import { openCosting, type Costingroom } from './costing-room';

/** What a supplier's bill, its credit and their reversals do to what goods cost: rules 74 to 76 of docs/stages/03/design.md. The arithmetic is in billed.test.ts. */
describe('What a supplier bills', () => {
  let room: Costingroom;
  let bills: ReturnType<typeof billing>;
  beforeAll(async () => {
    room = await openCosting();
    await room.currency('USD');
    bills = billing(room);
    room.know('Freight', (await room.create('accountsManager', 'erp_bill_category', { name: 'Freight' })).id);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    for (const object of ['erp_cost_entry_line', 'erp_cost_entry', 'erp_purchase_bill_line', 'erp_purchase_bill']) await room.remove(object);
    await room.start();
  });
  afterEach(async () => {
    await room.addsUp();
    await room.valuesAddUp();
  });
  const bought = async (quantity: number, price: number | null, item = 'DESK') => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item, quantity, price }] });
    return { ...order, line: order.lines[0] };
  };
  const received = (order: { line: string }, on: number, quantity: number) => room.received({ with: 'MILL', date: day(on), lines: [{ for: order.line, quantity }] });
  /** `[from the day on, the amount, expected or final]`, by who brought it. */
  const rows = async () => (await room.rows('erp_value_ledger')).sort((a, b) => Number(new Date(a.posted_at)) - Number(new Date(b.posted_at)) || Number(a.amount) - Number(b.amount))
    .map((row) => [row.source_document_number, String(row.value_date).slice(0, 10), Number(row.amount), row.expected ? 'expected' : 'final']);

  it('EX-03-55: expected until it is billed, and nothing is expected again when goods are sent back and replaced', async () => {
    const order = await bought(10, 10);
    const first = await received(order, -9, 10);
    const bill = await bills.billed(-7, [{ order_line: order.line, quantity: 10, price: 12 }]);
    expect(await rows()).toEqual([[first.number, day(-9), 100, 'expected'], [bill.number, day(-7), -100, 'expected'], [bill.number, day(-7), 120, 'final']]);
    const [final] = await room.rows('erp_value_ledger', { expected: false });
    expect(final).toMatchObject({ source_object: 'erp_purchase_bill', source_record: bill.id, source_line: bill.lines[0], source_line_number: 1, quantity: 10 });
    await room.cameBack('purchase', first, { ...room.some(first, 3, true), date: day(-4) });
    const second = await received(order, -2, 3);
    expect([await room.worth(first.id, day(-4)), await room.worth(second.id, day(0))]).toEqual([84, 36]);
    expect((await rows()).slice(3).map(([, ...row]) => row)).toEqual([[day(-4), -36, 'final'], [day(-2), 36, 'final']]);
  });

  it('EX-03-56: the bill comes first', async () => {
    const order = await bought(10, 50);
    await bills.billed(-5, [{ order_line: order.line, quantity: 10, price: 50 }]);
    expect(await rows()).toEqual([]);
    const receipt = await received(order, -2, 10);
    expect(await rows()).toEqual([[receipt.number, day(-2), 500, 'final']]);
  });

  it('without an order: a bill from before the goods came, a credit of its price, and both reversed', async () => {
    const movement = await room.receive('MAIN', [{ item: 'DESK', quantity: 6, unit_cost: 10 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-6) });
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: movement.id });
    const bill = await bills.billed(-8, [{ movement_line, quantity: 6, price: 11 }]);
    const credit = await bills.credited(-4, [{ credited_line: bill.lines[0], movement_line, quantity: 6, price: 1, price_only: true }]);
    const at = () => Promise.all([-7, -6, -5, -4, -3, -2, 0].map((on) => room.worth(movement.id, day(on))));
    expect(await at()).toEqual([0, 66, 66, 60, 60, 60, 60]);
    await bills.billReversed(credit, -3);
    expect(await at()).toEqual([0, 66, 66, 60, 66, 66, 66]);
    await bills.billReversed(bill, -2);
    expect(await at()).toEqual([0, 66, 66, 60, 66, 60, 60]);
    expect((await room.rows('erp_value_ledger')).filter(({ expected }) => expected).reduce((sum, { amount }) => sum + Number(amount), 0)).toBe(60);
  });

  it('EX-03-116, EX-03-124: a line of a bill is added to goods once, by what its credits left', async () => {
    const order = await bought(10, 100);
    const receipt = await received(order, -9, 10);
    room.know('ASSEMBLY', (await room.rows('erp_item', { code: 'ASSEMBLY' }))[0]?.id ?? (await room.create('masterData', 'erp_item', { code: 'ASSEMBLY', name: 'Assembly', kind: 'service', base_unit: (await room.rows('erp_item', { code: 'DESK' }))[0].base_unit })).id);
    const bill = await bills.billed(-8, [{ order_line: order.line, item: room.idOf('DESK'), quantity: 10, price: 100 }, { price: 100 }, { item: room.idOf('ASSEMBLY'), price: 30 }]);
    const [goods, freight, assembly] = bill.lines;
    const first = await bills.credited(-7, [{ credited_line: freight, price: 20, price_only: true }]);
    const add = (purchase_bill_line: string, others: Record<string, unknown> = {}) => room.entered({ kind: 'added_cost', entry_date: day(-5), purchase_bill_line, ...others }, [{ receipt_line: receipt.lines[0] }]);

    expect(await room.postEntry(await add(goods))).toMatchObject({ ok: false, message: `Line 1 of ${bill.number} is for DESK, whose cost is on its receipt already. Choose a line without goods, or one for a service.` });
    expect(await room.postEntry(await add(freight, { amount: 100 }))).toMatchObject({ ok: false, message: `Line 2 of ${bill.number} costs 80.00, and here it says 100.00. Leave the amount empty.` });
    expect(await room.postEntry(await add(freight, { entry_date: day(-9) }))).toMatchObject({ ok: false, message: `${bill.number} is dated ${day(-8)}. Use that day or a later one.` });
    const [one, two] = [await add(freight), await add(assembly)];
    expect([(await room.postEntry(one)).ok, (await room.postEntry(two)).ok]).toEqual([true, true]);
    expect((await room.rows('erp_cost_entry', { id: one.id }))[0].amount).toBe(80);
    expect(await room.worth(receipt.id, day(0))).toBe(1110);
    expect(await room.postEntry(await add(freight))).toMatchObject({ ok: false, message: `Line 2 of ${bill.number} has been added to goods already, with ${one.number}. Reverse that first.` });

    // Neither a credit of the line, nor the reversal of one, nor that of the bill, while it is part of what goods cost.
    const credit = () => bills.refused(bills.credited(-3, [{ credited_line: freight, price: 10, price_only: true }]));
    const reverse = (on: number) => bills.refused(bills.billReversed(bill, on));
    expect(await credit()).toMatchObject({ code: 'BILL_NOT_POSTED', message: `Line 1: ${one.number} adds line 2 of ${bill.number} to what goods cost. Reverse that first.` });
    const adds = (line: number, number: string) => `Line ${line}: ${number} adds line ${line} of ${bill.number} to what goods cost. Reverse that first.`;
    expect(await reverse(-3)).toMatchObject({ code: 'BILL_NOT_REVERSED', message: `${adds(2, one.number)}\n${adds(3, two.number)}\n${bill.number} was not reversed.` });
    const uncredited = (on: number) => bills.refused(bills.billReversed(first, on));
    expect(await uncredited(-3)).toMatchObject({ code: 'BILL_NOT_REVERSED', message: `Line 1: ${one.number} adds line 2 of ${bill.number} to what goods cost. Reverse that first.` });
    for (const entry of [one, two]) expect(await room.reverseEntry(entry, day(-2))).toMatchObject({ ok: true });
    expect(await credit()).toMatchObject({ code: 'BILL_NOT_POSTED', message: `Line 1: ${one.number}, which added line 2 of ${bill.number} to what goods cost, was reversed on ${day(-2)}. Use that day or a later one.` });
    expect(await uncredited(-3)).toMatchObject({ code: 'BILL_NOT_REVERSED', message: expect.stringContaining(`was reversed on ${day(-2)}.`) });
    expect(await room.postEntry(await add(freight, { entry_date: day(-3) }))).toMatchObject({ ok: false, message: `${one.number}, which added line 2 of ${bill.number}, was reversed on ${day(-2)}. Use that day or a later one.` });
    await bills.billReversed(bill, -2);
    expect([await room.worth(receipt.id, day(-3)), await room.worth(receipt.id, day(-2))]).toEqual([1110, 1000]);
    expect(await room.postEntry(await add(assembly, { entry_date: day(0) }))).toMatchObject({ ok: false, message: `${bill.number} is not a posted bill, or has been reversed. Choose another line.` });
  });

  it('EX-03-91: the tax that is a cost is that of the bill, shared over its lines', async () => {
    const { id: tax_rate } = await room.create('accountsManager', 'erp_tax_rate', { name: 'Not given back', percentage: 7.25, counts_as_cost: true });
    const orders = [await bought(1, 0.99), await bought(1, 0.99), await bought(1, 0.99)];
    const receipts = [];
    for (const order of orders) receipts.push(await received(order, -3, 1));
    await bills.billed(-2, orders.map(({ line }) => ({ order_line: line, price: 0.99, tax_rate })));
    expect(await Promise.all(receipts.map(({ id }) => room.worth(id, day(0))))).toEqual([1.06, 1.07, 1.06]);
  });

  it('rule 74: all goods credited and not all of the cost is credited short, until a credit of the price takes the rest', async () => {
    const order = await bought(10, 100);
    const receipt = await received(order, -9, 10);
    const bill = await bills.billed(-8, [{ order_line: order.line, item: room.idOf('DESK'), quantity: 10, price: 100 }]);
    const short = async () => (await room.rows('erp_purchase_bill_line', { id: bill.lines[0] }))[0].credited_short ?? null;
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 10, false), date: day(-7) });
    await bills.credited(-7, [{ credited_line: bill.lines[0], quantity: 4, price: 100 }]);
    expect(await short()).toBeNull();
    const credit = await bills.credited(-6, [{ credited_line: bill.lines[0], quantity: 6, price: 90 }]);
    expect(await short()).toBe(60);
    await bills.credited(-5, [{ credited_line: bill.lines[0], price: 60, price_only: true }]);
    expect(await short()).toBeNull();
    await bills.billReversed(credit, -4);
    expect(await short()).toBeNull();
  });

  it('EX-03-160: a line of a bill is added a second time only from the day on which the first entry was reversed', async () => {
    const movement = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-9) });
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: movement.id });
    await bills.billed(-9, [{ movement_line, quantity: 10, price: 100 }]);
    const { lines: [freight], number } = await bills.billed(-8, [{ price: 50 }]);
    const add = (on: number) => room.entered({ kind: 'added_cost', entry_date: day(on), purchase_bill_line: freight }, [{ movement_line }]);
    const first = await add(-7);
    expect(await room.postEntry(first)).toMatchObject({ ok: true });
    expect(await room.reverseEntry(first, day(-3))).toMatchObject({ ok: true });
    expect(await room.postEntry(await add(-5))).toMatchObject({ ok: false, message: `${first.number}, which added line 1 of ${number}, was reversed on ${day(-3)}. Use that day or a later one.` });
    expect(await room.postEntry(await add(-3))).toMatchObject({ ok: true });
    expect(await Promise.all([-8, -7, -5, -3, 0].map((on) => room.worth(movement.id, day(on))))).toEqual([1000, 1050, 1050, 1050, 1050]);
  });
});
