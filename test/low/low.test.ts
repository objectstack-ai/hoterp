import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day, UNITS, type Role } from '../fixtures/stock-company';
import { openStockroom, type LineOf } from '../movements/stockroom';

/** The stockroom of the examples, with its reorder levels and the hourly check. */
const openWithCheck = async () => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  const room = await openStockroom();
  const { kernel } = room.stack;
  const engine = kernel.getService<any>('objectql');
  const forget = (object: string) =>
    engine.delete(object, { where: { id: { $ne: null } }, multi: true, context: { isSystem: true } });
  const change = async (as: Role, object: string, id: string, values: Record<string, unknown>) => {
    const answer = await room.call(as, 'PATCH', `/data/${object}/${id}`, values);
    expect(answer, answer.message).toMatchObject({ ok: true });
  };

  return {
    ...room,
    change,
    engine,
    level: async (item: string, warehouse: string, minimum: number, target: number): Promise<string> =>
      (await room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf(warehouse), minimum, target })).id,
    /** What happens at the full hour. The job service keeps a failure to its log, so the test looks there. */
    async check() {
      await kernel.getService<any>('job').trigger('erp_check_reorder_levels');
      const runs = await room.rows('sys_job_run', { job_name: 'erp_check_reorder_levels' });
      expect(runs.filter(({ status }) => status !== 'success')).toEqual([]);
    },
    /** What the last check found, as Reorder Levels shows it. */
    async found(level: string) {
      const { data } = await room.call('manager', 'GET', `/data/erp_reorder_level/${level}`);
      const { is_low, usable_quantity, suggested_quantity } = data.record;
      return { is_low, usable_quantity, suggested_quantity };
    },
    /** Every notice: who got it and what it says. */
    async notices() {
      const users = new Map((await room.rows('sys_user')).map(({ id, email }) => [id, email]));
      return (await room.rows('sys_inbox_message')).map(({ user_id, title, body_md }) => ({ to: users.get(user_id), title, message: body_md }));
    },
    /** Brings what is on hand of DESK in MAIN to a quantity, by receiving or issuing the difference. */
    async haveDesks(quantity: number) {
      const difference = quantity - ((await room.onHand())['DESK MAIN'] ?? 0);
      const lines: LineOf[] = [{ item: 'DESK', quantity: Math.abs(difference) }];
      if (difference > 0) await room.receive('MAIN', lines);
      if (difference < 0) await room.issue('MAIN', lines);
    },
    async empty() {
      for (const object of ['erp_low_stock_notice', 'erp_reorder_level', 'sys_inbox_message']) await forget(object);
      await room.empty();
    },
  };
};
type Room = Awaited<ReturnType<typeof openWithCheck>>;

const NOTHING = { is_low: false, usable_quantity: null, suggested_quantity: null };

