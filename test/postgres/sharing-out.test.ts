import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { outcomes } from '../kit/concurrency';
import { runReserving } from '../orders/reserving/acts';

/** Rule 43 of docs/stages/02/design.md beside everything else that reserves stock or takes it out, and on two servers at once. */
describe('Sharing out what has become free with several people at once', () => {
  let room: Awaited<ReturnType<typeof runReserving>>;
  let managers: User[];
  let sellers: User[];
  let another: User;
  beforeAll(async () => {
    room = await runReserving();
    [managers, sellers, another] = await Promise.all([room.app.users(16, 'erp_stock_manager'), room.app.users(8, 'erp_sales'), room.onAnotherServer()]);
  });
  afterAll(() => room?.close());
  afterEach(async () => {
    await room.ordersAddUp();
    await room.addsUp();
    expect(room.app.serverLog()).not.toMatch(/deadlock/i);
  });

  /** Items of their own for each story, so that it starts with empty stock. */
  let made = 0;
  const newItem = async (others: Record<string, unknown> = {}) => {
    const code = `SHARED-${++made}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0, ...others })).id);
    return code;
  };
  const comesIn = (item: string, quantity: number, batch?: string) => room.receive('MAIN', [{ item, quantity, ...(batch ? { batch } : {}) }]);
  const sold = (item: string, quantity: number, promised_on?: string) => room.sold(quantity, { lines: [{ item, quantity, ...(promised_on ? { promised_on } : {}) }] });
  const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

  it('EX-02-61 The job and a delivery at once', async () => {
    for (let round = 0; round < 10; round++) {
      const desk = await newItem();
      await comesIn(desk, 4);
      const order = await sold(desk, 10);
      await comesIn(desk, 10);
      const draft = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.line, quantity: 4 }] }, managers[0]);
      const answers = await Promise.all([
        later((round % 5) * 8).then(() => room.shareOut()),
        later((round % 3) * 15).then(() => room.postGoods('sales', draft, managers[0])),
      ]);
      expect(outcomes(answers)).toEqual({ ok: 2 });
      expect(await room.free(desk)).toBeGreaterThanOrEqual(0);
      expect(await room.shareOut()).toMatchObject({ ok: true });
      expect(await room.line('sales', order.line)).toMatchObject({ delivered: 4, open: 6, reserved: 6 });
      expect(await room.free(desk)).toBe(4);
    }
  }, 120_000);

  it('beside Confirm of another order it gives what has come in to one of the two', async () => {
    for (let round = 0; round < 8; round++) {
      const goods = await Promise.all([1, 2, 3, 4].map(() => newItem()));
      for (const item of goods) await sold(item, 10);
      for (const item of goods) await comesIn(item, 10);
      // One order for each item, so that some are confirmed while the job is at that very item.
      const others = await Promise.all(goods.map((item) => room.draftOrder('sales', { with: 'SOUTH', lines: [{ item, quantity: 10 }] })));
      const answers = await Promise.all([
        room.shareOut(),
        ...others.map((order, i) => later(i * 60 + round * 15).then(() => room.act('sales', 'confirm', order, {}, sellers[i]))),
      ]);
      expect(outcomes(answers)).toEqual({ ok: 5 });
      for (const item of goods) expect(await room.free(item), `${item}, round ${round}`).toBe(0);
    }
  }, 180_000);

  it('two servers that share out at the same moment give what is free once, and to whose turn it is', async () => {
    for (let round = 0; round < 4; round++) {
      const goods = [await newItem(), await newItem(), await newItem()];
      const orders = await Promise.all(goods.flatMap((item) => [3, 1, 2].map(async (days) => ({ item, days, ...(await sold(item, 5, day(days))) }))));
      for (const item of goods) await comesIn(item, 7);
      const runs = await Promise.all([room.shareOut(), room.shareOut(another), room.shareOut(), room.shareOut(another)]);
      expect(outcomes(runs)).toEqual({ ok: 4 });
      for (const { days, line } of orders) expect((await room.line('sales', line)).reserved).toBe({ 1: 5, 2: 2, 3: 0 }[days]);
    }
  }, 120_000);

  it('beside Confirm, deliveries, issues and a second job it never reserves more than is free', async () => {
    const [desk, lamp, glue] = [await newItem(), await newItem(), await newItem({ batch_tracked: true })];
    const batch = `${glue}-L1`;
    await room.batch(glue, batch, day(30));
    const goods = [desk, lamp, glue];
    const batchOf = (item: string) => (item === glue ? { batch } : {});
    const turned = <T>(list: T[], i: number) => (i % 2 ? [...list].reverse() : list);
    for (const item of goods) await comesIn(item, 60, batchOf(item).batch);
    const answers: Answer[] = [];
    for (let round = 0; round < 4; round++) {
      const lines = (i: number, quantity: number) => turned(goods, i).map((item) => ({ item, quantity }));
      // These four hold what is there. Eight more wait, and what comes in is not enough for them all.
      const holding = await Promise.all([0, 1, 2, 3].map((i) => room.confirmed('sales', { with: 'NORTH', lines: lines(i, 4) })));
      await Promise.all(Array.from({ length: 8 }, (_, i) => room.confirmed('sales', { with: 'NORTH', lines: lines(i, 9) })));
      for (const item of goods) await comesIn(item, 30, batchOf(item).batch);
      const deliveries = await Promise.all(holding.map((order, i) => room.draftGoods('sales', {
        with: 'NORTH', lines: turned(goods, i).map((item, l) => ({ for: order.lines[l], quantity: 3, ...batchOf(item) })),
      }, managers[i])));
      const issues = await Promise.all([0, 1, 2, 3].map((i) =>
        room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: lines(i, 2).map((line) => ({ ...line, ...batchOf(line.item) })) }, managers[i + 4])));
      const drafts = await Promise.all([0, 1, 2, 3].map((i) => room.draftOrder('sales', { with: 'NORTH', lines: lines(i, 5) }, sellers[i])));
      let watching = true;
      const watched = (async () => {
        while (watching) for (const item of goods) expect(await freeNow(item), item).toBeGreaterThanOrEqual(0);
      })();
      answers.push(...(await Promise.all([
        room.shareOut(), room.shareOut(another),
        ...deliveries.map((one, i) => room.postGoods('sales', one, managers[i])),
        ...issues.map((one, i) => room.post(one.id, managers[i + 4])),
        ...drafts.map((one, i) => room.act('sales', 'confirm', one, {}, sellers[i])),
      ])));
      watching = false;
      await watched;
    }
    expect(Object.keys(outcomes(answers)).filter((code) => !['ok', 'RESERVED_FOR_OTHERS'].includes(code))).toEqual([]);
    // Once nobody else is at work, a run leaves nothing free as long as somebody waits.
    expect(await room.shareOut()).toMatchObject({ ok: true });
    for (const item of goods) expect(await freeNow(item)).toBe(0);
  }, 180_000);

  /** What is free as one statement sees it, with all that was posted at that moment. No batch here has expired. */
  const freeNow = async (item: string) => {
    const place = (table: string, field: string) => `(select coalesce(sum(${field}), 0) from ${table} where item = '${room.idOf(item)}')`;
    const [{ free }] = await room.app.database.query<{ free: string }>(`select ${place('erp_stock_balance', 'on_hand')} - ${place('erp_sales_order_line', 'reserved_quantity')} as free`);
    return Number(free);
  };
});
