import { Client } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { makingMissing } from '../making/missing/acts';
import { workshop } from '../making/workshop';
import { runReserving } from '../orders/reserving/acts';

const open = async () => {
  const room = await runReserving();
  const work = { ...room, ...workshop(room) };
  return { ...work, ...makingMissing(work as never) };
};
const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

/** Rules 47, 49 and 128, when several people press at once: what is missing or low is made, requested or ordered once. */
describe('What is missing is made once, whoever presses', () => {
  let shop: Awaited<ReturnType<typeof open>>;
  let planners: User[];
  let sellers: User[];
  let buyers: User[];
  beforeAll(async () => {
    shop = await open();
    [planners, sellers, buyers] = await Promise.all([shop.app.users(10, 'erp_production'), shop.app.users(5, 'erp_sales'), shop.app.users(5, 'erp_purchasing')]);
  });
  afterAll(async () => {
    if (shop) expect(shop.app.serverLog()).not.toMatch(/deadlock/i);
    await shop?.close();
  });
  afterEach(async () => {
    await shop.workAddsUp();
    await shop.ordersAddUp();
  });

  let made = 0;
  /** An item of its own for each story, so that nothing of it is there. With a bill of 1 SCREW. */
  const newItem = async () => {
    const code = `MADE-${++made}`;
    shop.know(code, (await shop.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0, preferred_supplier: shop.idOf('MILL') })).id);
    const { id } = await shop.draftBill({ item: code, lines: [{ item: 'SCREW', quantity: 1 }] });
    expect(await shop.press('erp_bill_of_materials', 'erp_activate_bill', id, 'production')).toMatchObject({ ok: true });
    return code;
  };
  const level = (item: string) => shop.asking.level(item, 5, 40);
  /** Quantities on work orders, requests and purchase orders for an item, together. */
  const askedFor = async (item: string) => {
    const work = (await shop.rows('erp_work_order', { product: shop.idOf(item) })).map(({ quantity }) => Number(quantity));
    const lines = (await Promise.all(['erp_purchase_request_line', 'erp_purchase_order_line'].map((object) => shop.rows(object, { item: shop.idOf(item) })))).flat().map(({ quantity }) => Number(quantity));
    return [...work, ...lines].sort((a, b) => a - b);
  };

  it('two press Make on the same levels in opposite order, and so do ten', async () => {
    for (const many of [2, 2, 2, 10, 10]) {
      const items = [await newItem(), await newItem(), await newItem()];
      const levels = await Promise.all(items.map(level));
      const answers = await allAtOnce(planners.slice(0, many), (by, i) => shop.makeLow(i % 2 ? [...levels].reverse() : levels, by));
      expect(outcomes(answers)).toEqual({ ok: 1, NOTHING_TO_MAKE: many - 1 });
      for (const item of items) expect(await askedFor(item)).toEqual([40]);
    }
  });

  it('Make, Order and Request on one level at once: one of them asks for it', async () => {
    for (let round = 0; round < 8; round++) {
      const item = await newItem();
      const ticked = [await level(item)];
      const answers = await Promise.all([
        shop.makeLow(ticked, planners[0]), shop.pressTicked('erp_reorder_level', 'erp_order_low_stock', ticked, buyers[0]), shop.asking.requestLow(ticked, sellers[0]), shop.makeLow(ticked, planners[1]),
      ]);
      expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
      expect(await askedFor(item)).toEqual([40]);
    }
  });

  it('two press Make What Is Missing on one sales order, beside Request What Is Missing', async () => {
    for (let round = 0; round < 8; round++) {
      const items = [await newItem(), await newItem()];
      const { id } = await shop.confirmed('sales', { with: 'NORTH', lines: items.map((item) => ({ item, quantity: 7 })) });
      const answers = await Promise.all([
        shop.makeFor(id, planners[0]), later((round % 4) * 15).then(() => shop.makeFor(id, planners[1])),
        ...(round % 2 ? [later(round * 5).then(() => shop.asking.ask('missing', id, {}, sellers[0]))] : []),
      ]);
      expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
      for (const item of items) expect(await askedFor(item)).toEqual([7]);
    }
  });

  it('ten press Make and Request What Is Missing on one work order', async () => {
    for (let round = 0; round < 4; round++) {
      const [product, ...items] = [await newItem(), await newItem(), await newItem()];
      const order = await shop.draftWorkOrder({ product, quantity: 6, bill: null });
      for (const item of items) await shop.create('production', 'erp_work_order_material', { work_order: order.id, item: shop.idOf(item), base_quantity: 2 });
      expect(await shop.press('erp_work_order', 'erp_release_work_order', order.id, 'production')).toMatchObject({ ok: true });
      const answers = await allAtOnce(planners, (by, i) => (i % 3 === 2 ? shop.requestUnder(order.id, by) : shop.makeUnder(order.id, by)));
      expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
      for (const item of items) expect(await askedFor(item)).toEqual([12]);
    }
  });

  it('what a draft makes is not made again while somebody releases it, or while it is reported', async () => {
    for (let round = 0; round < 12; round++) {
      const item = await newItem();
      const { id, lines: [line] } = await shop.confirmed('sales', { with: 'NORTH', lines: [{ item, quantity: 5 }] });
      const ticked = [await level(item)];
      expect(await shop.makeFor(id, planners[0])).toMatchObject({ ok: true });
      const [draft] = await shop.rows('erp_work_order', { sales_order_line: line });
      const press = () => Promise.all([later(round * 8).then(() => shop.makeFor(id, planners[1])), later(round * 8).then(() => shop.makeLow(ticked, planners[2]))]);
      const [released, [again]] = await Promise.all([shop.press('erp_work_order', 'erp_release_work_order', draft.id, planners[3]), press()]);
      expect(released, released.message).toMatchObject({ ok: true });
      expect(again, `round ${round}`).toMatchObject({ ok: false, code: 'NOTHING_TO_MAKE' });
      expect(await askedFor(item)).toEqual([5, 40]);

      const [step] = await shop.rows('erp_work_order_operation', { work_order: draft.id });
      const [report, answers] = await Promise.all([shop.press('erp_work_order_operation', 'erp_report_operation', step.id, planners[3], { good_quantity: 5, report_anyway: true }), press()]);
      expect(report, report.message).toMatchObject({ ok: true });
      expect(outcomes(answers), `round ${round}`).toEqual({ NOTHING_TO_MAKE: 2 });
      expect(await askedFor(item)).toEqual([5, 40]);
    }
  }, 120_000);

  it('a draft order that is confirmed after the drafts were read, and before what is on its way is, is not taken off twice', async () => {
    const item = await newItem();
    const ticked = [await level(item)];
    const { id } = await shop.draftOrder('purchase', { with: 'MILL', lines: [{ item, quantity: 3 }] });
    const [holder, watcher] = [0, 1].map(() => new Client({ connectionString: shop.app.database.url }));
    for (const client of [holder, watcher]) await client.connect();
    try {
      // The drafts of orders are read, then those of requests, which has to wait here, and only then what is ordered.
      await holder.query('begin');
      await holder.query('lock table erp_purchase_request_line in access exclusive mode');
      const pressed = shop.makeLow(ticked, planners[2]);
      await expect.poll(async () => (await watcher.query("select 1 from pg_locks where relation = 'erp_purchase_request_line'::regclass and not granted")).rowCount, { timeout: 10_000 }).toBe(1);
      await shop.did('purchase', 'confirm', { id });
      await holder.query('commit');
      expect(await pressed).toMatchObject({ ok: true });
      expect(await askedFor(item)).toEqual([3, 37]);
    } finally {
      for (const client of [holder, watcher]) await client.end();
    }
  }, 60_000);

  it('a request that is withdrawn after the drafts were read, and before what is requested is, is taken off all the same', async () => {
    const item = await newItem();
    const ticked = [await level(item)];
    const { id } = await shop.asking.requested([[item, 3]]);
    const [holder, watcher] = [0, 1].map(() => new Client({ connectionString: shop.app.database.url }));
    for (const client of [holder, watcher]) await client.connect();
    try {
      // The drafts of work orders are the last of the drafts that are read.
      await holder.query('begin');
      await holder.query('lock table erp_work_order in access exclusive mode');
      const pressed = shop.makeLow(ticked, planners[2]);
      await expect.poll(async () => (await watcher.query("select 1 from pg_locks where relation = 'erp_work_order'::regclass and not granted")).rowCount, { timeout: 10_000 }).toBe(1);
      await shop.asking.asks('withdraw', id);
      await holder.query('commit');
      expect(await pressed).toMatchObject({ ok: true });
      expect(await askedFor(item)).toEqual([3, 37]);
    } finally {
      for (const client of [holder, watcher]) await client.end();
    }
  }, 60_000);

  it.each([
    ['submitted before what is requested is read, and withdrawn right after,', 'submit', 'withdraw'],
    ['withdrawn before what is requested is read, and submitted right after,', 'withdraw', 'submit'],
  ] as const)('a request that is %s is taken off once', async (_when, before, after) => {
    const item = await newItem();
    const ticked = [await level(item)];
    const { id } = await shop.asking.wanted([[item, 3]]);
    if (before === 'withdraw') await shop.asking.asks('submit', id);
    const [first, second, watcher] = [0, 1, 2].map(() => new Client({ connectionString: shop.app.database.url }));
    for (const client of [first, second, watcher]) await client.connect();
    const waits = (held: string) =>
      expect.poll(async () => (await watcher.query('select 1 from pg_locks where relation = $1::regclass and not granted', [held])).rowCount, { timeout: 10_000 }).toBe(1);
    try {
      await first.query('begin');
      await first.query('lock table erp_work_order in access exclusive mode');
      const pressed = shop.makeLow(ticked, planners[2]);
      await waits('erp_work_order'); // the drafts of requests were read
      await shop.asking.asks(before, id);
      await second.query('begin');
      await second.query('lock table erp_stock_balance in access exclusive mode');
      await first.query('commit');
      await waits('erp_stock_balance'); // what is requested was read, the stock was not
      await shop.asking.asks(after, id);
      await second.query('commit');
      expect(await pressed).toMatchObject({ ok: true });
      expect(await askedFor(item)).toEqual([3, 37]);
    } finally {
      for (const client of [first, second, watcher]) await client.end();
    }
  }, 60_000);
});