describe('Running low', () => {
  let room: Room;
  beforeAll(async () => {
    room = await openWithCheck();
  });
  beforeEach(() => room.empty());
  afterAll(() => room?.close());

  it('EX-01-27 Below the minimum', async () => {
    const level = await room.level('DESK', 'MAIN', 20, 60);
    await room.haveDesks(20);
    await room.check();
    expect(await room.found(level)).toEqual({ is_low: false, usable_quantity: 20, suggested_quantity: null });

    await room.haveDesks(19);
    await room.check();
    expect(await room.found(level)).toEqual({ is_low: true, usable_quantity: 19, suggested_quantity: 41 });
  });

  it('EX-01-28 Expired goods do not count', async () => {
    const level = await room.level('GLUE', 'MAIN', 20, 60);
    await room.batch('GLUE', 'KEEPS');
    await room.batch('GLUE', 'EXPIRED', day(-1));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'KEEPS', quantity: 15 }, { item: 'GLUE', batch: 'EXPIRED', quantity: 10 }]);
    await room.check();
    expect(await room.found(level)).toEqual({ is_low: true, usable_quantity: 15, suggested_quantity: 45 });
    expect(await room.onHand()).toEqual({ 'GLUE KEEPS MAIN': 15, 'GLUE EXPIRED MAIN': 10 });
  });

  it('EX-01-29 One notice for each time it runs low', async () => {
    await room.level('DESK', 'MAIN', 20, 60);
    const after: number[] = [];
    for (const quantity of [30, 19, 18, 18, 25, 19]) {
      await room.haveDesks(quantity);
      await room.check();
      after.push((await room.notices()).length);
    }
    expect(after).toEqual([0, 1, 1, 1, 1, 2]);
  });

  it('keeps a notice as long as the level is low, however old it is, and deletes it when the level no longer is', async () => {
    await room.level('DESK', 'MAIN', 20, 60);
    await room.level('SCREW', 'MAIN', 5, 10);
    await room.haveDesks(19);
    await room.check();
    expect(await room.notices()).toHaveLength(2);
    // As if both had been written 200 days ago.
    await vi.waitFor(async () => expect((await room.rows('erp_low_stock_notice')).filter(({ told }) => !told)).toEqual([]));
    const created_at = new Date(Date.now() - 200 * 86_400_000).toISOString();
    await room.engine.update('erp_low_stock_notice', { created_at }, { where: { id: { $ne: null } }, multi: true, context: { isSystem: true, preserveAudit: true } });
    await room.stack.kernel.getService<any>('lifecycle').sweep();
    const old = await room.rows('erp_low_stock_notice');
    expect(old.map((notice) => Date.parse(notice.created_at))).toEqual([Date.parse(created_at), Date.parse(created_at)]);

    await room.haveDesks(25);
    await room.check();
    const [left, ...others] = await room.rows('erp_low_stock_notice');
    expect([others, old.map(({ id }) => id).includes(left.id)]).toEqual([[], true]);
    expect(await room.notices()).toHaveLength(2);
  });

  it('counts each warehouse for itself, and in decimals', async () => {
    const levels = [await room.level('DESK', 'MAIN', 20, 60), await room.level('DESK', 'SHOP', 5, 10), await room.level('OIL', 'MAIN', 0.7, 1.25)];
    await room.receive('MAIN', [{ item: 'DESK', quantity: 30 }, { item: 'OIL', quantity: 0.1 }, { item: 'OIL', quantity: 0.2 }]);
    await room.check();
    expect(await Promise.all(levels.map(room.found))).toEqual([
      { is_low: false, usable_quantity: 30, suggested_quantity: null },
      { is_low: true, usable_quantity: 0, suggested_quantity: 10 },
      { is_low: true, usable_quantity: 0.3, suggested_quantity: 0.95 },
    ]);
  });

  it('tells the keeper of the warehouse and nobody else', async () => {
    const [{ keeper }] = await room.rows('erp_warehouse', { id: room.idOf('SHOP') });
    const [clerk] = await room.rows('sys_user', { email: 'clerk@example.com' });
    await room.change('masterData', 'erp_warehouse', room.idOf('SHOP'), { keeper: clerk.id });
    await room.level('DESK', 'SHOP', 20, 60);
    await room.receive('SHOP', [{ item: 'DESK', quantity: 19 }]);
    await room.check();
    expect(await room.notices()).toEqual([
      {
        to: 'clerk@example.com',
        title: 'Desk runs low in Shop',
        message: 'Usable: 19. Projected: 19. Minimum: 20. To order: 41, up to the target of 60.',
      },
    ]);
    await room.change('masterData', 'erp_warehouse', room.idOf('SHOP'), { keeper });
  });

  // Rule 24: nobody orders an inactive item any more. Rule 25: active and low again, it is news again.
  it('leaves a level alone while its item is inactive', async () => {
    const level = await room.level('DESK', 'MAIN', 20, 60);
    await room.check();
    expect(await room.found(level)).toEqual({ is_low: true, usable_quantity: 0, suggested_quantity: 60 });

    await room.change('masterData', 'erp_item', room.idOf('DESK'), { active: false });
    await room.check();
    expect(await room.found(level)).toEqual(NOTHING);
    expect(await room.notices()).toHaveLength(1);

    await room.change('masterData', 'erp_item', room.idOf('DESK'), { active: true });
    await room.check();
    expect(await room.found(level)).toEqual({ is_low: true, usable_quantity: 0, suggested_quantity: 60 });
    expect(await room.notices()).toHaveLength(2);
  });

  it('leaves a level alone in an inactive warehouse', async () => {
    const [{ keeper }] = await room.rows('erp_warehouse', { id: room.idOf('MAIN') });
    room.know('OLD', (await room.create('masterData', 'erp_warehouse', { code: 'OLD', name: 'Old Warehouse', keeper, active: false })).id);
    const level = await room.level('DESK', 'OLD', 20, 60);
    await room.check();
    expect(await room.found(level)).toEqual(NOTHING);
    expect(await room.notices()).toEqual([]);
  });

  it('starts again when a level is moved to another item', async () => {
    const level = await room.level('DESK', 'MAIN', 20, 60);
    await room.check();
    await room.change('manager', 'erp_reorder_level', level, { item: room.idOf('OIL') });
    expect(await room.found(level)).toEqual(NOTHING);
    await room.check();
    expect((await room.notices()).map(({ title }) => title)).toEqual(['Desk runs low in Main Warehouse', 'Oil runs low in Main Warehouse']);
  });

  it('checks more levels than one page of 200', async () => {
    const numbers = Array.from({ length: 401 }, (_, i) => i + 1);
    const items = await room.stack.seed('erp_item', numbers.map((n) => ({ code: `P${n}`, name: `Part ${n}`, base_unit: UNITS.piece, decimals: 0 })));
    await room.stack.seed('erp_reorder_level', items.map(({ id }) => ({ item: id, warehouse: room.idOf('MAIN'), minimum: 20, target: 60 })));
    await room.check();
    const levels = await room.rows('erp_reorder_level');
    expect(levels.filter(({ is_low, suggested_quantity }) => is_low && suggested_quantity === 60)).toHaveLength(401);
    expect(new Set((await room.notices()).map(({ title }) => title)).size).toBe(401);
  }, 240_000); // 84 to 108 seconds on GitHub on the platform's next version, and over 120 on a slow machine

  it('does not mark a level that a manager changes while it is checked', async () => {
    const level = await room.level('DESK', 'MAIN', 20, 60);
    await room.haveDesks(19);
    // The check adds up what is on hand after it has read the levels and before it writes them.
    const aggregate = vi.spyOn(room.engine, 'aggregate').mockImplementationOnce(async (...query) => {
      aggregate.mockRestore();
      await room.change('manager', 'erp_reorder_level', level, { minimum: 10 });
      return room.engine.aggregate(...query);
    });
    await room.check();
    expect(await room.found(level)).toEqual(NOTHING);
    await room.check();
    expect(await room.found(level)).toEqual({ is_low: false, usable_quantity: 19, suggested_quantity: null });
    expect(await room.notices()).toEqual([]);
  });

  it('sends a notice that opens the level', async () => {
    const level = await room.level('DESK', 'MAIN', 20, 60);
    await room.check();
    expect((await room.rows('sys_inbox_message')).map(({ action_url }) => action_url)).toEqual([`/erp_reorder_level/${level}`]);
  });

  it('writes the quantities in the decimals of the item', async () => {
    await room.level('OIL', 'MAIN', 0.7, 1.25);
    await room.receive('MAIN', [{ item: 'OIL', quantity: 0.1 }]);
    await room.check();
    expect((await room.notices())[0].message).toBe('Usable: 0.100. Projected: 0.100. Minimum: 0.700. To order: 1.150, up to the target of 1.250.');
  });

  it('writes nothing while nothing changes', async () => {
    const level = await room.level('DESK', 'MAIN', 20, 60);
    await room.check();
    const [first] = await room.rows('erp_reorder_level', { id: level });
    await room.check();
    expect(await room.rows('erp_reorder_level', { id: level })).toEqual([first]);
  });

  it('puts a wrong copy of the item code right, which is not a change of what it finds', async () => {
    const level = await room.level('DESK', 'MAIN', 20, 60);
    await room.check();
    const [first] = await room.rows('erp_reorder_level', { id: level });
    await room.engine.update('erp_reorder_level', { item_code: 'OLD' }, { where: { id: level }, multi: true, context: { isSystem: true } });
    await room.check();
    const [{ item_code, checked_at }] = await room.rows('erp_reorder_level', { id: level });
    expect([item_code, checked_at]).toEqual(['DESK', first.checked_at]);
  });

  it('gives 500 balances of before the update the code of their item each time, and leaves alone those that have one', async () => {
    const [item, warehouse] = [room.idOf('GLUE'), room.idOf('MAIN')];
    await room.stack.seed('erp_batch', Array.from({ length: 502 }, (_, i) => ({ item, batch_number: `OLD-${i}` })));
    await room.stack.seed('erp_stock_balance', (await room.rows('erp_batch')).map(({ id: batch }) => ({ item, item_code: 'KEEPS', warehouse, batch, on_hand: 0, unit: UNITS.kilogram })));
    const [{ id: kept }] = await room.rows('erp_stock_balance');
    await room.engine.update('erp_stock_balance', { item_code: null }, { where: { id: { $ne: kept } }, multi: true, context: { isSystem: true } });
    const codes = async () => {
      const count: Record<string, number> = {};
      for (const { item_code } of await room.rows('erp_stock_balance')) count[item_code] = (count[item_code] ?? 0) + 1;
      return count;
    };
    expect(await codes()).toEqual({ KEEPS: 1, null: 501 });
    await room.check();
    expect(await codes()).toEqual({ KEEPS: 1, GLUE: 500, null: 1 });
    await room.check();
    expect(await codes()).toEqual({ KEEPS: 1, GLUE: 501 });
  }, 120_000);

  it('checks the levels although a balance has an item that is gone', async () => {
    const level = await room.level('DESK', 'MAIN', 20, 60);
    await room.haveDesks(5);
    // As only a restored or imported database could have it.
    const gone = { item: 'gone', item_code: 'GONE', warehouse: room.idOf('MAIN'), on_hand: 0, unit: UNITS.piece };
    await room.stack.seed('erp_stock_balance', [gone]);
    await room.engine.update('erp_stock_balance', { item_code: null }, { where: { item: 'gone' }, multi: true, context: { isSystem: true } });
    expect(await room.rows('erp_stock_balance', { item: 'gone' })).toMatchObject([{ item_code: null }]);
    await room.check();
    expect(await room.found(level)).toEqual({ is_low: true, usable_quantity: 5, suggested_quantity: 55 });
  });
});

