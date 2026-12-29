import { Client } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { confirming } from '../orders/confirming/acts';
import { runOrderroom } from '../orders/orderroom';

/** Rules 30 to 32 and 41 of docs/stages/02/design.md, with several people at once. */
describe('Confirming and reserving with several people at once', () => {
  let room: Awaited<ReturnType<typeof runOrderroom>> & ReturnType<typeof confirming>;
  let sellers: User[];
  let buyers: User[];
  beforeAll(async () => {
    const orders = await runOrderroom();
    room = { ...orders, ...confirming(orders) };
    sellers = await room.app.users(40, 'erp_sales');
    buyers = await room.app.users(3, 'erp_purchasing');
  });
  afterAll(() => room?.close());
  afterEach(() => room.ordersAddUp());

  /** Items of their own for each story, so that it starts with empty stock. */
  let items = 0;
  const newDesk = async (inMain: number) => {
    const code = `DESK-${++items}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
    await room.receive('MAIN', [{ item: code, quantity: inMain }]);
    return code;
  };
  const drafts = (count: number, lines: (i: number) => { item: string; quantity: number }[]) =>
    Promise.all(Array.from({ length: count }, (_, i) => room.draftOrder('sales', { with: i % 2 ? 'SOUTH' : 'NORTH', lines: lines(i) }, sellers[i % sellers.length])));
  const reservedOf = async (item: string) =>
    (await room.rows('erp_sales_order_line', { item: room.idOf(item) })).map(({ reserved_quantity }) => Number(reserved_quantity)).sort((a, b) => b - a);

  /** Runs `story` while someone else holds a row, and lets go of it after the story, which can wait until so many sessions wait for a lock. What it starts and does not await goes on. */
  const whileHeld = async <T>(table: string, id: string, story: (waiting: (sessions: number) => Promise<void>) => Promise<T>) => {
    const waiting = async (sessions: number) =>
      expect.poll(async () => (await room.app.database.query("select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")).length, { timeout: 10_000 }).toBe(sessions);
    const holder = new Client({ connectionString: room.app.database.url });
    await holder.connect();
    try {
      await holder.query('begin');
      await holder.query(`select 1 from ${table} where id = $1 for update`, [id]);
      const told = await story(waiting);
      await holder.query('commit');
      return told;
    } finally {
      await holder.end();
    }
  };

  it('EX-02-13 forty orders at once', async () => {
    for (let round = 0; round < 3; round++) {
      const desk = await newDesk(50);
      const orders = await drafts(40, () => [{ item: desk, quantity: 3 }]);
      expect(outcomes(await allAtOnce(sellers, (seller, i) => room.act('sales', 'confirm', orders[i], {}, seller)))).toEqual({ ok: 40 });
      expect(await reservedOf(desk)).toEqual([...Array(16).fill(3), 2, ...Array(23).fill(0)]);
      expect(await room.free(desk)).toBe(0);
    }
  });

  it('orders with the same items in opposite order do not block each other', async () => {
    const pair = [await newDesk(100), await newDesk(100)];
    const orders = await drafts(40, (i) => (i % 2 ? pair : [...pair].reverse()).map((item) => ({ item, quantity: 2 })));
    const all = (button: 'confirm' | 'release' | 'reserve') => allAtOnce(sellers, (seller, i) => room.act('sales', button, orders[i], {}, seller));
    for (const button of ['confirm', 'release', 'reserve'] as const) {
      expect(outcomes(await all(button))).toEqual({ ok: 40 });
      for (const item of pair) expect(await room.free(item)).toBe(button === 'release' ? 100 : 20);
    }
  });

  it.each(['confirm', 'reserve', 'release', 'close', 'cancel'] as const)('Reopen beside %s: one after the other, and nothing is reserved on an order that is not live', async (beside) => {
    const desk = await newDesk(1000);
    for (let round = 0; round < 10; round++) {
      const [order] = await drafts(1, () => [{ item: desk, quantity: 3 }]);
      await room.did('sales', 'confirm', order);
      const answers = await allAtOnce(sellers.slice(0, 6), (seller, i) => room.act('sales', i % 2 ? beside : 'reopen', order, {}, seller));
      expect(answers.some(({ ok }) => ok)).toBe(true);
      expect(Object.keys(outcomes(answers)).filter((code) => !/^(ok|ORDER_(IS_DRAFT|ALREADY_CONFIRMED|IS_CLOSED|IS_CANCELLED))$/.test(code))).toEqual([]);
      // Everything about open and reserved in each state: test/orders/balance-of-orders.ts.
      await room.ordersAddUp();
    }
  });

  it.each([['close', 'closed'], ['cancel', 'cancelled'], ['release', 'confirmed']] as const)('%s while somebody confirms the same draft: both are done', async (button, status) => {
    const [order] = await drafts(1, () => [{ item: 'DESK', quantity: 1 }]);
    const [confirms, ends] = await whileHeld('erp_sales_order', order.id, async (waiting) => {
      const first = room.act('sales', 'confirm', order, {}, sellers[0]);
      await waiting(1);
      const second = room.act('sales', button, order, {}, sellers[1]);
      await waiting(2);
      return [first, second];
    });
    for (const answer of [await confirms, await ends]) expect(answer, answer.message).toMatchObject({ ok: true });
    expect((await room.head('sales', order)).status).toBe(status);
  });

  it('a line changed while its order is confirmed is part of it or refused', async () => {
    const desk = await newDesk(1000);
    for (let round = 0; round < 10; round++) {
      const [order] = await drafts(1, () => [{ item: desk, quantity: 3 }]);
      const [confirmed, changed] = await allAtOnce(sellers.slice(0, 2), (seller, i) =>
        i ? seller.call('PATCH', `/data/erp_sales_order_line/${order.lines[0]}`, { quantity: 5 }) : room.act('sales', 'confirm', order, {}, seller));
      expect(confirmed.ok).toBe(true);
      const quantity = changed.ok ? 5 : 3;
      expect(await room.line('sales', order.lines[0])).toMatchObject({ ordered: quantity, open: quantity, reserved: quantity });
    }
  });

  // The form was opened before the other two, and nothing was changed in it. When its write comes last, it would put the old party back on a confirmed order. The
  // database does not promise that it comes last: whoever waits may be let in before somebody who came earlier. Then the order is still a draft, and Confirm takes it
  // as the form has left it. So this goes on until the form was last.
  it.each([
    { side: 'sales', people: () => sellers, party: 'customer', was: 'NORTH', becomes: 'SOUTH', others: { delivery_address: 'Dock 1' } },
    { side: 'purchase', people: () => buyers, party: 'supplier', was: 'MILL', becomes: 'PAINTCO', others: {} },
  ] as const)('a form saved as it was opened is refused when somebody changed the $party and somebody else confirmed: $side', async ({ side, people, party, was, becomes, others }) => {
    const [saves, changes, confirms] = people();
    const saved = async () => {
      const order = await room.draftOrder(side, { with: was, ...others, note: 'first', lines: [{ item: 'DESK', quantity: 3 }] }, saves);
      const path = `/data/erp_${side}_order/${order.id}`;
      const [changed, confirmed, form] = await Promise.all(await whileHeld(`erp_${side}_order`, order.id, async (waiting) => {
        const begun = [changes.call('PATCH', path, { [party]: room.idOf(becomes), note: 'second' })];
        await waiting(1);
        begun.push(room.act(side, 'confirm', order, {}, confirms));
        await waiting(2);
        begun.push(saves.call('PATCH', path, { [party]: room.idOf(was), ...others, note: 'first' }));
        await waiting(3);
        return begun;
      }));
      expect([changed, confirmed]).toMatchObject([{ ok: true }, { ok: true }]);
      if (!form.ok) expect(form).toMatchObject({ status: 409, message: expect.stringContaining(`${order.number} has just been confirmed`) });
      const kept = form.ok ? { [party]: room.idOf(was), note: 'first' } : { [party]: room.idOf(becomes), note: 'second' };
      expect((await room.rows(`erp_${side}_order`, { id: order.id }))[0]).toMatchObject({ status: 'confirmed', ...kept });
      expect(await room.rows(`erp_${side}_order_line`, { id: order.lines[0] })).toMatchObject([{ [party]: kept[party] }]);
      return form.ok;
    };
    let tries = 1;
    while (await saved()) expect(++tries, 'the form was never last').toBeLessThanOrEqual(10);
  });

  it('a sales order line is deleted while a purchase order that names it on many lines is confirmed', async () => {
    const desk = await newDesk(1);
    for (let round = 0; round < 4; round++) {
      const [order] = await drafts(1, () => [{ item: desk, quantity: 12 }]);
      const purchase = await room.draftOrder('purchase', { with: 'MILL', lines: Array.from({ length: 12 }, () => ({ item: desk, quantity: 1, sales_order_line: order.lines[0] })) });
      const confirming = room.act('purchase', 'confirm', purchase);
      await new Promise((resolve) => setTimeout(resolve, round * 100));
      expect(await room.call('sales', 'DELETE', `/data/erp_sales_order_line/${order.lines[0]}`)).toMatchObject({ ok: true });
      expect(await confirming).toMatchObject({ ok: true });
      const lines = await room.rows('erp_purchase_order_line', { purchase_order: purchase.id });
      expect(lines.map((line) => line.sales_order_line)).toEqual(Array(12).fill(null));
    }
  });
});
