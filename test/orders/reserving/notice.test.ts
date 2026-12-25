import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day, type Role } from '../../fixtures/stock-company';
import { openReserving } from './acts';

/** Rule 42 of docs/stages/02/design.md: the hourly check tells the keeper when more is reserved than can be used, as rule 25 has it for what runs low. */
const openWithCheck = async () => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  const room = await openReserving();
  const { kernel } = room.stack;
  const engine = kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  return {
    ...room, engine, system,
    /** What happens at the full hour. The job service keeps a failure to its log, so the test looks there. */
    async check() {
      await kernel.getService<any>('job').trigger('erp_check_reorder_levels');
      expect((await room.rows('sys_job_run', { job_name: 'erp_check_reorder_levels' })).filter(({ status }) => status !== 'success')).toEqual([]);
    },
    notices: () => room.rows('erp_reserved_beyond_notice'),
    /** Who was told, and what. The flow that tells them runs beside the check, so this waits until it is through and so many messages have come. */
    async told(messages: number) {
      await vi.waitFor(async () => {
        expect((await room.rows('erp_reserved_beyond_notice')).filter(({ told }) => !told)).toEqual([]);
        expect((await room.rows('sys_inbox_message')).length).toBeGreaterThanOrEqual(messages);
      }, { timeout: 10_000 });
      const users = new Map((await room.rows('sys_user')).map(({ id, email }) => [id, email]));
      return (await room.rows('sys_inbox_message')).map(({ user_id, title, action_url }) => ({ to: users.get(user_id), title, opens: action_url }));
    },
    async start() {
      await room.start();
      for (const object of ['erp_reserved_beyond_notice', 'erp_reorder_level', 'erp_low_stock_notice', 'sys_inbox_message'])
        await engine.delete(object, { where: { id: { $ne: null } }, multi: true, ...system });
    },
  };
};