// Rule 24: a batch can be used through its last day, where the company is. 14 hours ahead of UTC and 12 behind it, at least one is on
// another day than UTC.
describe.each(['Etc/GMT-14', 'Etc/GMT+12'])('The last day of a batch where the time zone is %s', (timeZone) => {
  const dayThere = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(Date.now() + offset * 86_400_000);
  let room: Room;
  beforeAll(async () => {
    room = await openWithCheck();
    const answer = await room.stack.raw('/api/settings/localization', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await room.stack.signIn()}` },
      body: JSON.stringify({ timezone: timeZone }),
    });
    expect(answer.status, await answer.text()).toBe(200);
  });
  afterAll(() => room?.close());

  it('still counts, and the day after does not', async () => {
    const level = await room.level('GLUE', 'MAIN', 20, 60);
    await room.batch('GLUE', 'LAST DAY', dayThere(0));
    await room.batch('GLUE', 'DAY AFTER', dayThere(-1));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'LAST DAY', quantity: 15 }, { item: 'GLUE', batch: 'DAY AFTER', quantity: 10 }]);
    await room.check();
    expect(await room.found(level)).toEqual({ is_low: true, usable_quantity: 15, suggested_quantity: 45 });
  });
});

// Rule 25: the company's language, not that of whoever reads the notice or changed the setting.
describe('Running low in a company whose language is Chinese', () => {
  let room: Room;
  beforeAll(async () => {
    room = await openWithCheck();
    const answer = await room.stack.raw('/api/settings/localization', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await room.stack.signIn()}` },
      body: JSON.stringify({ locale: 'zh-CN' }),
    });
    expect(answer.status, await answer.text()).toBe(200);
  });
  afterAll(() => room?.close());

  it('says so in Chinese, also that a warehouse has no keeper', async () => {
    const [{ email }] = await room.rows('sys_user', { id: (await room.rows('erp_warehouse', { id: room.idOf('MAIN') }))[0].keeper });
    await room.level('OIL', 'MAIN', 0.7, 1.25);
    await room.check();
    expect(await room.notices()).toEqual([
      { to: email, title: 'Main Warehouse 的 Oil 库存偏低', message: '可用 0.000，预计 0.000，最低库存 0.700。建议补货 1.250，补足到目标库存 1.250。' },
    ]);

    const [clerk] = await room.rows('sys_user', { email: 'clerk@example.com' });
    await room.change('masterData', 'erp_warehouse', room.idOf('SHOP'), { keeper: clerk.id });
    await room.engine.update('sys_user', { id: clerk.id, banned: true }, { context: { isSystem: true } });
    await room.level('DESK', 'SHOP', 20, 60);
    await room.check();
    expect((await room.notices()).map(({ message }) => message)).toContain(
      '可用 0，预计 0，最低库存 20。建议补货 60，补足到目标库存 60。Shop 没有可以接收通知的仓库负责人，所以通知发给了管理员。请为它指定负责人。',
    );
  });
});

