import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { blankets } from '../orders/blanket/acts';
import { openReturns } from '../orders/returns/acts';
import { requesting } from './acts';

/** Rule 46 of docs/stages/02/design.md: what other orders have ordered for a request line is not ordered again, unless whoever confirms says so. */
describe('EX-02-150 requested once, ordered twice', () => {
  const open = async () => {
    const room = await openReturns();
    return { ...room, ...requesting(room) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  let owner: string;
  beforeAll(async () => {
    room = await open();
    owner = await room.stack.signIn();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.ordersAddUp());

  type Order = { id: string; number: string; lines: string[] };
  /** A draft of MILL with one line of DESK, or with several, as Purchasing writes it by hand. */
  const draft = (quantity: number | number[], request?: string): Promise<Order> => room.draftOrder('purchase', {
    with: 'MILL', lines: [quantity].flat().map((one) => ({ item: 'DESK', quantity: one, ...(request ? { purchase_request_line: request } : {}) })),
  });
  const confirm = (order: Order, params: Record<string, unknown> = {}) => room.act('purchase', 'confirm', order, params);
  const confirmed = async (quantity: number | number[], request?: string) => {
    const order = await draft(quantity, request);
    expect(await confirm(order)).toMatchObject({ ok: true });
    return order;
  };
  const reopen = (order: Order) => room.did('purchase', 'reopen', order);
  const edit = (order: Order, values: Record<string, unknown>) => room.edit('purchase', order.lines[0], values);
  const statusOf = async (order: Order) => (await room.rows('erp_purchase_order', { id: order.id }))[0].status;
  const twice = async (order: Order, ...says: string[]) => {
    const answer = await confirm(order);
    expect(answer).toMatchObject({ ok: false, status: 409, code: 'ORDERED_TWICE' });
    for (const words of says) expect(answer.message).toContain(words);
    expect(await statusOf(order)).toBe('draft');
    return answer.message!;
  };
  const requested = async (quantity = 10) => {
    const { number, lines: [line] } = await room.requested([['DESK', quantity]]);
    return { number, line };
  };
  /** An order of 10 for the request line that has received 7 and is closed. */
  const closedWithSeven = async (line: string) => {
    const order = await confirmed(10, line);
    await room.received({ with: 'MILL', lines: [{ for: order.lines[0], quantity: 7 }] });
    await room.did('purchase', 'close', order);
    return order;
  };

  it('a line of a blanket order that is not enough is refused whatever is said, and only then it is asked', async () => {
    const { blanket, state } = blankets(room as unknown as Parameters<typeof blankets>[0]);
    const agreed = await blanket('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 15, price: 50 }] });
    const { number, line } = await requested();
    const first = await confirmed(10, line);
    const second = await draft(10, line);
    const notEnough = { ok: false, status: 409, code: 'BLANKET_NOT_ENOUGH' };
    for (const params of [{}, { confirm_anyway: true }]) expect(await confirm(second, params)).toMatchObject(notEnough);
    await edit(second, { quantity: 5 });
    await twice(second, number, `${first.number}: 10`);
    expect(await state('purchase', agreed)).toEqual({ agreed: 15, taken: 10, left: 5 });
    expect(await confirm(second, { confirm_anyway: true })).toMatchObject({ ok: true });
    expect(await state('purchase', agreed)).toEqual({ agreed: 15, taken: 15, left: 0 });
  });

  it('the table of the example', async () => {
    const { number, line } = await requested();
    await room.order([line], 'MILL');
    const [{ id, number: first, links }] = await room.purchaseOrders();
    const a = { id, number: first, lines: links.map((one) => one.id as string) };
    expect(await confirm(a)).toMatchObject({ ok: true });
    const [b, c] = [await draft(10, line), await draft(4, line)];
    expect(await twice(b)).toBe([
      `Line 1 of ${number} asks for 10 DESK (piece). Ordered already: ${a.number}: 10. This order asks for 10 (its lines: 1). These drafts ask for it too: ${c.number}: 4.`,
      'Nothing was confirmed. Lower the quantity or take the request off the line. If all of it is wanted all the same, tick Confirm Anyway.',
    ].join('\n'));

    const other = await draft(1);
    expect(await room.pressTicked('erp_purchase_order', 'erp_confirm_purchase_orders', [b.id, other.id], 'purchasing')).toMatchObject({
      ok: true, data: { succeeded: [other.id], failed: [{ id: b.id, message: expect.stringContaining('Not confirmed. Open the order and press Confirm there') }] },
    });
    expect([await statusOf(b), await statusOf(other)]).toEqual(['draft', 'confirmed']);

    expect(await confirm(b, { confirm_anyway: true })).toMatchObject({ ok: true });
    expect(await room.stillAsked(line)).toEqual([20, 0]);
    await reopen(b);
    await edit(b, { price: 12.5 });
    expect(await confirm(b)).toMatchObject({ ok: true });
    await reopen(b);
    await edit(b, { quantity: 12 });
    await twice(b, `Ordered already: ${a.number}: 10. This order asks for 12 (its lines: 1).`);
  });

  describe('EX-02-155 confirmed anyway, and who did so', () => {
    const kept = async (order: Order) => {
      const [{ confirmed_anyway_by, confirmed_anyway_at, ordered_already, drafts_asking_too }] = await room.rows('erp_purchase_order', { id: order.id });
      return { by: confirmed_anyway_by, at: confirmed_anyway_at, ordered: ordered_already, drafts: drafts_asking_too };
    };
    const nothing = { by: null, at: null, ordered: null, drafts: null };
    const purchaser = async () => (await room.call('purchasing', 'GET', '/auth/get-session')).data.user.id as string;

    it('the order keeps who, when and the orders that the message named, until the next Confirm', async () => {
      const { number, line } = await requested();
      const a = await confirmed(10, line);
      const [b, c] = [await draft(10, line), await draft(4, line)];
      await draft(0, line); // asks for nothing
      expect(await twice(b)).toContain(`These drafts ask for it too: ${c.number}: 4.`);
      expect(await kept(b)).toEqual(nothing);

      const before = Date.now();
      expect(await confirm(b, { confirm_anyway: true })).toMatchObject({ ok: true });
      const says = { by: await purchaser(), at: expect.anything(), ordered: `1 · DESK: ${a.number}: 10`, drafts: `1 · DESK: ${c.number}: 4` };
      expect(await kept(b)).toEqual(says);
      const at = new Date((await kept(b)).at as string).getTime();
      expect(at).toBeGreaterThanOrEqual(before - 1000);
      expect(at).toBeLessThanOrEqual(Date.now() + 1000);
      await reopen(b);
      expect(await kept(b)).toEqual(says);
      expect(await confirm(b)).toMatchObject({ ok: true });
      expect(await kept(b)).toEqual(nothing);
    });

    it('nothing is kept where nothing was asked, though it was ticked, nor of an order confirmed from the list', async () => {
      const { line } = await requested();
      const a = await draft(10, line);
      expect(await confirm(a, { confirm_anyway: true })).toMatchObject({ ok: true });
      expect(await kept(a)).toEqual(nothing);

      const b = await draft(10, line);
      expect(await confirm(b, { confirm_anyway: true })).toMatchObject({ ok: true });
      expect(await kept(b)).toMatchObject({ ordered: expect.stringContaining(`${a.number}: 10`), drafts: null });
      await reopen(b);
      expect(await room.pressTicked('erp_purchase_order', 'erp_confirm_purchase_orders', [b.id], 'purchasing')).toMatchObject({ ok: true, data: { succeeded: [b.id] } });
      expect(await kept(b)).toEqual(nothing);
    });

    it('it is who confirmed it, not who wrote it', async () => {
      const { line } = await requested();
      await confirmed(10, line);
      const written = await room.stack.apiAs(owner, 'POST', '/data/erp_purchase_order', { supplier: room.idOf('MILL'), warehouse: room.idOf('MAIN') });
      expect(written.status).toBe(201);
      const { record } = (await written.json()) as { record: { id: string } };
      const b = { id: record.id } as Order;
      await room.create('purchasing', 'erp_purchase_order_line', { purchase_order: b.id, item: room.idOf('DESK'), quantity: 10, purchase_request_line: line });
      expect(await confirm(b, { confirm_anyway: true })).toMatchObject({ ok: true });
      const [{ created_by }] = await room.rows('erp_purchase_order', { id: b.id });
      expect(created_by).not.toBe(await purchaser());
      expect((await kept(b)).by).toBe(await purchaser());
    });

    it('the lines of the order stand by their number, the second before the tenth', async () => {
      const { line } = await requested();
      const a = await confirmed(10, line);
      const b = await draft(Array.from({ length: 11 }, () => 1), line);
      await twice(b, 'This order asks for 11 (its lines: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11).');
      expect(await confirm(b, { confirm_anyway: true })).toMatchObject({ ok: true });
      expect((await kept(b)).ordered).toBe(`1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 · DESK: ${a.number}: 10`);
    });

    it('it keeps as many request lines as the message names, and how many more there were', async () => {
      const { number, lines } = await room.requested(Array.from({ length: 22 }, () => ['DESK', 1] as [string, number]));
      const all = (some = lines) => room.draftOrder('purchase', { with: 'MILL', lines: some.map((purchase_request_line) => ({ item: 'DESK', quantity: 1, purchase_request_line })) }) as Promise<Order>;
      const [a, b] = [await all(), await all()];
      const c = await all(lines.slice(0, 1));
      expect(await confirm(a)).toMatchObject({ ok: true });
      expect(await confirm(b, { confirm_anyway: true })).toMatchObject({ ok: true });
      const says = await kept(b);
      expect((says.ordered as string).split('\n')).toEqual([...Array.from({ length: 20 }, (_, i) => `${i + 1} · DESK: ${a.number}: 1`), '(+2)']);
      expect(says.drafts).toBe(`1 · DESK: ${c.number}: 1`);
    });

    it('nobody writes it, and a copy of the order has none of it', async () => {
      const { line } = await requested();
      await confirmed(10, line);
      const b = await draft(10, line);
      expect(await confirm(b, { confirm_anyway: true })).toMatchObject({ ok: true });
      const before = await kept(b);
      await reopen(b);
      await room.call('purchasing', 'PATCH', `/data/erp_purchase_order/${b.id}`, { ordered_already: 'nothing', confirmed_anyway_by: null, confirmed_anyway_at: null });
      expect(await kept(b)).toEqual(before);
      const known = (await room.rows('erp_purchase_order')).map(({ id }) => id);
      expect(await room.press('erp_purchase_order', 'erp_copy_purchase_order', b.id, 'purchasing')).toMatchObject({ ok: true });
      const copy = (await room.rows('erp_purchase_order')).find(({ id }) => !known.includes(id))!;
      expect(await kept({ id: copy.id } as Order)).toEqual(nothing);
    });
  });

  it('nothing is asked for what fits, nor where no other order counts for anything', async () => {
    const [fits, alone] = [await requested(), await requested()];
    await confirmed(6, fits.line);
    await confirmed(4, fits.line);
    expect(await room.stillAsked(fits.line)).toEqual([10, 0]);
    const cancelled = await confirmed(10, alone.line);
    await room.did('purchase', 'cancel', cancelled);
    await draft(9, alone.line); // a draft counts for nothing
    await confirmed(12, alone.line);
    expect(await room.stillAsked(alone.line)).toEqual([12, 0]);
  });

  it('a closed order counts for what it has received, and asks anew when it is reopened', async () => {
    const { line } = await requested();
    const a = await closedWithSeven(line);
    await twice(await draft(4, line), `Ordered already: ${a.number}: 7. This order asks for 4 (its lines: 1).`);
    const b = await confirmed(3, line);
    await reopen(a);
    await twice(a, `Ordered already: ${b.number}: 3. This order asks for 10 (its lines: 1).`);
    await edit(a, { quantity: 7 });
    expect(await confirm(a)).toMatchObject({ ok: true });
    // Confirmed for it again, so its price can change without a question.
    expect(await confirm(await draft(1, line), { confirm_anyway: true })).toMatchObject({ ok: true });
    await reopen(a);
    await edit(a, { price: 3 });
    expect(await confirm(a)).toMatchObject({ ok: true });
  });

  it('an order that was reopened and closed as it stood asks anew too', async () => {
    const { line } = await requested();
    const a = await confirmed(10, line);
    await reopen(a);
    await room.did('purchase', 'close', a);
    await confirmed(10, line);
    await reopen(a);
    await twice(a);
  });

  it('a line that gets the request line after it was confirmed asks for all of it', async () => {
    const { line } = await requested();
    const a = await confirmed(10, line);
    const b = await confirmed(10);
    await reopen(b);
    await edit(b, { purchase_request_line: line });
    await twice(b, `Ordered already: ${a.number}: 10. This order asks for 10 (its lines: 1).`);
  });

  it('a line that lost the request line and got it back asks for all of it, also when another one stood on it between', async () => {
    for (const between of ['none', 'another'] as const) {
      const { line } = await requested();
      const [a, b] = [await draft(10, line), await confirmed(10, line)];
      await reopen(b);
      await edit(b, { purchase_request_line: between === 'none' ? null : (await requested()).line });
      expect(await confirm(a), between).toMatchObject({ ok: true });
      await edit(b, { purchase_request_line: line });
      await twice(b, `Ordered already: ${a.number}: 10. This order asks for 10 (its lines: 1).`);
    }
  });

  it('the lines of one order for the same request line are taken together', async () => {
    const { line } = await requested();
    const a = await confirmed([2, 3], line);
    await twice(await draft([3, 3], line), `Ordered already: ${a.number}: 5. This order asks for 6 (its lines: 1, 2).`);
    const b = await confirmed([3, 2], line);
    // Moved from one line to the other: no more than before. One more: more than before.
    await reopen(b);
    await edit(b, { quantity: 1 });
    await room.edit('purchase', b.lines[1], { quantity: 4 });
    expect(await confirm(b)).toMatchObject({ ok: true });
    await reopen(b);
    await edit(b, { quantity: 2 });
    await twice(b, `Ordered already: ${a.number}: 5. This order asks for 6 (its lines: 1, 2).`);
  });

  it('a line in another unit is counted in base units, and a draft that asks for half a piece up to a whole one', async () => {
    const { number, lines: [line, second] } = await room.requested([['SCREW', 500], ['DESK', 10]]);
    const screws = (quantity: number, unit: string) => room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity, unit, purchase_request_line: line }] } as never) as Promise<Order>;
    const a = await screws(2, UNITS.box);
    expect(await confirm(a)).toMatchObject({ ok: true });
    const b = await screws(1, UNITS.box);
    await twice(b, `Line 1 of ${number} asks for 500 SCREW (piece). Ordered already: ${a.number}: 400. This order asks for 200 (its lines: 1).`);
    await edit(b, { quantity: 100, unit: UNITS.piece });
    expect(await confirm(b)).toMatchObject({ ok: true });

    await confirmed(10, second);
    const [half, wanted] = [await draft(2.5, second), await draft(1, second)];
    await twice(wanted, `These drafts ask for it too: ${half.number}: 3.`);
  });

  it('every request line that is ordered twice is named, in the order of the requests, and with more than twenty how many more', async () => {
    const few = [await requested(), await requested(3)];
    for (const { line } of few) await confirmed(3, line);
    const both = await room.draftOrder('purchase', { with: 'MILL', lines: [...few].reverse().map(({ line }) => ({ item: 'DESK', quantity: 8, purchase_request_line: line })) }) as Order;
    const lines = (await twice(both)).split('\n');
    expect(lines.map((line) => line.split(' asks for')[0])).toEqual([`Line 1 of ${few[0].number}`, `Line 1 of ${few[1].number}`, expect.stringContaining('Nothing was confirmed.')]);

    const many = await room.requested(Array.from({ length: 22 }, () => ['DESK', 1] as [string, number]));
    const all = () => room.draftOrder('purchase', { with: 'MILL', lines: many.lines.map((purchase_request_line) => ({ item: 'DESK', quantity: 1, purchase_request_line })) }) as Promise<Order>;
    expect(await confirm(await all())).toMatchObject({ ok: true });
    const said = (await twice(await all())).split('\n');
    expect(said).toHaveLength(22);
    expect(said[20]).toBe('And 2 more.');
  });

  it('a line that was deleted from a reopened order and comes back from the recycle bin is as one that was never confirmed', async () => {
    const { line } = await requested();
    const a = await confirmed([10, 1], line);
    await reopen(a);
    expect(await room.call('purchasing', 'DELETE', `/data/erp_purchase_order_line/${a.lines[0]}`)).toMatchObject({ ok: true });
    expect(await room.stillAsked(line)).toEqual([1, 9]);
    const b = await confirmed(9, line);
    const [entry] = await room.rows('sys_recycle_bin', { object_name: 'erp_purchase_order_line', record_id: a.lines[0] });
    expect((await room.stack.apiAs(owner, 'POST', `/data/erp_purchase_order_line/recycle-bin/${entry.id}/restore`, {})).status).toBe(200);
    // It is as one that was never confirmed, and counts for nothing until Confirm.
    expect(await room.stillAsked(line)).toEqual([10, 0]);
    const [[restored], [fresh]] = await Promise.all([a.lines[0], (await draft(10, line)).lines[0]].map((id) => room.rows('erp_purchase_order_line', { id })));
    const { id, purchase_order, line_number, name, created_at, created_by, updated_at, updated_by, ...as } = fresh;
    expect(restored).toMatchObject(as);
    await twice(a, `Ordered already: ${b.number}: 9. This order asks for 11 (its lines: 1, 2).`);
    expect(await room.call('purchasing', 'DELETE', `/data/erp_purchase_order_line/${a.lines[0]}`)).toMatchObject({ ok: true });
    expect(await confirm(a)).toMatchObject({ ok: true });
  });

  it('a request line in another unit than the base unit is compared in base units', async () => {
    const { number, lines: [line] } = await room.requested([['SCREW', 2, { unit: UNITS.box }]]);
    const screws = async (...lines: [number, string][]) =>
      (await room.draftOrder('purchase', { with: 'MILL', lines: lines.map(([quantity, unit]) => ({ item: 'SCREW', quantity, unit, purchase_request_line: line })) } as never)) as Order;
    const a = await screws([1, UNITS.box]);
    expect(await confirm(a)).toMatchObject({ ok: true });
    const b = await screws([200, UNITS.piece]);
    expect(await confirm(b)).toMatchObject({ ok: true });
    await twice(await screws([1, UNITS.piece]), `Line 1 of ${number} asks for 400 SCREW (piece). Ordered already: ${a.number}: 200, ${b.number}: 200. This order asks for 1 (its lines: 1).`);
  });

  it('a reopened order counts for what it has ordered and is not named among the drafts', async () => {
    const { line } = await requested();
    const a = await confirmed(6, line);
    await reopen(a);
    const c = await draft(2, line);
    expect(await twice(await draft(5, line))).toContain(`Ordered already: ${a.number}: 6. This order asks for 5 (its lines: 1). These drafts ask for it too: ${c.number}: 2.`);
  });

  it('a closed order that has nothing open asks anew too', async () => {
    const { line } = await requested();
    const a = await confirmed(10, line);
    const receipt = await room.received({ with: 'MILL', lines: [{ for: a.lines[0], quantity: 10 }] });
    await room.cameBack('purchase', receipt, room.some(receipt, 4));
    await room.did('purchase', 'close', a);
    const b = await confirmed(4, line);
    await reopen(a);
    await twice(a, `Ordered already: ${b.number}: 4. This order asks for 10 (its lines: 1).`);
  });

  it('nobody writes what a line was confirmed for', async () => {
    const { line } = await requested();
    const a = await closedWithSeven(line);
    await confirmed(3, line);
    await reopen(a);
    await room.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${a.lines[0]}`, { asks_request_anew: false });
    await twice(a);
  });

  it('a line from before the update counts as confirmed for the request line that it names', async () => {
    const { line } = await requested();
    const [a, b] = [await confirmed(10, line), await draft(10, line)];
    expect(await confirm(b, { confirm_anyway: true })).toMatchObject({ ok: true });
    const before = (values: Record<string, unknown>) =>
      room.stack.kernel.getService<any>('objectql').update('erp_purchase_order_line', { asks_request_anew: null, ...values }, { where: { id: b.lines[0] }, multi: true, context: { isSystem: true } });
    await before({});
    await reopen(b);
    await edit(b, { price: 5 });
    expect(await confirm(b)).toMatchObject({ ok: true });
    await before({});
    await reopen(b);
    await edit(b, { quantity: 11 });
    await twice(b, `Ordered already: ${a.number}: 10. This order asks for 11 (its lines: 1).`);
  });
});
