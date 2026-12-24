import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day, runCompany } from '../fixtures/stock-company';
import { startApp, type RunningApp, type User } from '../kit/app';
import { stockroom, type Stockroom } from '../movements/stockroom';

/** 300 low levels are two pages, and marking them takes one server some seconds: time for the other to do the same. */
const MANY = 300;

// The app as a customer runs it on two servers, except that its hourly check comes every three seconds (test/low/objectstack.config.ts).
describe('The check of reorder levels, by itself on two servers', () => {
  let app: RunningApp;
  let room: Stockroom;
  let users: Record<string, User>;
  const sql = <Row = any>(text: string) => app.database.query<Row>(text);

  beforeAll(async () => {
    app = await startApp('test/low/objectstack.config.ts');
    const company = await runCompany(app);
    users = company.users;
    room = stockroom(
      company,
      (as, ...call) => (typeof as === 'string' ? company.users[as] : as).call(...call),
      (object) => sql(`select * from "${object}"`),
    );
    await app.startAnother();
  });
  beforeEach(() => sql('delete from erp_low_stock_notice; delete from erp_reorder_level; delete from sys_inbox_message'));
  afterAll(() => app?.stop());

  /** The checks that both servers have finished or have at work. */
  const runs = () => sql<{ status: string; started_at: Date; completed_at: Date | null }>(
    `select status, started_at, completed_at from sys_job_run where job_name = 'erp_check_reorder_levels' order by started_at`,
  );
  /** Waits until as many checks as the two servers can have at work, and one more, have started after now and ended. */
  const checked = async () => {
    const now = new Date();
    await vi.waitFor(async () => {
      expect((await runs()).filter(({ started_at, completed_at }) => started_at > now && completed_at).length).toBeGreaterThanOrEqual(4);
    }, { timeout: 50_000, interval: 300 });
    expect((await runs()).filter(({ status }) => status !== 'success' && status !== 'running')).toEqual([]);
  };
  const level = async (item: string): Promise<string> =>
    (await room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf('MAIN'), minimum: 20, target: 60 })).id;
  /** Every notice as [who got it, its title]. */
  const inbox = async () =>
    (await sql(`select u.email, m.title from sys_inbox_message m join sys_user u on u.id = m.user_id order by 1, 2`)).map(({ email, title }) => [email, title]);

  it('EX-01-28, and one notice however often they check', async () => {
    await room.batch('GLUE', 'KEEPS');
    await room.batch('GLUE', 'EXPIRED', day(-1));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'KEEPS', quantity: 15 }, { item: 'GLUE', batch: 'EXPIRED', quantity: 10 }]);
    await level('GLUE');
    await checked();

    const [{ is_low, usable_quantity, suggested_quantity }] = await room.rows('erp_reorder_level');
    expect([is_low, Number(usable_quantity), Number(suggested_quantity)]).toEqual([true, 15, 45]);
    expect(await inbox()).toEqual([[app.owner.email, 'Glue runs low in Main Warehouse']]);
  });

  it('two checks at once send each notice once', async () => {
    const stamp = `organization_id, created_by, updated_by`;
    await sql(`insert into erp_item (id, ${stamp}, code, name, base_unit, decimals, batch_tracked, active)
      select 'many-' || i, ${stamp}, 'M' || i, 'Item ' || i, 'H87', 0, false, true from erp_item, generate_series(1, ${MANY}) i where code = 'DESK'`);
    const start = new Date();
    await sql(`insert into erp_reorder_level (id, ${stamp}, item, warehouse, minimum, target, unit, is_low)
      select 'many-' || i, ${stamp}, 'many-' || i, id, 20, 60, 'H87', false from erp_warehouse, generate_series(1, ${MANY}) i where code = 'MAIN'`);
    await vi.waitFor(async () => {
      const [{ told }] = await sql('select count(*) filter (where told)::int as told from erp_low_stock_notice');
      expect(told).toBe(MANY);
    }, { timeout: 50_000, interval: 500 });
    await checked();

    const [{ notices, levels }] = await sql('select count(*)::int as notices, count(distinct title)::int as levels from sys_inbox_message');
    expect({ notices, levels }).toEqual({ notices: MANY, levels: MANY });
    // They were at work at the same time, or this has shown nothing.
    const busy = (await runs()).filter(({ started_at }) => started_at > start);
    expect(busy.some((run, i) => i > 0 && busy[i - 1].completed_at! > run.started_at)).toBe(true);
  }, 120_000);

  it.each([
    ['before it wrote the notice', 'delete from erp_low_stock_notice'],
    ['before it sent the notice', `update erp_low_stock_notice set told = false, created_at = now() - interval '11 minutes'`],
  ])('a check makes up for a server that stopped %s', async (_, stop) => {
    await level('DESK');
    await checked();
    // What such a server leaves: the level is marked, and nobody has been told.
    await sql(`${stop}; delete from sys_inbox_message`);
    await checked();
    expect(await inbox()).toEqual([[app.owner.email, 'Desk runs low in Main Warehouse']]);
  });

  it('a level can be deleted, by itself and with its item, and the next check clears up its notice', async () => {
    const { id: item } = await room.create('masterData', 'erp_item', { code: 'LAMP', name: 'Lamp', base_unit: 'H87', decimals: 0 });
    room.know('LAMP', item);
    const desk = await level('DESK');
    await level('LAMP');
    await checked();
    expect((await room.rows('erp_low_stock_notice')).length).toBe(2);

    expect(await users.manager.call('DELETE', `/data/erp_reorder_level/${desk}`)).toMatchObject({ ok: true });
    expect(await app.owner.call('DELETE', `/data/erp_item/${item}`)).toMatchObject({ ok: true });
    expect(await room.rows('erp_reorder_level')).toEqual([]);
    await checked();
    expect(await room.rows('erp_low_stock_notice')).toEqual([]);
  });

  it('the administrators are told in place of a keeper who is banned', async () => {
    const [keeper] = await app.users(1);
    const { data } = await keeper.call('GET', '/auth/get-session');
    expect(await users.masterData.call('PATCH', `/data/erp_warehouse/${room.idOf('MAIN')}`, { keeper: data.user.id })).toMatchObject({ ok: true });
    expect(await app.owner.call('POST', '/auth/admin/ban-user', { userId: data.user.id })).toMatchObject({ ok: true });
    await level('DESK');
    await checked();
    expect(await inbox()).toEqual([[app.owner.email, 'Desk runs low in Main Warehouse']]);
    expect((await sql('select body_md from sys_inbox_message'))[0].body_md).toMatch(/because Main Warehouse has no keeper who can sign in\. Choose one\.$/);
  });
});