// Rule 42. Nothing writes such a row before the hourly check does.
describe('The notice of too much reserved', () => {
  it('says what and where, and what to do when nobody keeps the warehouse', async () => {
    const room = await openWithCheck();
    try {
      const [{ keeper }] = await room.rows('erp_warehouse', { id: room.idOf('MAIN') });
      const write = (item: string, to: string | null) =>
        room.engine.insert('erp_reserved_beyond_notice', { item: room.idOf(item), warehouse: room.idOf('MAIN'), keeper: to }, { context: { isSystem: true } });
      await write('DESK', keeper);
      await write('OIL', null);
      const what = 'Press Reserved beyond Stock on the item to see which orders hold it, then decide whose reservation is released.';
      // The two are sent side by side, so either can arrive first.
      const arrived = async () => (await room.notices()).map(({ title, message }) => ({ title, message })).sort((a, b) => a.title.localeCompare(b.title));
      await vi.waitFor(async () => expect(await arrived()).toEqual([
        { title: 'More Desk is reserved in Main Warehouse than can be used', message: what },
        {
          title: 'More Oil is reserved in Main Warehouse than can be used',
          message: `${what} This goes to the administrators because Main Warehouse has no keeper who can read it. Choose one.`,
        },
      ]), { timeout: 10_000 });
    } finally {
      await room.close();
    }
  });
});
