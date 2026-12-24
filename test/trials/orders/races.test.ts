import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import { allAtOnce, outcomes } from '../../kit/concurrency';
import { runOrderroom } from '../../orders/orderroom';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const jitter = () => later(Math.random() * 25);

// The races under *To try in the skeleton PR* of docs/stages/02/design.md and those of docs/stages/02/trials.md, with the probes and the lock of
// src/posting/posting.ts. What came out is in docs/stages/02/trials.md.
describe('orders with several people at once', () => {
  let room: Awaited<ReturnType<typeof runOrderroom>>;
  let sales: User[];
  let clerks: User[];
  let buyers: User[];
  let next = 0;
  beforeAll(async () => {
    room = await runOrderroom('test/trials/orders/objectstack.config.ts');
    sales = await room.app.users(20, 'erp_sales');
    clerks = await room.app.users(20, 'erp_stock_clerk');
    buyers = await room.app.users(10, 'erp_purchasing');
  });
  afterAll(() => room?.close());

  /** A new item for each round, so that one round leaves nothing to the next. */
  const newItem = async (batches: string[] = []) => {
    const code = `T${++next}`;
    const batch_tracked = batches.length > 0;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0, batch_tracked, preferred_supplier: room.idOf('MILL') })).id);
    for (const batch of batches) await room.batch(code, `${code}-${batch}`);
    return code;
  };
  const order = (item: string, quantity: number, by = sales[0]) => room.draftOrder('sales', { with: 'NORTH', lines: [{ item, quantity }] }, by);
  const confirm = (id: string, by: User) => room.press('erp_sales_order', 'probe_confirm', id, by);
  /** A draft that brings or takes a quantity for each order line. */
  const goods = async (document: 'delivery' | 'purchase_receipt', lines: { order_line: string; quantity: number; batch?: string }[]) => {
    const party = document === 'delivery' ? { customer: room.idOf('NORTH') } : { supplier: room.idOf('MILL') };
    const { id } = await room.create('clerk', `erp_${document}`, { ...party, warehouse: room.idOf('MAIN') });
    for (const { batch, ...line } of lines) await room.create('clerk', `erp_${document}_line`, { [document]: id, unit: UNITS.piece, ...line, ...(batch ? { batch: room.idOf(batch) } : {}) });
    return id as string;
  };
  const post = (document: 'delivery' | 'purchase_receipt', id: string, by: User) =>
    room.press(`erp_${document}`, `probe_post_${document === 'delivery' ? 'delivery' : 'receipt'}`, id, by);
  const issue = (id: string, by: User) => room.press('erp_stock_movement', 'probe_post_movement', id, by);
  const held = async (item: string) => {
    const sum = async (object: string, field: string) => (await room.rows(object, { item: room.idOf(item) })).reduce((total, row) => total + Number(row[field]), 0);
    return { reserved: await sum('erp_sales_order_line', 'reserved_quantity'), on_hand: await sum('erp_stock_balance', 'on_hand') };
  };
  const rounds = async (count: number, play: (round: number) => Promise<void>) => {
    for (let round = 0; round < count; round++) await play(round);
    await room.addsUp();
  };

  it('40 orders of 3 confirmed with 50 on hand reserve 50', () =>
    rounds(3, async () => {
      const item = await newItem();
      await room.receive('MAIN', [{ item, quantity: 50 }]);
      const orders = await Promise.all(Array.from({ length: 40 }, (_, i) => order(item, 3, sales[i % 20])));
      const answers = await Promise.all(orders.map(({ id }, i) => confirm(id, sales[i % 20])));
      expect(outcomes(answers)).toEqual({ ok: 40 });
      expect(await held(item)).toEqual({ reserved: 50, on_hand: 50 });
    }), 180_000);

  it('issues from two batches of what is partly reserved never leave less than is reserved', () =>
    rounds(6, async () => {
      const item = await newItem(['A', 'B']);
      await room.receive('MAIN', ['A', 'B'].map((batch) => ({ item, batch: `${item}-${batch}`, quantity: 10 })));
      expect(await confirm((await order(item, 15)).id, sales[0])).toMatchObject({ ok: true, data: { reserved: 15 } });
      const issues = await Promise.all(Array.from({ length: 10 }, (_, i) => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item, batch: `${item}-${'AB'[i % 2]}`, quantity: 5 }] })));
      const answers = await allAtOnce(clerks.slice(0, 10), (clerk, i) => issue(issues[i].id, clerk));
      expect(outcomes(answers)).toMatchObject({ ok: 1 });
      expect(await held(item)).toEqual({ reserved: 15, on_hand: 15 });
    }), 180_000);

  it('a receipt that reserves a batch for one order, beside Confirm of another and an issue from another batch', () =>
    rounds(15, async () => {
      const item = await newItem(['OLD', 'NEW']);
      await room.receive('MAIN', [{ item, batch: `${item}-OLD`, quantity: 10 }]);
      const waits = await order(item, 10);
      const other = await order(item, 15, sales[1]);
      const bought = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item, quantity: 10, sales_order_line: waits.lines[0] }] });
      // Both were confirmed while there was nothing.
      for (const [object, id] of [['erp_sales_order', waits.id], ['erp_purchase_order', bought.id]])
        await room.app.database.query(`update "${object}" set status = 'confirmed' where id = '${id}'`);
      for (const [object, id] of [['erp_sales_order_line', waits.lines[0]], ['erp_purchase_order_line', bought.lines[0]]])
        await room.app.database.query(`update "${object}" set ordered_quantity = 10, open_quantity = 10 where id = '${id}'`);
      const receipt = await goods('purchase_receipt', [{ order_line: bought.lines[0], quantity: 10, batch: `${item}-NEW` }]);
      const { id: taken } = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item, batch: `${item}-OLD`, quantity: 4 }] });
      const [received, confirmed, issued] = await Promise.all([
        jitter().then(() => post('purchase_receipt', receipt, clerks[0])),
        jitter().then(() => confirm(other.id, sales[1])),
        jitter().then(() => issue(taken, clerks[1])),
      ]);
      expect([received.ok, confirmed.ok], `${received.message} ${confirmed.message}`).toEqual([true, true]);
      if (!issued.ok) expect(issued.code).toBe('RESERVED_FOR_OTHERS');
      const { reserved, on_hand } = await held(item);
      expect(on_hand).toBe(issued.ok ? 16 : 20);
      // The order that the goods were bought for has them, and the other one what was free: never more than is there.
      expect(Number((await room.rows('erp_sales_order_line', { id: waits.lines[0] }))[0].reserved_quantity)).toBe(10);
      expect(reserved).toBe(issued.ok ? 16 : 20);
    }), 180_000);

  it('ten deliveries of 3 for one order of 10: three are posted', () =>
    rounds(3, async () => {
      const item = await newItem();
      await room.receive('MAIN', [{ item, quantity: 100 }]);
      const { id, lines: [order_line] } = await order(item, 10);
      await confirm(id, sales[0]);
      const drafts = await Promise.all(Array.from({ length: 10 }, () => goods('delivery', [{ order_line, quantity: 3 }])));
      expect(outcomes(await allAtOnce(clerks.slice(0, 10), (clerk, i) => post('delivery', drafts[i], clerk)))).toEqual({ ok: 3, MORE_THAN_ORDERED: 7 });
      expect(await held(item)).toEqual({ reserved: 1, on_hand: 91 });
    }), 180_000);

  it('an order is reopened after a delivery of it, or the delivery is refused', () =>
    rounds(15, async () => {
      const item = await newItem();
      await room.receive('MAIN', [{ item, quantity: 5 }]);
      const { id, lines: [order_line] } = await order(item, 5);
      await confirm(id, sales[0]);
      const draft = await goods('delivery', [{ order_line, quantity: 5 }]);
      const [posted, reopened] = await Promise.all([jitter().then(() => post('delivery', draft, clerks[0])), jitter().then(() => room.press('erp_sales_order', 'probe_reopen', id, sales[0]))]);
      expect(reopened).toMatchObject({ ok: true, data: { reopened: true } });
      if (!posted.ok) expect(posted.code).toBe('ORDER_NOT_READY');
      expect(await held(item)).toEqual(posted.ok ? { reserved: 0, on_hand: 0 } : { reserved: 5, on_hand: 5 });
    }), 180_000);

  it('20 orders of the same two items in opposite order are all confirmed and all delivered', () =>
    rounds(2, async () => {
      const items = [await newItem(['A']), await newItem()];
      await room.receive('MAIN', [{ item: items[0], batch: `${items[0]}-A`, quantity: 100 }, { item: items[1], quantity: 100 }]);
      const turned = (i: number) => (i % 2 ? items : [...items].reverse());
      const orders = await Promise.all(sales.map((by, i) => room.draftOrder('sales', { with: 'NORTH', lines: turned(i).map((item) => ({ item, quantity: 2 })) }, by)));
      expect(outcomes(await allAtOnce(sales, (by, i) => confirm(orders[i].id, by)))).toEqual({ ok: 20 });
      const drafts = await Promise.all(orders.map(({ lines }, i) => goods('delivery', lines.map((order_line, k) => ({ order_line, quantity: 2, batch: turned(i)[k] === items[0] ? `${items[0]}-A` : undefined })))));
      expect(outcomes(await allAtOnce(clerks, (by, i) => post('delivery', drafts[i], by)))).toEqual({ ok: 20 });
      for (const item of items) expect(await held(item)).toEqual({ reserved: 0, on_hand: 60 });
    }), 180_000);

  it('Order pressed ten times at once on one level makes one order', () =>
    rounds(5, async () => {
      const item = await newItem();
      const { id } = await room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf('MAIN'), minimum: 5, target: 20 });
      const answers = await allAtOnce(buyers, (buyer) => room.pressTicked('erp_reorder_level', 'probe_order', [id], buyer));
      expect(outcomes(answers)).toEqual({ ok: 10 });
      expect(answers.reduce((made, { data }) => made + data.made, 0)).toBe(1);
      expect((await room.rows('erp_purchase_order_line', { item: room.idOf(item) })).map(({ quantity }) => Number(quantity))).toEqual([20]);
    }), 180_000);

  it('an order line is deleted, or a delivery line is saved for it, never both', () => {
    const ends: Record<string, number> = {};
    return rounds(40, async () => {
      const { lines: [order_line] } = await order('DESK', 1);
      const { id: delivery } = await room.create('clerk', 'erp_delivery', { customer: room.idOf('NORTH'), warehouse: room.idOf('MAIN') });
      const [deleted, saved]: Answer[] = await Promise.all([
        jitter().then(() => sales[0].call('DELETE', `/data/erp_sales_order_line/${order_line}`)),
        jitter().then(() => clerks[0].call('POST', '/data/erp_delivery_line', { delivery, order_line, quantity: 1, unit: UNITS.piece })),
      ]);
      const left = { order: (await room.rows('erp_sales_order_line', { id: order_line })).length, delivery: (await room.rows('erp_delivery_line', { delivery })).length };
      const end = `${deleted.ok ? 'deleted' : 'kept'}, ${saved.ok ? 'saved' : 'refused'}: ${left.order} order line, ${left.delivery} delivery line`;
      ends[end] = (ends[end] ?? 0) + 1;
    }).then(() => {
      console.log('order line deleted beside a delivery line:', ends);
      expect(Object.keys(ends).filter((end) => end.startsWith('deleted, saved') || end.includes('0 order line, 1'))).toEqual([]);
    });
  }, 180_000);

  it('a sales order line is deleted, or a purchase order line is saved for it, never both', () =>
    rounds(20, async () => {
      const { lines: [sales_order_line] } = await order('DESK', 1);
      const { id: purchase_order } = await room.create('purchasing', 'erp_purchase_order', { supplier: room.idOf('MILL'), currency: 'USD' });
      await Promise.all([
        jitter().then(() => sales[0].call('DELETE', `/data/erp_sales_order_line/${sales_order_line}`)),
        jitter().then(() => buyers[0].call('POST', '/data/erp_purchase_order_line', { purchase_order, item: room.idOf('DESK'), warehouse: room.idOf('MAIN'), quantity: 1, unit: UNITS.piece, sales_order_line })),
      ]);
      const left = await room.rows('erp_sales_order_line', { id: sales_order_line });
      for (const line of await room.rows('erp_purchase_order_line', { purchase_order })) if (line.sales_order_line) expect(left).toHaveLength(1);
    }), 180_000);

  it('20 people add a line to one draft order, and its total has them all', () =>
    rounds(3, async () => {
      const { id } = await room.draftOrder('sales', { with: 'NORTH', lines: [] }, sales[0]);
      const answers = await allAtOnce(sales, (by, i) => room.addOrderLine('sales', id, { item: 'DESK', quantity: i + 1, price: 1.5 }, by));
      expect(outcomes(answers)).toEqual({ ok: 20 });
      expect(Number((await room.rows('erp_sales_order', { id }))[0].total)).toBe(315);
    }), 180_000);
});
