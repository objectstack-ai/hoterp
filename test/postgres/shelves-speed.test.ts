import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { loadVolume } from '../fixtures/volume';
import type { Answer, User } from '../kit/app';
import { onThisMachine } from '../kit/in-time';
import { workshop } from '../making/workshop';
import { runShelfroom } from '../shelves/shelfroom';

const W1 = 'volume-w1';
const PEOPLE = 40;

/** *Speed the part is held to*, part 7E of docs/stages/07/design.md, in a database with 1,000,000 ledger rows. The times are printed, because they say more than a limit that was kept. */
describe('Shelves in a large company', () => {
  let room: Awaited<ReturnType<typeof runShelfroom>>;
  let people: User[];
  let item: (code: string) => string;
  /** 200 lowest shelves in 20 rows. */
  const shelves: string[] = [];
  /** Shelves beneath the app, as the app would write them: `rows` with `each` in every one of them. */
  const makeShelves = async (warehouse: string, name: string, rows: number, each: number) => {
    await room.app.database.query(`
      insert into erp_shelf (id, organization_id, created_by, updated_by, warehouse, code, active, used, walk_number, place, path, full_code)
        select '${name}' || r, organization_id, created_by, updated_by, id, '${name}' || r, true, false, r, lpad(r::text, 6, '0') || '${name}' || r || ' ', '${name}' || r, code || '/${name}' || r from erp_warehouse, generate_series(1, ${rows}) r where id = '${warehouse}';
      insert into erp_shelf (id, organization_id, created_by, updated_by, warehouse, code, stands_in, active, used, place, path, full_code)
        select id || '-' || n, organization_id, created_by, updated_by, warehouse, code || '-' || n, id, true, false, place || '999999' || code || '-' || n || ' ', path || ' / ' || code || '-' || n, full_code || '-' || n
        from erp_shelf, generate_series(1, ${each}) n where warehouse = '${warehouse}' and id like '${name}%' and stands_in is null`);
    await room.app.database.query(`update erp_warehouse set has_shelves = true where id = '${warehouse}'`);
  };
  beforeAll(async () => {
    room = await runShelfroom();
    ({ item } = await loadVolume(room.app));
    people = await room.app.users(PEOPLE, 'erp_stock_clerk');
    await makeShelves(W1, 'R', 20, 10);
    for (let n = 0; n < 200; n++) shelves.push(`R${(n % 20) + 1}-${Math.floor(n / 20) + 1}`);
  }, 400_000);
  afterAll(() => room?.close());

  interface Line { item: string; quantity: number; shelf?: string }
  const draft = async (type: 'receipt' | 'issue', lines: Line[], by = type === 'receipt' ? room.users.manager : people[0]) => {
    const { id } = await by.create('erp_stock_movement', { movement_type: type, reason: type === 'issue' ? 'sale' : 'opening_stock', [type === 'issue' ? 'from_warehouse' : 'to_warehouse']: W1 });
    const answer = await by.call('POST', '/data/erp_stock_movement_line/import', { format: 'json', writeMode: 'insert', rows: lines.map((line) => ({ stock_movement: id, unit: 'H87', ...line })) });
    expect(answer.data?.errors, JSON.stringify(answer).slice(0, 500)).toBeFalsy();
    return id as string;
  };
  const timed = async (press: () => Promise<Answer>) => {
    const start = performance.now();
    const answer = await press();
    const took = Math.round(performance.now() - start);
    expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
    return { answer, took };
  };
  const post = async (id: string, by = people[0]) => (await timed(() => by.action('erp_stock_movement', 'erp_post_movement', {}, id))).took;
  const received = async (lines: Line[]) => post(await draft('receipt', lines), room.users.manager);
  const usual = (times: number[]) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
  const codes = (from: number, count: number) => Array.from({ length: count }, (_, i) => item(`V${String(from + i).padStart(5, '0')}`));

  it('posts 100 lines, each from a shelf of its own, within twice the time without shelves', async () => {
    const goods = codes(1001, 100);
    await received(goods.map((one, i) => ({ item: one, quantity: 100, shelf: shelves[i] })));
    const times: Record<'without' | 'from shelves', number[]> = { without: [], 'from shelves': [] };
    for (let round = 0; round < 6; round++) {
      times.without.push(await post(await draft('issue', goods.map((one) => ({ item: one, quantity: 1 })))));
      times['from shelves'].push(await post(await draft('issue', goods.map((one, i) => ({ item: one, quantity: 1, shelf: shelves[i] })))));
    }
    console.log(`Post of 100 lines without shelves: ${times.without.join(', ')} ms; each from a shelf of its own: ${times['from shelves'].join(', ')} ms`);
    // The first of each fills what the server keeps.
    expect(usual(times['from shelves'].slice(1))).toBeLessThan(2 * usual(times.without.slice(1)) + 200);
  }, 300_000);

  it('Fill In puts shelves on 50 lines of items that lie on 10 each', async () => {
    // New ones: those of the volume lie in the warehouse and not on a shelf too, and what is not on a shelf goes first.
    const goods = await Promise.all(Array.from({ length: 50 }, async (_, i) => (await room.create('masterData', 'erp_item', { code: `S${i}`, name: `S${i}`, base_unit: UNITS.piece, decimals: 0 })).id as string));
    for (let part = 0; part < 10; part++) await received(goods.map((one, i) => ({ item: one, quantity: 2, shelf: shelves[(i * 3 + part * 7) % 200] })));
    const id = await draft('issue', goods.map((one) => ({ item: one, quantity: 19 })));
    const { took } = await timed(() => people[0].action('erp_stock_movement', 'erp_fill_in_movement', {}, id));
    const lines = await room.rows('erp_stock_movement_line', { stock_movement: id });
    console.log(`Fill In of 50 lines, items on 10 shelves each: ${took} ms`);
    expect(lines).toHaveLength(500);
    expect(lines.every(({ shelf }) => shelf)).toBe(true);
    expect(took).toBeLessThan(onThisMachine(3_000));
    await post(id);
  }, 300_000);

  it('answers the last of 40 people who post at once, each from ten shelves', async () => {
    const last: number[] = [];
    for (let round = 0; round < 3; round++) {
      const [one] = codes(2 + round, 1);
      await received(shelves.slice(0, PEOPLE).map((shelf) => ({ item: one, quantity: 1_000, shelf })));
      const drafts = await Promise.all(people.map((by, i) => draft('issue', Array.from({ length: 10 }, (_, n) => ({ item: one, quantity: 1, shelf: shelves[(i + n) % PEOPLE] })), by)));
      last.push(Math.max(...(await Promise.all(drafts.map((id, i) => post(id, people[i]))))));
    }
    console.log(`the last of 40 people, each from ten shelves: ${last.join(', ')} ms`);
    expect(usual(last)).toBeLessThan(onThisMachine(12_000));
  }, 300_000);

  it('posts a report whose one material lies on 200 shelves and is taken from 10', async () => {
    await makeShelves(room.idOf('MAIN'), 'M', 20, 10);
    await room.receive('MAIN', Array.from({ length: 200 }, (_, n) => ({ item: 'LEG', quantity: 4, shelf: `M${(n % 20) + 1}-${Math.floor(n / 20) + 1}` })), { reason: 'opening_stock' });
    const { press, ...shop } = workshop(room);
    const bill = await shop.draftBill({ item: 'DESK', makes: 1, lines: [{ item: 'LEG', quantity: 4, how_taken: 'when_reported' }] });
    room.well(await press('erp_bill_of_materials', 'erp_activate_bill', bill.id, 'production'));
    const order = await shop.draftWorkOrder({ product: 'DESK', quantity: 10 });
    room.well(await press('erp_work_order', 'erp_release_work_order', order.id, 'production'));
    const [operation] = await room.rows('erp_work_order_operation', { work_order: order.id });
    const { took } = await timed(() => room.press('erp_work_order_operation', 'erp_report_operation', operation.id, 'shopFloor', { good_quantity: 10 }));
    console.log(`a report that takes a material from 10 of 200 shelves: ${took} ms`);
    const taken = (await room.rows('erp_stock_ledger', { item: room.idOf('LEG'), reason: 'used_in_making' })).map(({ quantity, shelf }) => `${shelf} ${Number(quantity)}`);
    expect(taken.sort()).toEqual(['M1-1', 'M1-10', 'M1-2', 'M1-3', 'M1-4', 'M1-5', 'M1-6', 'M1-7', 'M1-8', 'M1-9'].map((shelf) => `${shelf} -4`).sort());
    expect(took).toBeLessThan(onThisMachine(2_000));
  }, 120_000);

  it('leaves the balances as the ledger has them', async () => {
    const wrong = await room.app.database.query(`
      select * from (select item, warehouse, batch, shelf, sum(on_hand) as there from erp_stock_balance group by 1, 2, 3, 4) b
      full join (select item, warehouse, batch, shelf, sum(quantity) as moved from erp_stock_ledger group by 1, 2, 3, 4) l
        on b.item = l.item and b.warehouse = l.warehouse and b.batch is not distinct from l.batch and b.shelf is not distinct from l.shelf
      where coalesce(there, 0) <> coalesce(moved, 0) limit 5`);
    expect(wrong).toEqual([]);
  });

  // The last one, because it writes balances that no ledger row explains.
  it('shows a page of By Shelf, and what lies on one shelf and under it, over 100,000 balances and 5,000 shelves', async () => {
    await makeShelves(W1, 'V', 100, 49);
    await room.app.database.query(`
      insert into erp_stock_balance (id, organization_id, created_by, updated_by, item, item_code, warehouse, shelf, batch_key, on_hand, usable_here, waiting, held, unit)
        select 'vs-' || i || '-' || k, b.organization_id, b.created_by, b.updated_by, item, item_code, warehouse, s, '-|' || s, 10, 10, 0, 0, unit
        from generate_series(1, 10000) i join erp_stock_balance b on b.id = 'volume-b' || i || '-1', generate_series(0, 4) k, lateral (select 'V' || ((i + k * 20) % 100 + 1) || '-' || (i % 49 + 1) as s) x;
      analyze`);
    const [{ balances, places }] = await room.app.database.query<{ balances: string; places: string }>('select (select count(*) from erp_stock_balance) as balances, (select count(*) from erp_shelf) as places');
    expect(Number(balances)).toBeGreaterThan(90_000);
    expect(Number(places)).toBeGreaterThan(5_000);
    const asked = (object: string, filter: object, sort: string) => () => room.call('clerk', 'GET', `/data/${object}?limit=50&count=true&sort=${sort}&filter=${encodeURIComponent(JSON.stringify(filter))}`);
    const pages = {
      'By Shelf': asked('erp_shelf', { warehouse: W1 }, 'place'),
      'By Shelf, another page': () => room.call('clerk', 'GET', `/data/erp_shelf?limit=50&skip=4000&count=true&sort=place&filter=${encodeURIComponent(JSON.stringify({ warehouse: W1 }))}`),
      'Not on a Shelf': asked('erp_stock_balance', { shelf: null, on_hand: { $ne: 0 } }, 'item_code'),
      'What Lies Here on a row of 49 shelves': () => room.press('erp_shelf', 'erp_what_lies_here', 'V7', 'clerk', {}),
    };
    for (const [what, page] of Object.entries(pages)) {
      const times: number[] = [];
      for (let round = 0; round < 5; round++) times.push((await timed(page as () => Promise<Answer>)).took);
      console.log(`${what}: ${times.join(', ')} ms`);
      expect(usual(times), what).toBeLessThan(onThisMachine(1_000));
    }
  }, 300_000);
});
