import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../../objectstack.config';
import { nightOf } from '../../src/logic/checks/working';
import { openCosting, type Costingroom } from '../costs/costing-room';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Rules 402, 404 and 405 of docs/stages/07/design.md: who asks for a check, what becomes of one whose server stops, and who is told. The clock is set back by dating the rows. */
describe('A check, from asking to telling', () => {
  let room: Costingroom;
  let owner: string;
  beforeAll(async () => {
    room = await openCosting();
    [{ user_id: owner }] = (await room.rows('sys_member', { role: 'owner' })) as { user_id: string }[];
    await room.start();
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }, { item: 'SCREW', quantity: 10, unit_cost: 1 }]);
    // Costs are kept of nothing without a currency.
    await room.currency('USD');
    expect(await room.run()).toBeUndefined();
    // What was posted just before it was valued is valued once more, and until then a check does not look at it.
    await room.earlier(60);
    expect(await room.run()).toBeUndefined();
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    for (const object of ['erp_check_notice', 'erp_difference', 'erp_check']) await room.remove(object);
  });

  const ago = (time: number) => new Date(Date.now() - time).toISOString();
  const seed = async (values: Record<string, unknown>) => (await room.stack.seed('erp_check', [{ why: 'night', asked_at: ago(HOUR), all_lines: true, ...values }]))[0].id as string;
  const work = async () => expect(await room.run('erp_work_on_checks')).toBeUndefined();
  const night = async () => expect(await room.run('erp_ask_for_check_at_night')).toBeUndefined();
  const check = async (id: string) => (await room.rows('erp_check', { id }))[0];
  const press = async () => expect(await room.call('manager', 'POST', '/actions/erp_check/erp_check_now', { params: {} })).toMatchObject({ ok: true });
  const emails = async () => {
    const users = new Map((await room.rows('sys_user')).map(({ id, email }) => [id, email as string]));
    return (await room.rows('erp_check_notice')).map(({ recipient, what, count }) => `${recipient === owner ? 'owner' : users.get(recipient)!.split('@')[0]} ${what}${count ? ` ${count}` : ''}`).sort();
  };
  const spoil = async (item: string, by: number) => {
    const [balance] = await room.rows('erp_stock_balance', { item: room.idOf(item) });
    await room.write('erp_stock_balance', { id: balance.id, on_hand: Number(balance.on_hand) + by });
  };

  it('a night begins at three where the company is', () => {
    const at = (moment: string, zone = 'UTC') => nightOf(zone, new Date(moment));
    expect([at('2026-12-29T02:59:59Z'), at('2026-12-29T03:00:00Z')]).toEqual(['2026-12-28', '2026-12-29']);
    // Three in Shanghai is seven in the evening in UTC, and in Los Angeles eleven in the morning.
    expect([at('2026-12-28T18:59:00Z', 'Asia/Shanghai'), at('2026-12-28T19:00:00Z', 'Asia/Shanghai')]).toEqual(['2026-12-28', '2026-12-29']);
    expect([at('2026-12-29T10:59:00Z', 'America/Los_Angeles'), at('2026-12-29T11:00:00Z', 'America/Los_Angeles')]).toEqual(['2026-12-28', '2026-12-29']);
    // In Berlin the clock goes from two to three on 29 March 2026, and shows two o'clock twice on 25 October.
    expect([at('2026-03-29T00:59:00Z', 'Europe/Berlin'), at('2026-03-29T01:00:00Z', 'Europe/Berlin')]).toEqual(['2026-03-28', '2026-03-29']);
    expect([at('2026-10-25T01:59:00Z', 'Europe/Berlin'), at('2026-10-25T02:00:00Z', 'Europe/Berlin')]).toEqual(['2026-10-24', '2026-10-25']);
  });

  it('is asked for once a night, and not while one waits', async () => {
    const last = await seed({ status: 'done', asked_at: ago(49 * HOUR), ended_at: ago(48 * HOUR) });
    await night();
    await night();
    const all = (await room.rows('erp_check')).filter(({ id }) => id !== last);
    // Three days ago a check looked at all lines, so this one need not.
    expect(all).toMatchObject([{ status: 'waiting', why: 'night', asked_by: null, all_lines: false }]);
    await work();
    await night();
    expect(await room.rows('erp_check')).toHaveLength(2);
    expect(await check(all[0].id)).toMatchObject({ status: 'done', found: 0, app_version: config.manifest!.version });
  });

  it('looks at all lines when a week has passed', async () => {
    await seed({ status: 'done', asked_at: ago(7 * 24 * HOUR), ended_at: ago(7 * 24 * HOUR) });
    await night();
    expect(await room.rows('erp_check', { slot: 'now' })).toMatchObject([{ all_lines: true }]);
  });

  it('Check Now beside one that does not look at all lines has another follow, once', async () => {
    const id = await seed({ status: 'running', slot: 'now', all_lines: false, tries: 1, attempt: 1, sign_of_life: ago(0) });
    await press();
    await press();
    expect(await check(id)).toMatchObject({ followed: true });
    await room.write('erp_check', { id, status: 'waiting' });
    await work();
    expect(await check(id)).toMatchObject({ status: 'done', slot: null });
    expect(await room.rows('erp_check', { slot: 'now' })).toMatchObject([{ status: 'waiting', why: 'button', all_lines: true }]);
  });

  it('one that is alive is left alone, one that is silent begins again, and after the third time it has failed and the administrators are told once', async () => {
    const id = await seed({ status: 'running', slot: 'now', tries: 1, attempt: 1, sign_of_life: ago(9 * MINUTE) });
    await work();
    expect(await check(id)).toMatchObject({ status: 'running', tries: 1, attempt: 1 });
    await room.write('erp_check', { id, sign_of_life: ago(11 * MINUTE) });
    await work();
    expect(await check(id)).toMatchObject({ status: 'done', tries: 2 });
    expect(await emails()).toEqual([]);

    const other = await seed({ status: 'running', slot: 'now', asked_at: ago(0), tries: 3, attempt: 3, sign_of_life: ago(11 * MINUTE) });
    await work();
    expect(await check(other)).toMatchObject({ status: 'failed', failed_because: 'stopped', slot: null });
    const told = await emails();
    expect(told).toEqual(['accountsmanager failed', 'dana.whitfield failed', 'edith.varga failed', 'manager failed', 'owner failed']);
    // The next one fails too, and nobody hears of it a second time.
    const third = await seed({ status: 'running', slot: 'now', asked_at: ago(0), tries: 3, attempt: 3, sign_of_life: ago(11 * MINUTE) });
    await work();
    expect(await check(third)).toMatchObject({ status: 'failed' });
    expect(await emails()).toEqual(told);
  });

  it('Check Now finds one that stopped for the third time: it has failed, and a new one is asked for (EX-07-282)', async () => {
    const id = await seed({ status: 'running', slot: 'now', asked_at: ago(0), tries: 3, attempt: 3, sign_of_life: ago(2 * MINUTE) });
    await press();
    // Two minutes ago it was alive, so that check is the answer.
    expect(await room.rows('erp_check')).toHaveLength(1);
    expect(await check(id)).toMatchObject({ status: 'running', slot: 'now' });
    expect(await emails()).toEqual([]);

    await room.write('erp_check', { id, sign_of_life: ago(11 * MINUTE) });
    await press();
    expect(await check(id)).toMatchObject({ status: 'failed', failed_because: 'stopped', slot: null });
    expect(await room.rows('erp_check', { slot: 'now' })).toMatchObject([{ status: 'waiting', why: 'button', all_lines: true }]);
    const told = await emails();
    expect(told).toEqual(['accountsmanager failed', 'dana.whitfield failed', 'edith.varga failed', 'manager failed', 'owner failed']);
    await press();
    await work();
    expect(await room.rows('erp_check')).toHaveLength(2);
    expect(await emails()).toEqual(told);
  });

  it('one that does not end in two hours is told of', async () => {
    const id = await seed({ status: 'running', slot: 'now', asked_at: ago(2 * HOUR), tries: 1, attempt: 1, sign_of_life: ago(0) });
    await work();
    await work();
    expect(await check(id)).toMatchObject({ status: 'running', told: true });
    expect(await emails()).toEqual(['accountsmanager late', 'dana.whitfield late', 'edith.varga late', 'manager late', 'owner late']);
  });

  it('new differences are told once, each to whoever puts them right, and in the words of the company', async () => {
    await spoil('DESK', 1);
    const [cost] = await room.rows('erp_item_cost', { item: room.idOf('SCREW') });
    await room.write('erp_item_cost', { id: cost.id, value: Number(cost.value) + 1 });
    await press();
    await work();
    expect(await emails()).toEqual(['accountsmanager differences 1', 'dana.whitfield differences 1', 'edith.varga differences 1', 'manager differences 1', 'owner differences 2']);
    const notices = await room.rows('erp_check_notice');
    const [toManager] = notices.filter(({ message, count }) => count === 1 && String(message).includes('On Hand'));
    expect(toManager).toMatchObject({ title: 'New differences between what is kept and the ledger: 1', message: expect.stringContaining('kept 11, worked out 10') });
    // What an item is worth stands in no notice, only which item it is.
    const toAccounts = String(notices.find(({ message, count }) => count === 1 && String(message).includes('Value in the Costs'))!.message);
    expect(toAccounts).toContain('SCREW');
    expect(toAccounts).not.toContain('kept 1');
    // Whoever only administers reads which item, and no amount of money.
    const toOwner = String(notices.find(({ recipient }) => recipient === owner)!.message);
    expect(toOwner).toContain('kept 11, worked out 10');
    expect(toOwner).toContain('Value in the Costs');
    expect(toOwner).not.toContain('kept 11.');

    await press();
    await work();
    expect(await room.rows('erp_check_notice')).toHaveLength(5);
    // Put back by hand, they are gone. Wrong again, they are news.
    await spoil('DESK', -1);
    await room.write('erp_item_cost', { id: cost.id, value: cost.value });
    await press();
    await work();
    expect(await room.rows('erp_difference', { status: 'open' })).toEqual([]);
    await spoil('DESK', 2);
    await press();
    await work();
    expect(await room.rows('erp_check_notice')).toHaveLength(8);
    await spoil('DESK', -2);
  });
});
