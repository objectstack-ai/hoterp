import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { day, runCompany, UNITS } from '../fixtures/stock-company';
import { startApp, type RunningApp, type User } from '../kit/app';
import { INBOX } from '../kit/inbox';
import { stockroom, type Stockroom } from '../movements/stockroom';

/** Two pages of levels. Marking them takes a server some seconds: time for the other to do the same. */
const MANY = 300;

// The app as a customer runs it on two servers, except that its hourly check comes every three seconds (test/low/objectstack.config.ts).
// Each test has items or a warehouse of its own, because what the others left stays.
describe('The check of reorder levels, by itself on two servers', () => {
  let app: RunningApp;
  let room: Stockroom;
  let users: Record<string, User>;

  beforeAll(async () => {
    app = await startApp('test/low/objectstack.config.ts');
    const company = await runCompany(app);
    users = company.users;
    room = stockroom(
      company,
      (as, ...call) => (typeof as === 'string' ? company.users[as] : as).call(...call),
      (object) => app.database.query(`select * from "${object}"`),
    );
    await app.startAnother();
  });
  afterAll(() => app?.stop());

  /** The checks of both servers, the oldest first. */
  const runs = () => app.database.query<{ status: string; error: string | null; started_at: Date; completed_at: Date | null }>(
    `select status, error, started_at, completed_at from sys_job_run where job_name = 'erp_check_reorder_levels' order by started_at`,
  );
  /** Waits for four checks that start after now to end: each server has at most one at work, so what is there now is then checked. */
  const checked = async () => {
    const now = new Date();
    await vi.waitFor(async () => {
      expect((await runs()).filter(({ started_at, completed_at }) => started_at > now && completed_at).length).toBeGreaterThanOrEqual(4);
    }, { timeout: 50_000, interval: 300 });
    expect((await runs()).filter(({ status }) => status !== 'success' && status !== 'running')).toEqual([]);
  };
  /** Fails unless two checks were at work together for a second or more after this moment. One of them may have started just before it. */
  const expectTwoAtOnce = async (since: Date) => {
    const times = (await runs()).map((run) => ({ from: Math.max(+run.started_at, +since), to: +(run.completed_at ?? new Date()) }));
    const together = times.map(({ from, to }, i) => Math.max(0, ...times.slice(i + 1).map((next) => Math.min(to, next.to) - Math.max(from, next.from))));
    expect(Math.max(...together), 'milliseconds that two checks were at work together').toBeGreaterThan(1000);
  };

  const item = async (code: string) => {
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 })).id);
  };
  const warehouse = async (code: string, keeper: User, active = true) => {
    const { data } = await keeper.call('GET', '/auth/get-session');
    room.know(code, (await room.create('masterData', 'erp_warehouse', { code, name: code, keeper: data.user.id, active })).id);
    return data.user as { id: string; email: string };
  };
  const level = async (of: string, at: string): Promise<string> =>
    (await room.create('manager', 'erp_reorder_level', { item: room.idOf(of), warehouse: room.idOf(at), minimum: 20, target: 60 })).id;
  const setActive = async (code: string, active: boolean) =>
    expect(await users.masterData.call('PATCH', `/data/erp_warehouse/${room.idOf(code)}`, { active })).toMatchObject({ ok: true });
  /** Who got a notice about something, and what it said. */
  const told = (title: string) =>
    app.database.query<{ email: string; message: string }>(
      `select u.email, m.body_md as message from ${INBOX} m join sys_user u on u.id = m.user_id where m.title = '${title}'`,
    );

  it('EX-01-28, and one notice however often they check', async () => {
    await room.batch('GLUE', 'KEEPS');
    await room.batch('GLUE', 'EXPIRED', day(-1));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'KEEPS', quantity: 15 }, { item: 'GLUE', batch: 'EXPIRED', quantity: 10 }]);
    const glue = await level('GLUE', 'MAIN');
    await checked();

    const found = (await room.rows('erp_reorder_level')).find(({ id }) => id === glue)!;
    expect([found.is_low, Number(found.usable_quantity), Number(found.suggested_quantity)]).toEqual([true, 15, 45]);
    expect((await told('Glue runs low in Main Warehouse')).map(({ email }) => email)).toEqual([app.owner.email]);
  });

  it('two checks at once send each notice once, and clear up together', async () => {
    // While the warehouse is inactive nothing in it is low. With one change everything is, and with another nothing.
    await warehouse('YARD', app.owner, false);
    const codes = Array.from({ length: MANY }, (_, i) => `P${i + 1}`);
    for (let i = 0; i < MANY; i += 20) {
      await Promise.all(codes.slice(i, i + 20).map(async (code) => {
        await item(code);
        await level(code, 'YARD');
      }));
    }
    const notices = async () => (await room.rows('erp_low_stock_notice')).filter(({ title }) => title.endsWith(' in YARD'));

    let since = new Date();
    await setActive('YARD', true);
    // They come at an even pace: all 300 within 23 seconds on a quick machine, and 282 of them after 60 on a slow one.
    await vi.waitFor(async () => expect((await notices()).filter((notice) => notice.told)).toHaveLength(MANY), { timeout: 120_000, interval: 500 });
    await checked();
    const titles = (await app.database.query<{ title: string }>(`select title from ${INBOX} m where title like '% in YARD'`)).map(({ title }) => title);
    expect(titles.sort()).toEqual(codes.map((code) => `${code} runs low in YARD`).sort());
    await expectTwoAtOnce(since); // or this has shown nothing

    since = new Date();
    await setActive('YARD', false);
    await vi.waitFor(async () => expect(await notices()).toEqual([]), { timeout: 120_000, interval: 500 });
    await checked();
    await expectTwoAtOnce(since);
  }, 360_000);

  it.each([
    ['before it wrote the notice', 'ROPE', (id: string) => `delete from erp_low_stock_notice where level = '${id}'`],
    ['before it sent the notice', 'WIRE', (id: string) => `update erp_low_stock_notice set told = false, created_at = now() - interval '11 minutes' where level = '${id}'`],
  ])('a check makes up for a server that stopped %s', async (_, code, asLeft) => {
    await item(code);
    const id = await level(code, 'MAIN');
    await checked();
    expect(await told(`${code} runs low in Main Warehouse`)).toHaveLength(1);
    await app.database.query(asLeft(id));
    await checked();
    expect(await told(`${code} runs low in Main Warehouse`)).toHaveLength(2);
  });

  it('a level can be deleted, by itself and with its item, and the next check clears up its notice', async () => {
    await item('LAMP');
    await item('TAPE');
    const lamp = await level('LAMP', 'MAIN');
    await level('TAPE', 'MAIN');
    const notices = async () => (await room.rows('erp_low_stock_notice')).map(({ title }) => title).filter((title) => /^(LAMP|TAPE) /.test(title));
    await checked();
    expect(await notices()).toHaveLength(2);

    expect(await users.manager.call('DELETE', `/data/erp_reorder_level/${lamp}`)).toMatchObject({ ok: true });
    expect(await users.masterData.call('DELETE', `/data/erp_item/${room.idOf('TAPE')}`)).toMatchObject({ ok: true });
    await checked();
    expect(await notices()).toEqual([]);
  });

  it.each([
    ['is banned', 'SHED', async (keeper: string) => app.owner.call('POST', '/auth/admin/ban-user', { userId: keeper })],
    ['has left the organization', 'BARN', async (keeper: string) => {
      const member = (await room.rows('sys_member')).find(({ user_id }) => user_id === keeper)!;
      return app.owner.call('POST', '/auth/organization/remove-member', { memberIdOrEmail: member.id, organizationId: member.organization_id });
    }],
  ])('the administrators are told in place of a keeper who %s', async (_, code, leave) => {
    const [user] = await app.users(1);
    const keeper = await warehouse(code, user);
    expect(await leave(keeper.id)).toMatchObject({ ok: true });
    await level('DESK', code);
    await checked();
    const notices = await told(`Desk runs low in ${code}`);
    expect(notices.map(({ email }) => email)).toEqual([app.owner.email]);
    expect(notices[0].message).toContain(`because ${code} has no keeper who can read it. Choose one.`);
  });
});
