import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { outcomes } from '../kit/concurrency';
import { workshop } from '../making/workshop';
import { runReserving } from '../orders/reserving/acts';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const said = (answers: Answer[]) => [...new Set(answers.filter(({ ok }) => !ok).map(({ code, message }) => `${code} ${message}`))].join('\n');

const open = async () => {
  const room = await runReserving();
  return { ...room, ...workshop(room) };
};

/** Rule 266 of docs/stages/05/design.md: the job on two servers beside everything that reserves or changes a day. Stock is reserved at most ten days ahead. */
describe('Reserving by date with several people at once', () => {
  let shop: Awaited<ReturnType<typeof open>>;
  let sellers: User[];
  let planners: User[];
  let another: User;
  beforeAll(async () => {
    shop = await open();
    [sellers, planners, another] = await Promise.all([shop.app.users(12, 'erp_sales'), shop.app.users(12, 'erp_production'), shop.onAnotherServer()]);
  });
  afterAll(() => shop?.close());
  beforeEach(() => shop.ahead(10));
  afterEach(async () => {
    await shop.ordersAddUp();
    await shop.workAddsUp();
    await shop.addsUp();
    expect(shop.app.serverLog()).not.toMatch(/deadlock/i);
  });

  let made = 0;
  /** An item of its own for each round, so that it starts with empty stock. */
  const newItem = async () => {
    const code = `DATED-${++made}`;
    shop.know(code, (await shop.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
    return code;
  };
  const comesIn = (item: string, quantity: number) => shop.receive('MAIN', [{ item, quantity }]);
  const drafted = (item: string, dates: Record<string, string>[], quantity = 5) =>
    shop.draftOrder('sales', { with: 'NORTH', lines: dates.map((dated) => ({ item, quantity, ...dated })) });
  /** A draft work order for five, which take one of the item each. */
  const work = async (product: string, item: string, dates: Record<string, string>) => {
    const { id } = await shop.draftWorkOrder({ product, quantity: 5, bill: null, ...dates });
    await shop.create('production', 'erp_work_order_material', { work_order: id, item: shop.idOf(item), base_quantity: 1, how_taken: 'by_hand' });
    return id;
  };
  const release = (id: string, by: User | 'production' = 'production') => shop.press('erp_work_order', 'erp_release_work_order', id, by);
  /** What each line of the item holds, those of sales orders and materials. */
  const held = async (item: string) => {
    const where = { item: shop.idOf(item) };
    const [lines, materials] = await Promise.all([shop.rows('erp_sales_order_line', where), shop.rows('erp_work_order_material', where)]);
    return new Map([...lines, ...materials].map((row) => [(row.sales_order ? row.id : row.work_order) as string, Number(row.reserved_quantity ?? 0)]));
  };
  /** Each of the lines was written with new reservations at most so often. */
  const writes = async (ids: string[]) => {
    const rows = await shop.app.database.query<{ times: string }>(
      `select count(*) as times from sys_audit_log where object_name = 'erp_sales_order_line' and action = 'update' and record_id in (${ids.map((id) => `'${id}'`).join()}) and new_value like '%reserved_quantity%' group by record_id`,
    );
    return rows.map(({ times }) => Number(times));
  };

  it('two jobs beside Confirm and Release: who is due later gets nothing, and the others get what is there, once', async () => {
    for (let round = 0; round < 5; round++) {
      const [item, product] = [await newItem(), await newItem()];
      const near = { promised_on: day(round % 11) };
      const far: Record<string, string>[] = [{ promised_on: day(11) }, { wanted_on: day(40) }];
      // Some wait already when the goods come in, and as many come while the job is at work.
      const orders = await Promise.all(Array.from({ length: 8 }, () => drafted(item, [far[0], near, far[1]])));
      const works = await Promise.all(Array.from({ length: 8 }, (_, i) => work(product, item, i % 4 < 2 ? { start_on: day(11 + i) } : { start_on: day(i) })));
      const farWorks = works.filter((_, i) => i % 4 < 2);
      const confirm = (i: number) => shop.act('sales', 'confirm', orders[i], {}, sellers[i]);
      const first = await Promise.all([0, 1, 2, 3].flatMap((i) => [confirm(i), release(works[i], planners[i])]));
      expect(outcomes(first), said(first)).toEqual({ ok: 8 });
      // Twelve wait for five each and have their turn.
      await comesIn(item, 42);
      const answers = await Promise.all([
        shop.shareOut(), shop.shareOut(another),
        ...[4, 5, 6, 7].flatMap((i) => [later(i * 12 + round * 9).then(() => confirm(i)), later(i * 9 + round * 11).then(() => release(works[i], planners[i]))]),
        later(60).then(() => shop.shareOut(another)),
      ]);
      expect(outcomes(answers), said(answers)).toEqual({ ok: 11 });
      const now = await held(item);
      for (const { lines } of orders) expect([now.get(lines[0]), now.get(lines[2])], `round ${round}`).toEqual([0, 0]);
      for (const id of farWorks) expect(now.get(id), `round ${round}`).toBe(0);
      const got = [...now.values()].filter((quantity) => quantity);
      expect([got.reduce((sum, one) => sum + one), Math.max(...got)], `round ${round}`).toEqual([42, 5]);
    }
  });

  it('a day changed while the job runs: whoever is due later since then gets nothing', async () => {
    const seen = { before: 0, after: 0 };
    for (let round = 0; round < 6; round++) {
      const item = await newItem();
      const orders = await Promise.all(Array.from({ length: 6 }, async () => drafted(item, [{ promised_on: day(3) }])));
      for (const order of orders) await shop.did('sales', 'confirm', order);
      await comesIn(item, 30);
      const moved = orders.slice(0, 3).map(({ lines }) => lines[0]);
      const change = (i: number) => shop.act('sales', 'dates', [moved[i]], { promised_on: day(60) }, sellers[i]);
      // In turn the jobs begin when one change is done, or one change comes when a job is done. The other two are made while the jobs are at work.
      const one = round % 2 ? change(0) : later(0).then(() => shop.shareOut());
      const other = one.then(() => (round % 2 ? shop.shareOut() : change(0)));
      const answers = await Promise.all([one, other, (round % 2 ? one : later(0)).then(() => shop.shareOut(another)), later(round * 40).then(() => change(1)), later(round * 80).then(() => change(2))]);
      expect(outcomes(answers), said(answers)).toEqual({ ok: 5 });
      expect(await shop.shareOut()).toMatchObject({ ok: true });
      const now = await held(item);
      expect(orders.slice(3).map(({ lines }) => now.get(lines[0]))).toEqual([5, 5, 5]);
      for (const line of moved) {
        // Reserved in full before its day changed, or not at all.
        const changes = (await shop.app.database.query<{ new_value: string }>(
          `select new_value from sys_audit_log where object_name = 'erp_sales_order_line' and action = 'update' and record_id = '${line}' order by created_at, id`,
        )).map(({ new_value }) => Object.keys(JSON.parse(new_value)));
        const reservedAt = changes.findIndex((fields) => fields.includes('reserved_quantity'));
        const movedAt = changes.findIndex((fields) => fields.includes('promised_on'));
        expect(movedAt).toBeGreaterThan(-1);
        if (now.get(line)) expect([now.get(line), reservedAt < movedAt], JSON.stringify(changes)).toEqual([5, true]);
        else expect(reservedAt).toBe(-1);
        seen[now.get(line) ? 'before' : 'after']++;
      }
      expect(Math.max(...(await writes(orders.map(({ lines }) => lines[0]))))).toBe(1);
    }
    expect(Math.min(seen.before, seen.after), JSON.stringify(seen)).toBeGreaterThan(0);
  });

  it('a day that has come near while the job runs is served once', async () => {
    for (let round = 0; round < 5; round++) {
      const [item, product] = [await newItem(), await newItem()];
      const orders = await Promise.all([1, 2, 3].map(() => drafted(item, [{ promised_on: day(50) }])));
      const works = await Promise.all([1, 2, 3].map(() => work(product, item, { start_on: day(50) })));
      for (const order of orders) await shop.did('sales', 'confirm', order);
      for (const id of works) expect(await release(id)).toMatchObject({ ok: true });
      await comesIn(item, 30);
      const answers = await Promise.all([
        shop.shareOut(), shop.shareOut(another),
        ...orders.map(({ lines }, i) => later(i * 15 + round * 8).then(() => shop.act('sales', 'dates', [lines[0]], { promised_on: day(5) }, sellers[i]))),
        ...works.map((id, i) => later(i * 15 + round * 8).then(() => shop.press('erp_work_order', 'erp_change_work_order_dates', id, planners[i], { start_on: day(5) }))),
        later(50).then(() => shop.shareOut()), later(70).then(() => shop.shareOut(another)),
      ]);
      expect(outcomes(answers), said(answers)).toEqual({ ok: 10 });
      expect(await shop.shareOut()).toMatchObject({ ok: true });
      expect([...(await held(item)).values()]).toEqual([5, 5, 5, 5, 5, 5]);
      expect(await writes(orders.map(({ lines }) => lines[0]))).toEqual([1, 1, 1]);
    }
  });
});