describe('The notice of too much reserved', () => {
  let room: Awaited<ReturnType<typeof openWithCheck>>;
  beforeAll(async () => { room = await openWithCheck(); });
  afterAll(() => room?.close());
  beforeEach(() => room.start());

  const TITLE = 'More Desk is reserved in Main Warehouse than can be used';
  /** As in EX-02-19: 10 are there and reserved, and a count finds 7. */
  const tooMuch = async () => {
    await room.desks(10);
    const order = await room.sold(10);
    await room.counted(7);
    return order;
  };

  it('tells the keeper once as long as the item is on the list, and again when it comes back', async () => {
    await room.desks(10);
    const order = await room.sold(10);
    await room.check();
    expect(await room.notices()).toEqual([]);

    await room.counted(7);
    await room.check();
    const told = { to: 'manager@example.com', title: TITLE, opens: `/erp_item/${room.idOf('DESK')}` };
    expect(await room.told(1)).toEqual([told]);
    const [first] = await room.notices();
    await room.counted(6);
    await room.check();
    expect(await room.told(1)).toEqual([told]);
    expect(await room.notices()).toEqual([first]);

    await room.desks(4);
    await room.check();
    expect(await room.notices()).toEqual([]);
    await room.counted(9);
    await room.check();
    expect(await room.told(2)).toEqual([told, told]);

    await room.did('sales', 'release', order);
    await room.check();
    expect(await room.notices()).toEqual([]);
  });

  it('stays as long as too much is reserved, however old it is, and goes when that is over', async () => {
    const order = await tooMuch();
    await room.check();
    expect(await room.told(1)).toHaveLength(1);
    const [{ id }] = await room.notices();
    // As if it had been written 200 days ago.
    const created_at = new Date(Date.now() - 200 * 86_400_000).toISOString();
    const engine = room.stack.kernel.getService<any>('objectql');
    await engine.update('erp_reserved_beyond_notice', { created_at }, { where: { id }, multi: true, context: { isSystem: true, preserveAudit: true } });
    await room.stack.kernel.getService<any>('lifecycle').sweep();
    await room.check();
    const [old, ...others] = await room.notices();
    expect([old.id, Date.parse(old.created_at), others]).toEqual([id, Date.parse(created_at), []]);

    await room.did('sales', 'release', order);
    await room.check();
    expect(await room.notices()).toEqual([]);
    expect(await room.told(1)).toHaveLength(1);
  });

  it('finds what a level watches and what none does, in each warehouse, also when a batch has expired', async () => {
    await room.create('manager', 'erp_reorder_level', { item: room.idOf('DESK'), warehouse: room.idOf('MAIN'), minimum: 1, target: 60 });
    await room.batch('GLUE', 'L1', day(5));
    await room.receive('SHOP', [{ item: 'GLUE', batch: 'L1', quantity: 10 }]);
    await room.sold(1, { lines: [{ item: 'GLUE', quantity: 10, warehouse: 'SHOP' }] });
    await tooMuch();
    await room.expires('L1', day(-1));
    await room.check();
    // Desk runs low too: 7 are there and 10 have still to go out, which is less than the 1 that its level asks for (rule 48).
    expect((await room.told(3)).map(({ title }) => title).sort()).toEqual([
      'Desk runs low in Main Warehouse', 'More Desk is reserved in Main Warehouse than can be used', 'More Glue is reserved in Shop than can be used',
    ]);
  });

  it('counts what can be used, not what is on order, also in a place that a level watches', async () => {
    const level = await room.create('manager', 'erp_reorder_level', { item: room.idOf('DESK'), warehouse: room.idOf('MAIN'), minimum: 1, target: 60 });
    await tooMuch();
    await room.did('purchase', 'confirm', await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20 }] }));
    await room.check();
    // Rule 48: 7 + 20 - 10 = 17, so it does not run low. Rule 42: 10 are reserved and 7 can be used.
    const [{ usable_quantity, projected_quantity, is_low }] = await room.rows('erp_reorder_level', { id: level.id });
    expect([Number(usable_quantity), Number(projected_quantity), Boolean(is_low)]).toEqual([7, 17, false]);
    expect((await room.told(1)).map(({ title }) => title)).toEqual([TITLE]);
  });

  it('writes one again that was never sent, and leaves alone one that is on its way', async () => {
    await tooMuch();
    const place = { item: room.idOf('DESK'), warehouse: room.idOf('MAIN') };
    // As a server leaves it that stops between writing it and sending it: nobody was told.
    await room.engine.insert('erp_reserved_beyond_notice', { ...place, keeper: null }, room.system);
    await room.told(1);
    const unsent = async (minutes: number) => {
      const [{ id }] = await room.notices();
      await room.engine.update('erp_reserved_beyond_notice', { id, told: false, created_at: new Date(Date.now() - minutes * 60_000).toISOString() }, room.system);
      return id;
    };
    const waiting = await unsent(9);
    await room.check();
    expect((await room.notices()).map(({ id }) => id)).toEqual([waiting]);
    const lost = await unsent(11);
    await room.check();
    expect((await room.notices()).map(({ id }) => id)).not.toEqual([lost]);
    expect((await room.told(2)).filter(({ to }) => to === 'manager@example.com')).toHaveLength(1);
  });

  it.each(['is banned', 'does not belong to the organization any more'])('goes to the administrators when the keeper %s', async (why) => {
    await tooMuch();
    const [manager] = await room.rows('sys_user', { email: 'manager@example.com' });
    const ban = (banned: boolean) => room.engine.update('sys_user', { id: manager.id, banned }, room.system);
    const keptBy = (keeper: string) => room.engine.update('erp_warehouse', { id: room.idOf('MAIN'), keeper }, room.system);
    if (why === 'is banned') await ban(true);
    else await keptBy((await room.engine.insert('sys_user', { name: 'Gone', email: 'gone@example.com' }, room.system)).id);
    await room.check();
    const told = await room.told(1);
    await ban(false);
    await keptBy(manager.id);
    expect(told.map(({ title }) => title)).toEqual(told.map(() => TITLE));
    expect(told.length).toBeGreaterThan(0);
    for (const { to } of told) expect(['manager@example.com', 'gone@example.com']).not.toContain(to);
    expect((await room.notices())[0].keeper).toBe(null);
  });

  it('can be listed with when it was found, by who may see what is free', async () => {
    await tooMuch();
    await room.check();
    const [{ created_at }] = await room.notices();
    const seenBy = (by: Role) => room.call(by, 'POST', '/analytics/dataset/query', {
      datasetName: 'erp_reserved_beyond_notice', selection: { dimensions: ['item', 'warehouse'], measures: ['found_at'] },
    });
    for (const by of ['sales', 'purchasing', 'clerk', 'manager'] as const) {
      const { ok, data } = await seenBy(by);
      expect([by, ok, data.rows.map((row: any) => [row.item, row.warehouse, new Date(row.found_at).getTime()])]).toEqual([by, true, [['Desk', 'Main Warehouse', new Date(created_at).getTime()]]]);
    }
    for (const by of ['employee', 'masterData', 'seesCosts'] as const) expect([by, (await seenBy(by)).status]).toEqual([by, 403]);
  });

  it('goes with the item or the warehouse when somebody deletes that', async () => {
    await room.engine.insert('erp_reserved_beyond_notice', { item: room.idOf('DESK'), warehouse: room.idOf('MAIN'), keeper: null }, room.system);
    const [{ id }] = await room.notices();
    await room.engine.update('erp_reserved_beyond_notice', { id, item: null }, room.system);
    await room.check();
    expect(await room.notices()).toEqual([]);
  });
});
