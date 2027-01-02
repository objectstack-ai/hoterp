import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { MONEY_RECORDS } from '../money/accounts-office';
import { openCosting, type Costingroom } from './costing-room';
import { billing } from './suppliers-bills';

/** What a supplier's bill, its credit and their reversals do to what goods cost: rules 74 to 76 of docs/stages/03/design.md. The arithmetic is in billed.test.ts. */
describe('What a supplier bills', () => {
  let room: Costingroom;
  let bills: Awaited<ReturnType<typeof billing>>;
  beforeAll(async () => {
    room = await openCosting();
    await room.currency('USD');
    bills = await billing(room);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    for (const object of ['erp_cost_entry_line', 'erp_cost_entry', ...MONEY_RECORDS]) await room.remove(object);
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
    const credit = await bills.credited(-4, [{ credited_line: bill.lines[0], quantity: 6, price: 1, price_only: true }]);
    const at = () => Promise.all([-7, -6, -5, -4, -3, -2, 0].map((on) => room.worth(movement.id, day(on))));
    expect(await at()).toEqual([0, 66, 66, 60, 60, 60, 60]);
    await bills.reversed(credit, -3);
    expect(await at()).toEqual([0, 66, 66, 60, 66, 66, 66]);
    await bills.reversed(bill, -2);
    expect(await at()).toEqual([0, 66, 66, 60, 66, 60, 60]);
    expect((await room.rows('erp_value_ledger')).filter(({ expected }) => expected).reduce((sum, { amount }) => sum + Number(amount), 0)).toBe(60);
  });

  it('EX-03-116, EX-03-124: a line of a bill is added to goods once, by what its credits left', async () => {
    const order = await bought(10, 100);
    const receipt = await received(order, -9, 10);
    const service = await bought(1, 30, 'ASSEMBLY');
    const bill = await bills.billed(-8, [{ order_line: order.line, quantity: 10, price: 100 }, { price: 100 }, { order_line: service.line, quantity: 1, price: 30 }]);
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

    // Neither a credit of the line, nor the reversal of one, while it is part of what goods cost.
    const credit = () => bills.credit(-3, [{ credited_line: freight, price: 10, price_only: true }]);
    expect(await credit()).toMatchObject({ code: 'BILL_NOT_POSTED', message: `Line 1: ${one.number} adds line 2 of ${bill.number} to what goods cost. Reverse that first.` });
    const uncredited = (on: number) => bills.reverse(first, on);
    expect(await uncredited(-3)).toMatchObject({ code: 'BILL_NOT_REVERSED', message: `Line 1: ${one.number} adds line 2 of ${bill.number} to what goods cost. Reverse that first.` });
    for (const entry of [one, two]) expect(await room.reverseEntry(entry, day(-2))).toMatchObject({ ok: true });
    expect(await credit()).toMatchObject({ code: 'BILL_NOT_POSTED', message: `Line 1: ${one.number}, which added line 2 of ${bill.number} to what goods cost, was reversed on ${day(-2)}. Use that day or a later one.` });
    expect(await uncredited(-3)).toMatchObject({ code: 'BILL_NOT_REVERSED', message: expect.stringContaining(`was reversed on ${day(-2)}.`) });
    expect(await room.postEntry(await add(freight, { entry_date: day(-3) }))).toMatchObject({ ok: false, message: `${one.number}, which added line 2 of ${bill.number}, was reversed on ${day(-2)}. Use that day or a later one.` });
    for (const one of [first, bill]) await bills.reversed(one, -2);
    expect([await room.worth(receipt.id, day(-3)), await room.worth(receipt.id, day(-2))]).toEqual([1110, 1000]);
    expect(await room.postEntry(await add(assembly, { entry_date: day(0) }))).toMatchObject({ ok: false, message: `${bill.number} is not a posted bill, or has been reversed. Choose another line.` });
  });

  it('a credit of a service lowers what the service adds to goods, also when it was marked for goods sent back before HotERP took the mark off', async () => {
    const receipt = await received(await bought(10, 100), -9, 10);
    const service = await bought(1, 30, 'ASSEMBLY');
    const bill = await bills.billed(-8, [{ order_line: service.line, quantity: 1, price: 30 }]);
    const credit = await bills.credited(-7, [{ credited_line: bill.lines[0], price: 10, price_only: true }]);
    await room.write('erp_purchase_bill_line', { id: credit.lines[0], for_goods_sent_back: true });
    const entry = await room.entered({ kind: 'added_cost', entry_date: day(-5), purchase_bill_line: bill.lines[0] }, [{ receipt_line: receipt.lines[0] }]);
    expect(await room.postEntry(entry)).toMatchObject({ ok: true });
    expect((await room.rows('erp_cost_entry', { id: entry.id }))[0].amount).toBe(20);
  });

  it('a bill is not reversed while a cost entry adds one of its lines to goods, and not as of an earlier day than that was reversed', async () => {
    const receipt = await received(await bought(10, 100), -9, 10);
    const bill = await bills.billed(-8, [{ price: 80 }, { price: 30 }]);
    const [one, two] = await Promise.all(bill.lines.map((purchase_bill_line) => room.entered({ kind: 'added_cost', entry_date: day(-5), purchase_bill_line }, [{ receipt_line: receipt.lines[0] }])));
    for (const entry of [one, two]) expect(await room.postEntry(entry)).toMatchObject({ ok: true });
    const adds = (line: number, number: string) => `Line ${line}: ${number} adds line ${line} of ${bill.number} to what goods cost. Reverse that first.`;
    expect(await bills.reverse(bill, -3)).toMatchObject({ ok: false, code: 'BILL_NOT_REVERSED', message: `${adds(1, one.number)}\n${adds(2, two.number)}\n${bill.number} was not reversed.` });
    expect((await room.rows('erp_purchase_bill', { id: bill.id }))[0].status).toBe('posted');
    for (const entry of [one, two]) expect(await room.reverseEntry(entry, day(-2))).toMatchObject({ ok: true });
    expect(await bills.reverse(bill, -3)).toMatchObject({ ok: false, code: 'BILL_NOT_REVERSED', message: expect.stringContaining(`was reversed on ${day(-2)}.`) });
    await bills.reversed(bill, -2);
    expect([await room.worth(receipt.id, day(-3)), await room.worth(receipt.id, day(-2))]).toEqual([1110, 1000]);
  });

  it('EX-03-184: freight that is on the goods already', async () => {
    const receipt = await received(await bought(10, 100), -9, 10);
    const bill = await bills.billed(-8, [{ price: 100 }]);
    const [freight] = bill.lines;
    const credit = await bills.credited(-7, [{ credited_line: freight, price: 20, price_only: true }]);
    const add = async (on: number) => {
      const entry = await room.entered({ kind: 'added_cost', entry_date: day(on), purchase_bill_line: freight }, [{ receipt_line: receipt.lines[0] }]);
      expect(await room.postEntry(entry)).toMatchObject({ ok: true });
      return entry;
    };
    const entry = await add(-5);
    expect(await room.worth(receipt.id, day(0))).toBe(1080);
    expect(await bills.reverse(credit, -4)).toMatchObject({ ok: false, code: 'BILL_NOT_REVERSED', message: `Line 1: ${entry.number} adds line 1 of ${bill.number} to what goods cost. Reverse that first.` });
    expect(await room.reverseEntry(entry, day(-3))).toMatchObject({ ok: true });
    expect(await bills.reverse(credit, -4)).toMatchObject({ ok: false, code: 'BILL_NOT_REVERSED' });
    await bills.reversed(credit, -3);
    await add(-2);
    expect(await Promise.all([-6, -5, -3, -2, 0].map((on) => room.worth(receipt.id, day(on))))).toEqual([1000, 1080, 1000, 1100, 1100]);
  });

  it('EX-03-189: what is typed on a cost entry', async () => {
    const movement = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-9) });
    const [movement_line] = movement.lines;
    await bills.billed(-9, [{ movement_line, quantity: 10, price: 100 }]);
    const { lines: [purchase_bill_line] } = await bills.billed(-8, [{ price: 100 }]);
    await bills.credited(-7, [{ credited_line: purchase_bill_line, price: 20, price_only: true }]);
    expect(await room.call('accounts', 'POST', '/data/erp_cost_entry', { entry_date: day(-5) })).toMatchObject({ ok: false });
    const tried = async (values: Record<string, unknown>, line: Record<string, unknown> = {}) => {
      const entry = await room.entered({ kind: 'added_cost', entry_date: day(-5), purchase_bill_line, ...values }, [{ movement_line, ...line }]);
      return { ok: (await room.postEntry(entry)).ok, amount: (await room.rows('erp_cost_entry', { id: entry.id }))[0].amount, worth: await room.worth(movement.id, day(0)) };
    };
    expect([await tried({}, { unit_cost: 5 }), await tried({ amount: 100 }), await tried({ amount: 50 }), await tried({})]).toMatchObject([
      { ok: false, worth: 1000 }, { ok: false, worth: 1000 }, { ok: false, worth: 1000 }, { ok: true, amount: 80, worth: 1080 },
    ]);
  });

  it('EX-03-192: freight that is billed before the goods are here is on them from the day they come', async () => {
    const { lines: [freight] } = await bills.billed(-5, [{ price: 50 }]);
    const movement = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-2) });
    const [movement_line] = movement.lines;
    await bills.billed(-2, [{ movement_line, quantity: 10, price: 100 }]);
    expect(await room.postEntry(await room.entered({ kind: 'added_cost', entry_date: day(-5), purchase_bill_line: freight }, [{ movement_line }]))).toMatchObject({ ok: true });
    expect([await room.worth(movement.id, day(-3)), await room.worth(movement.id, day(-2))]).toEqual([0, 1050]);
  });

  it('the goods cost what the bill comes to at the rate with which it is posted, not at that of its draft', async () => {
    await room.exchange('EUR', 0.8, day(-20));
    const order = await room.confirmed('purchase', { with: 'HOLZ', currency: 'EUR', lines: [{ item: 'DESK', quantity: 10, price: 80 }] });
    const receipt = await room.received({ with: 'HOLZ', date: day(-9), lines: [{ for: order.lines[0], quantity: 10 }] });
    const bill = await bills.drafted(-7, [{ order_line: order.lines[0], quantity: 10, price: 81 }], { with: 'HOLZ', currency: 'EUR' });
    await room.exchange('EUR', 0.75, day(-8));
    expect(await bills.post(bill)).toMatchObject({ ok: true });
    expect([await room.worth(receipt.id, day(-8)), await room.worth(receipt.id, day(0))]).toEqual([1000, 1080]);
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
    const bill = await bills.billed(-8, [{ order_line: order.line, quantity: 10, price: 100 }]);
    const short = async () => (await room.rows('erp_purchase_bill_line', { id: bill.lines[0] }))[0].credited_short ?? null;
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 10, false), date: day(-7) });
    await bills.credited(-7, [{ credited_line: bill.lines[0], quantity: 4 }]);
    expect(await short()).toBe(0);
    const credit = await bills.credited(-6, [{ credited_line: bill.lines[0], quantity: 6, amount: 540 }]);
    expect(await short()).toBe(60);
    await bills.credited(-5, [{ credited_line: bill.lines[0], price: 60, price_only: true }]);
    expect(await short()).toBe(0);
    await bills.reversed(credit, -4);
    expect(await short()).toBe(0);
  });

  /** 10 at 100.00 that all went back, of which 940.00 are credited. */
  const creditedShort = async () => {
    const order = await bought(10, 100);
    const receipt = await received(order, -9, 10);
    const bill = await bills.billed(-8, [{ order_line: order.line, quantity: 10, price: 100 }]);
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 10, false), date: day(-7) });
    return { line: bill.lines[0], credit: await bills.credited(-6, [{ credited_line: bill.lines[0], quantity: 10, amount: 940 }]) };
  };
  const shortOf = async (line: string) => (await room.rows('erp_purchase_bill_line', { id: line }))[0].credited_short ?? null;

  it('rule 74: a credit that is reversed leaves nothing credited short', async () => {
    const { line, credit } = await creditedShort();
    expect(await shortOf(line)).toBe(60);
    await bills.reversed(credit, -4);
    expect(await shortOf(line)).toBe(0);
  });

  it('after an update: what was credited before there was *Credited Short* is worked out by the next run', async () => {
    const short = await creditedShort();
    const other = await bought(4, 25);
    await received(other, -9, 4);
    const never = await bills.billed(-8, [{ order_line: other.line, quantity: 4, price: 25 }, { price: 7 }]);
    const some = await bills.billed(-8, [{ price: 30 }]);
    await bills.credited(-7, [{ credited_line: some.lines[0], price: 10, price_only: true }]);
    // As the lines are when the column is new.
    for (const { id, credited_short } of await room.rows('erp_purchase_bill_line')) if (credited_short != null) await room.write('erp_purchase_bill_line', { id, credited_short: null });
    expect(await room.run('erp_fill_in_to_bill')).toBeUndefined();
    expect(await Promise.all([short.line, some.lines[0], ...never.lines].map(shortOf))).toEqual([60, 0, null, null]);
    // What is there stays: whoever posts a credit writes it.
    await room.write('erp_purchase_bill_line', { id: short.line, credited_short: 1 });
    expect(await room.run('erp_fill_in_to_bill')).toBeUndefined();
    expect(await shortOf(short.line)).toBe(1);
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
